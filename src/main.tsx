import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { keepAppUpdated } from './lib/appUpdate';
import { watchKeyboard } from './lib/keyboard';
import './index.css';

// Licensed fonts that stay out of Git. Nothing is loaded when the folder is missing.
import.meta.glob('./assets/fonts/*.css', { eager: true });

// Added from here and not in index.html, where a slow font server would keep the page blank.
const webFonts = document.createElement('link');
webFonts.rel = 'stylesheet';
webFonts.href =
  'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Tajawal:wght@400;500;700&display=swap';
document.head.append(webFonts);

keepAppUpdated();
watchKeyboard();

createRoot(document.getElementById('root')!).render(<App />);
