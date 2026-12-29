import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  MAX_PROFILE_IMAGE_BYTES,
  PASSPORT_ASPECT_RATIO,
  clampCropOffset,
  computeCoverBaseScale,
  computeCoverSourceRect,
  computeCropSourceRect,
  computePassportCropSourceRect,
  getRotatedDimensions,
  normalizeRotation,
  sanitizeProfileAvatarUrl,
  validateProfileImageFile,
} from '../../src/lib/utils/avatar-crop';

const ROOT = path.resolve(process.cwd());

test('validateProfileImageFile accepts supported raster formats and rejects SVG/oversized files', () => {
  assert.equal(validateProfileImageFile({ name: 'a.png', type: 'image/png', size: 1024 }).ok, true);
  assert.equal(validateProfileImageFile({ name: 'a.jpg', type: 'image/jpeg', size: 500_000 }).ok, true);
  assert.equal(validateProfileImageFile({ name: 'a.webp', type: 'image/webp', size: 2048 }).ok, true);
  assert.equal(validateProfileImageFile({ name: 'a.gif', type: 'image/gif', size: 2048 }).ok, true);

  assert.equal(validateProfileImageFile({ name: 'bad.svg', type: 'image/svg+xml', size: 100 }).ok, false);
  assert.equal(validateProfileImageFile({ name: 'sneaky.svg', type: '', size: 100 }).ok, false);
  assert.equal(validateProfileImageFile({ name: 'empty.png', type: 'image/png', size: 0 }).ok, false);
  assert.equal(
    validateProfileImageFile({
      name: 'huge.jpg',
      type: 'image/jpeg',
      size: MAX_PROFILE_IMAGE_BYTES + 1,
    }).ok,
    false,
  );
  assert.equal(validateProfileImageFile({ name: 'doc.pdf', type: 'application/pdf', size: 500 }).ok, false);
});

test('rotation helpers normalize right angles and swap dimensions accurately', () => {
  assert.equal(normalizeRotation(0), 0);
  assert.equal(normalizeRotation(90), 90);
  assert.equal(normalizeRotation(360), 0);
  assert.equal(normalizeRotation(-90), 270);
  assert.equal(normalizeRotation(450), 90);

  assert.deepEqual(getRotatedDimensions(1200, 800, 0), { width: 1200, height: 800 });
  assert.deepEqual(getRotatedDimensions(1200, 800, 90), { width: 800, height: 1200 });
  assert.deepEqual(getRotatedDimensions(1200, 800, 180), { width: 1200, height: 800 });
  assert.deepEqual(getRotatedDimensions(1200, 800, 270), { width: 800, height: 1200 });
});

test('computeCoverBaseScale and clampCropOffset prevent empty gaps around viewport', () => {
  const vp = 280;
  // Wide image 1600x800 -> height governs cover scale
  const wideScale = computeCoverBaseScale(1600, 800, vp);
  assert.equal(wideScale, vp / 800);

  // At zoom 1, vertical panning is locked to 0, horizontal allows +/- (560 - 280)/2 = 140
  const clamped = clampCropOffset({ x: 500, y: -500 }, 1600, 800, vp, 1);
  assert.equal(clamped.x, 140);
  assert.equal(clamped.y, 0);

  // Tall image 800x1600 -> width governs cover scale
  const tallClamped = clampCropOffset({ x: 999, y: -999 }, 800, 1600, vp, 1);
  assert.equal(tallClamped.x, 0);
  assert.equal(tallClamped.y, -140);
});

test('computeCropSourceRect produces valid square crops within image bounds', () => {
  const vp = 280;
  const cases = [
    { w: 1600, h: 1000, zoom: 1, offset: { x: 0, y: 0 } },
    { w: 1600, h: 1000, zoom: 2.2, offset: { x: -300, y: 200 } },
    { w: 900, h: 1600, zoom: 1.5, offset: { x: 80, y: -400 } },
    { w: 600, h: 600, zoom: 3, offset: { x: 999, y: 999 } },
  ];

  for (const c of cases) {
    const rect = computeCropSourceRect(c.w, c.h, vp, c.zoom, c.offset);
    assert.ok(rect.sx >= 0 && rect.sy >= 0, `negative origin for ${JSON.stringify(c)}`);
    assert.ok(rect.sx + rect.sw <= c.w + 1e-6, `overflow X for ${JSON.stringify(c)}`);
    assert.ok(rect.sy + rect.sh <= c.h + 1e-6, `overflow Y for ${JSON.stringify(c)}`);
    assert.ok(Math.abs(rect.sw - rect.sh) < 1e-4, `avatar rect must be 1:1 square`);
  }
});

test('computePassportCropSourceRect generates exact 35:45 passport crop with headroom inside bounds', () => {
  const vp = 280;
  // Tall portrait where expanding vertically around a 1:1 avatar keeps full headroom
  const avatarPortrait = computeCropSourceRect(1000, 1600, vp, 1.4, { x: 0, y: 0 });
  const passportPortrait = computePassportCropSourceRect(1000, 1600, avatarPortrait);
  assert.ok(Math.abs(passportPortrait.sw / passportPortrait.sh - PASSPORT_ASPECT_RATIO) < 1e-4);
  assert.ok(passportPortrait.sx >= 0 && passportPortrait.sy >= 0);
  assert.ok(passportPortrait.sx + passportPortrait.sw <= 1000 + 1e-6);
  assert.ok(passportPortrait.sy + passportPortrait.sh <= 1600 + 1e-6);
  // Headroom bias shifts top slightly above pure center
  const pureCenterSy = avatarPortrait.sy + avatarPortrait.sh / 2 - passportPortrait.sh / 2;
  assert.ok(passportPortrait.sy >= pureCenterSy, 'headroom bias keeps slightly more space above focal center');

  // Wide landscape where height is constrained
  const avatarWide = computeCropSourceRect(1600, 900, vp, 1, { x: 100, y: 0 });
  const passportWide = computePassportCropSourceRect(1600, 900, avatarWide);
  assert.ok(Math.abs(passportWide.sw / passportWide.sh - PASSPORT_ASPECT_RATIO) < 1e-4);
  assert.ok(passportWide.sx >= 0 && passportWide.sy >= 0);
  assert.ok(passportWide.sx + passportWide.sw <= 1600 + 1e-6);
  assert.ok(passportWide.sy + passportWide.sh <= 900 + 1e-6);
});

test('computeCoverSourceRect biases vertically toward head and clamps safely', () => {
  const rect = computeCoverSourceRect(800, 1600, 350, 450, 0.15);
  assert.equal(rect.sx, 0);
  assert.equal(rect.sw, 800);
  assert.ok(rect.sy > 0 && rect.sy < (1600 - rect.sh) / 2);
  assert.ok(rect.sy + rect.sh <= 1600 + 1e-6);
});

test('all 8 profile photo uploaders wire AvatarCropModal and CR80 exporters share cover helper', () => {
  const uploaders = [
    'src/app/[tenant]/admin/students/_components/students-client.tsx',
    'src/app/[tenant]/admin/students/_components/merged-students-client.tsx',
    'src/app/[tenant]/admin/students/[id]/_components/student-detail-client.tsx',
    'src/app/[tenant]/admin/students/admissions/admissions-client.tsx',
    'src/app/[tenant]/apply/apply-client.tsx',
    'src/app/[tenant]/admin/org-staff/_components/add-staff-modal.tsx',
    'src/app/[tenant]/admin/org-staff/_components/edit-staff-modal.tsx',
    'src/app/[tenant]/admin/settings/page.tsx',
  ];

  for (const relPath of uploaders) {
    const content = fs.readFileSync(path.join(ROOT, relPath), 'utf8');
    assert.ok(content.includes('AvatarCropModal'), `${relPath} must render AvatarCropModal`);
    assert.ok(
      content.includes('readProfileImageFileAsDataUrl'),
      `${relPath} must validate uploads via readProfileImageFileAsDataUrl`,
    );
    assert.ok(
      content.includes("e.target.value = ''"),
      `${relPath} must clear file input value so re-picking the same file reopens the cropper`,
    );
  }

  for (const exporter of [
    'src/components/shared/student-id-card/cr80-export.ts',
    'src/components/shared/staff-id-card/staff-cr80-export.ts',
  ]) {
    const content = fs.readFileSync(path.join(ROOT, exporter), 'utf8');
    assert.ok(content.includes('computeCoverSourceRect'), `${exporter} must use computeCoverSourceRect`);
  }
});

test('sanitizeProfileAvatarUrl preserves full raster data URLs and blocks unsafe/SVG payloads', () => {
  const longJpeg = `data:image/jpeg;base64,${'A'.repeat(25_000)}`;
  assert.equal(sanitizeProfileAvatarUrl(longJpeg), longJpeg);
  assert.equal(sanitizeProfileAvatarUrl('https://cdn.example.com/photo.jpg'), 'https://cdn.example.com/photo.jpg');
  assert.equal(sanitizeProfileAvatarUrl('/uploads/avatar.png'), '/uploads/avatar.png');

  assert.equal(sanitizeProfileAvatarUrl('data:image/svg+xml;base64,PHN2Zz4='), null);
  assert.equal(sanitizeProfileAvatarUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeProfileAvatarUrl('//evil.example/x.png'), null);
  assert.equal(sanitizeProfileAvatarUrl(`data:image/jpeg;base64,${'A'.repeat(700_000)}`), null);
});

test('settings profile, admissions, and student detail persist and reflect cropped avatars', () => {
  const settingsPage = fs.readFileSync(
    path.join(ROOT, 'src/app/[tenant]/admin/settings/page.tsx'),
    'utf8',
  );
  assert.ok(settingsPage.includes('updateMyProfile'), 'settings page must persist profile avatar via updateMyProfile');
  assert.ok(settingsPage.includes("from('profiles')"), 'settings page must load existing profile avatar from profiles');

  const admissionsActions = fs.readFileSync(
    path.join(ROOT, 'src/app/[tenant]/admin/students/admissions/actions.ts'),
    'utf8',
  );
  assert.ok(
    admissionsActions.includes("sanitizeProfileAvatarUrl(formData.get('avatar_url'))"),
    'admissions actions must not truncate base64 cropped avatar URLs to 2000 chars',
  );

  const detailClient = fs.readFileSync(
    path.join(ROOT, 'src/app/[tenant]/admin/students/[id]/_components/student-detail-client.tsx'),
    'utf8',
  );
  assert.ok(
    detailClient.includes('effectiveAvatarUrl'),
    'student detail page must immediately reflect saved avatar overrides',
  );
});
