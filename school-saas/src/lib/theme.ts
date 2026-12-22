export type ThemeMode = 'dark' | 'light';
export type ThemePreference = ThemeMode | 'system';

export const THEME_STORAGE_KEY = 'schoolsaas-theme';
export const THEME_CHANGE_EVENT = 'schoolsaas-theme-change';

export function resolveSystemTheme(): ThemeMode {
  if (typeof window === 'undefined') return 'dark';
  return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
}

export function resolveThemePreference(pref: ThemePreference): ThemeMode {
  if (pref === 'light' || pref === 'dark') return pref;
  return resolveSystemTheme();
}

export function readStoredThemePreference(): ThemePreference {
  if (typeof window === 'undefined') return 'dark';
  try {
    const raw = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') {
      return raw;
    }
    const attr = document.documentElement.getAttribute('data-theme');
    if (attr === 'light' || attr === 'dark') {
      return attr;
    }
    return 'system';
  } catch {
    return 'dark';
  }
}

export function applyThemeToDocument(resolved: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.setAttribute('data-theme', resolved);
  root.setAttribute('data-bs-theme', resolved);
  root.classList.toggle('dark', resolved === 'dark');
  root.classList.toggle('light', resolved === 'light');
  root.style.colorScheme = resolved;
}
