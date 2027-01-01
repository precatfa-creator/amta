import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Licensed fonts that stay out of Git. Nothing is loaded when the folder is missing.
import.meta.glob('./assets/fonts/*.css', { eager: true });

// Added from here and not in index.html, where a slow font server would keep the page blank.
const webFonts = document.createElement('link');
webFonts.rel = 'stylesheet';
webFonts.href =
  'https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@400;500&family=Plus+Jakarta+Sans:wght@400;500;600;700&family=Tajawal:wght@400;500;700&display=swap';
document.head.append(webFonts);

// Register Service Worker safely with Workbox + custom push-sw.js extension
try {
  registerSW({ immediate: true });
} catch {
  // Gracefully ignore if service workers are unavailable or blocked
}

createRoot(document.getElementById('root')!).render(<App />);
