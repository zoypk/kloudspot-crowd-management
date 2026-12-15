import { createRoot } from 'react-dom/client';
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import '@astryxdesign/theme-neutral/theme.css';
import './styles.css';
import { App } from './App';
import { AppearanceProvider } from './theme';

createRoot(document.getElementById('root')!).render(
  <AppearanceProvider><App /></AppearanceProvider>,
);
