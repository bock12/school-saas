import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  resolveThemePreference,
  THEME_STORAGE_KEY,
} from '@/lib/theme';

const ROOT = process.cwd();
const read = (relPath: string) => fs.readFileSync(path.join(ROOT, relPath), 'utf8');

describe('Dual-Theme (Dark & Light Mode) across Landing Page and Dashboards', () => {
  test('THEME_STORAGE_KEY and resolveThemePreference resolve explicit modes cleanly', () => {
    assert.equal(THEME_STORAGE_KEY, 'schoolsaas-theme');
    assert.equal(resolveThemePreference('dark'), 'dark');
    assert.equal(resolveThemePreference('light'), 'light');
    // Server fallback defaults safely to dark when window is absent
    assert.equal(resolveThemePreference('system'), 'dark');
  });

  test('globals.css defines Tailwind v4 @custom-variant dark and both dark & light token sets', () => {
    const css = read('src/app/globals.css');
    assert.match(css, /@custom-variant\s+dark\s+\(/);
    assert.match(css, /html\[data-theme="dark"\]/);
    assert.match(css, /html\[data-theme="light"\]/);
  });

  test('root layout initializes stored theme before paint and wraps app in ThemeProvider', () => {
    const rootLayout = read('src/app/layout.tsx');
    assert.match(rootLayout, /ThemeProvider/);
    assert.match(rootLayout, /schoolsaas-theme/);
    assert.match(rootLayout, /strategy="beforeInteractive"/);
  });

  test('all dashboard topbars and portal settings wire ThemeToggle and useTheme cleanly', () => {
    const tenantTopbar = read('src/components/tenant/topbar.tsx');
    assert.match(tenantTopbar, /ThemeToggle/);

    const superAdminTopbar = read('src/components/super-admin/topbar.tsx');
    assert.match(superAdminTopbar, /ThemeToggle/);

    const landingPage = read('src/app/(platform)/page.tsx');
    assert.match(landingPage, /useTheme\(\)/);

    const adminSettings = read('src/app/[tenant]/admin/settings/page.tsx');
    assert.match(adminSettings, /useTheme\(\)/);

    const teacherSettings = read('src/components/teacher/tabs/SettingsTab.tsx');
    assert.match(teacherSettings, /useTheme\(\)/);

    const studentPortal = read('src/app/[tenant]/admin/students/portal/page.tsx');
    assert.match(studentPortal, /useTheme\(\)/);

    const parentPortal = read('src/app/[tenant]/admin/parents/portal/page.tsx');
    assert.match(parentPortal, /useTheme\(\)/);
  });
});
