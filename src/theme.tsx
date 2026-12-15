import { createContext, use, useState, type ReactNode } from 'react';
import { Selector } from '@astryxdesign/core/Selector';
import { Theme, type ThemeMode } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral/built';
import { Monitor, Moon, Sun } from 'lucide-react';

const preferenceKey = 'crowd-management:theme';
const options = [
  { value: 'system', label: 'System', icon: <Monitor size={15} aria-hidden="true" /> },
  { value: 'light', label: 'Light', icon: <Sun size={15} aria-hidden="true" /> },
  { value: 'dark', label: 'Dark', icon: <Moon size={15} aria-hidden="true" /> },
] satisfies { value: ThemeMode; label: string; icon: ReactNode }[];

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

export function ThemeSelector() {
  const appearance = use(Appearance);
  if (!appearance) return null;

  return <Selector label="Appearance" isLabelHidden variant="ghost" size="sm"
    value={appearance.mode} options={options} onChange={value => {
      const option = options.find(item => item.value === value);
      if (option) appearance.changeMode(option.value);
    }} />;
}
