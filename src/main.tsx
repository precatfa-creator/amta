import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register Service Worker safely with Workbox + custom push-sw.js extension
try {
  registerSW({ immediate: true });
} catch {
  // Gracefully ignore in restricted preview frames
}

createRoot(document.getElementById('root')!).render(<App />);
