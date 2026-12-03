import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef
} from 'react';
import type { ReactNode } from 'react';
import { useControllableState } from './utils.js';

export type UiTheme = 'ironcore' | 'nexus' | 'daylight';
export type UiThemeMode = 'dark' | 'light';

export interface ThemeProviderProps {
  children: ReactNode;
  theme?: UiTheme;
  defaultTheme?: UiTheme;
  mode?: UiThemeMode;
  defaultMode?: UiThemeMode;
  storageKey?: string;
}

export interface ThemeContextValue {
  theme: UiTheme;
  mode: UiThemeMode;
  setTheme: (theme: UiTheme) => void;
  setMode: (mode: UiThemeMode) => void;
}

const THEME_STORAGE_KEY = 'spaceforge-react-ui-theme';
const DEFAULT_MODE: Record<UiTheme, UiThemeMode> = {
  ironcore: 'dark',
  nexus: 'dark',
  daylight: 'light'
};
const ThemeContext = createContext<ThemeContextValue | null>(null);
const useIsomorphicLayoutEffect =
  typeof window === 'undefined' ? useEffect : useLayoutEffect;

function isTheme(value: string | null): value is UiTheme {
  return value === 'ironcore' || value === 'nexus' || value === 'daylight';
}

function isMode(value: string | null): value is UiThemeMode {
  return value === 'dark' || value === 'light';
}

function readStoredTheme(storageKey?: string) {
  if (typeof window === 'undefined') return null;
  try {
    const value = window.localStorage.getItem(storageKey ?? THEME_STORAGE_KEY);
    return isTheme(value) ? value : null;
  } catch {
    return null;
  }
}

function readStoredMode(storageKey?: string) {
  if (typeof window === 'undefined') return null;
  try {
    const value = window.localStorage.getItem(`${storageKey ?? THEME_STORAGE_KEY}-mode`);
    return isMode(value) ? value : null;
  } catch {
    return null;
  }
}

export function ThemeProvider({
  children,
  theme,
  defaultTheme = 'ironcore',
  mode,
  defaultMode,
  storageKey
}: ThemeProviderProps) {
  const initialTheme = theme ?? readStoredTheme(storageKey) ?? defaultTheme;
  const initialMode =
    mode ?? readStoredMode(storageKey) ?? defaultMode ?? DEFAULT_MODE[initialTheme];
  const [currentTheme, setCurrentTheme] = useControllableState<UiTheme>({
    value: theme,
    defaultValue: initialTheme
  });
  const [currentMode, setCurrentMode] = useControllableState<UiThemeMode>({
    value: mode,
    defaultValue: initialMode
  });
  const resolvedMode = currentTheme === 'daylight' ? 'light' : currentMode;
  const rootRef = useRef<HTMLElement | null>(null);

  useIsomorphicLayoutEffect(() => {
    const root = document.documentElement;
    rootRef.current = root;
    const previous = {
      themeStyle: root.getAttribute('data-theme-style'),
      themeMode: root.getAttribute('data-theme-mode'),
      uiTheme: root.getAttribute('data-ui-theme'),
      colorScheme: root.getAttribute('color-scheme')
    };

    return () => {
      restoreAttribute(root, 'data-theme-style', previous.themeStyle);
      restoreAttribute(root, 'data-theme-mode', previous.themeMode);
      restoreAttribute(root, 'data-ui-theme', previous.uiTheme);
      restoreAttribute(root, 'color-scheme', previous.colorScheme);
    };
  }, [rootRef]);

  useIsomorphicLayoutEffect(() => {
    const root = rootRef.current ?? document.documentElement;
    root.setAttribute('data-theme-style', currentTheme);
    root.setAttribute('data-theme-mode', resolvedMode);
    root.setAttribute('data-ui-theme', currentTheme);
    root.setAttribute('color-scheme', resolvedMode);
  }, [currentTheme, resolvedMode, rootRef]);

  useEffect(() => {
    if (theme !== undefined || mode !== undefined || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(
        storageKey ?? THEME_STORAGE_KEY,
        currentTheme
      );
      window.localStorage.setItem(
        `${storageKey ?? THEME_STORAGE_KEY}-mode`,
        resolvedMode
      );
    } catch {
      return;
    }
  }, [resolvedMode, currentTheme, mode, storageKey, theme]);

  const contextValue = useMemo<ThemeContextValue>(
    () => ({
      theme: currentTheme,
      mode: resolvedMode,
      setTheme: setCurrentTheme,
      setMode: setCurrentMode
    }),
    [resolvedMode, currentTheme, setCurrentMode, setCurrentTheme]
  );

  return <ThemeContext.Provider value={contextValue}>{children}</ThemeContext.Provider>;
}

function restoreAttribute(root: HTMLElement, name: string, value: string | null) {
  if (value === null) root.removeAttribute(name);
  else root.setAttribute(name, value);
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return context;
}
