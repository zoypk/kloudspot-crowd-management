import { Selector } from '@astryxdesign/core/Selector';
import { Monitor, Moon, Sun } from 'lucide-react';
import { themeChoices, useAppearance } from './theme';

const icons = { system: Monitor, light: Sun, dark: Moon };
const options = themeChoices.map(choice => {
  const Icon = icons[choice.value];
  return { ...choice, icon: <Icon size={15} aria-hidden="true" /> };
});

export function ThemeSelector() {
  const appearance = useAppearance();
  if (!appearance) return null;
  return <Selector label="Appearance" isLabelHidden variant="ghost" size="sm"
    value={appearance.mode} options={options} onChange={value => {
      const option = options.find(item => item.value === value);
      if (option) appearance.changeMode(option.value);
    }} />;
}
