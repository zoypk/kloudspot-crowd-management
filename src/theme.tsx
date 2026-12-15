import { createContext, use, useState, type ReactNode } from 'react';
import { Theme, type ThemeMode } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';

const preferenceKey = 'crowd-management:theme';
export const themeChoices = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
] satisfies { value: ThemeMode; label: string }[];

const Appearance = createContext<{
  mode: ThemeMode;
  changeMode: (mode: ThemeMode) => void;
} | null>(null);

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<ThemeMode>(() => {
    try {
      const saved = localStorage.getItem(preferenceKey);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // Browsers can disable storage even for first-party pages.
    }
    return 'system';
  });

  function changeMode(next: ThemeMode) {
    setMode(next);
    try {
      localStorage.setItem(preferenceKey, next);
    } catch {
      // The selector still works for the current page without storage.
    }
  }

  return <Appearance value={{ mode, changeMode }}>
    <Theme theme={neutralTheme} mode={mode}>{children}</Theme>
  </Appearance>;
}

export function useAppearance() {
  return use(Appearance);
}

export function LoginThemeSelector() {
  const appearance = useAppearance();
  if (!appearance) return null;
  return <select className="login-appearance" aria-label="Appearance"
    value={appearance.mode} onChange={event => {
      const option = themeChoices.find(item => item.value === event.currentTarget.value);
      if (option) appearance.changeMode(option.value);
    }}>
    {themeChoices.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
  </select>;
}
