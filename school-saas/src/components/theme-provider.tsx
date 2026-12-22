'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';
import { Moon, Sun } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  applyThemeToDocument,
  readStoredThemePreference,
  resolveSystemTheme,
  resolveThemePreference,
  THEME_CHANGE_EVENT,
  THEME_STORAGE_KEY,
  type ThemeMode,
  type ThemePreference,
} from '@/lib/theme';

export { THEME_STORAGE_KEY, type ThemeMode, type ThemePreference };

interface ThemeContextValue {
  /** Resolved active theme ('dark' | 'light') applied to the document */
  theme: ThemeMode;
  /** Stored user preference ('dark' | 'light' | 'system') */
  preference: ThemePreference;
  /** Whether client hydration has resolved localStorage/system preference */
  mounted: boolean;
  setTheme: (next: ThemePreference) => void;
  toggleTheme: () => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreference] = useState<ThemePreference>('dark');
  const [theme, setResolvedTheme] = useState<ThemeMode>('dark');
  const [mounted, setMounted] = useState(false);

  const syncFromStorage = useCallback(() => {
    const storedPref = readStoredThemePreference();
    const resolved = resolveThemePreference(storedPref);
    setPreference(storedPref);
    setResolvedTheme(resolved);
    applyThemeToDocument(resolved);
  }, []);

  useEffect(() => {
    syncFromStorage();
    setMounted(true);

    const mediaQuery = window.matchMedia('(prefers-color-scheme: light)');
    const handleMediaChange = () => {
      const currentPref = readStoredThemePreference();
      if (currentPref === 'system') {
        const resolved = resolveSystemTheme();
        setResolvedTheme(resolved);
        applyThemeToDocument(resolved);
      }
    };

    const handleStorage = (e: StorageEvent) => {
      if (e.key === null || e.key === THEME_STORAGE_KEY) {
        syncFromStorage();
      }
    };

    const handleCustomSync = () => {
      syncFromStorage();
    };

    mediaQuery.addEventListener('change', handleMediaChange);
    window.addEventListener('storage', handleStorage);
    window.addEventListener(THEME_CHANGE_EVENT, handleCustomSync);

    return () => {
      mediaQuery.removeEventListener('change', handleMediaChange);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(THEME_CHANGE_EVENT, handleCustomSync);
    };
  }, [syncFromStorage]);

  const setTheme = useCallback((next: ThemePreference) => {
    const resolved = resolveThemePreference(next);
    setPreference(next);
    setResolvedTheme(resolved);
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore storage quota / private-mode restrictions
    }
    applyThemeToDocument(resolved);
    window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: { preference: next, theme: resolved } }));
  }, []);

  const toggleTheme = useCallback(() => {
    const next: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
  }, [theme, setTheme]);

  return (
    <ThemeContext.Provider value={{ theme, preference, mounted, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) {
    return {
      theme: 'dark',
      preference: 'dark',
      mounted: false,
      setTheme: () => {},
      toggleTheme: () => {},
    };
  }
  return ctx;
}

export function ThemeToggle({
  variant = 'icon',
  className,
  onAfterToggle,
}: {
  variant?: 'icon' | 'menu-item';
  className?: string;
  onAfterToggle?: () => void;
}) {
  const { theme, mounted, toggleTheme } = useTheme();
  const isDark = !mounted ? true : theme === 'dark';

  const handleClick = () => {
    toggleTheme();
    onAfterToggle?.();
  };

  if (variant === 'menu-item') {
    return (
      <button
        type="button"
        onClick={handleClick}
        className={cn(
          'flex items-center justify-between gap-2.5 w-full px-3 py-2.5 rounded-lg text-sm text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-all cursor-pointer',
          className,
        )}
        aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      >
        <span className="flex items-center gap-2.5">
          {isDark ? (
            <Sun className="w-4 h-4 text-amber-400" />
          ) : (
            <Moon className="w-4 h-4 text-indigo-500" />
          )}
          <span>{isDark ? 'Light Mode' : 'Dark Mode'}</span>
        </span>
        <span className="text-[10px] font-mono uppercase text-[hsl(var(--text-tertiary))]">
          {isDark ? 'Dark' : 'Light'}
        </span>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      className={cn(
        'flex items-center justify-center w-9 h-9 rounded-lg border border-[hsl(var(--border))] bg-[hsl(var(--bg-secondary)/0.7)] text-[hsl(var(--text-secondary))] hover:text-[hsl(var(--text-primary))] hover:bg-[hsl(var(--bg-tertiary))] transition-all duration-200 cursor-pointer flex-shrink-0',
        className,
      )}
      title={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
      aria-label={isDark ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
    >
      {isDark ? (
        <Sun className="w-4 h-4 text-amber-400" />
      ) : (
        <Moon className="w-4 h-4 text-indigo-500" />
      )}
    </button>
  );
}
