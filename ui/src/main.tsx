import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import App from './App.tsx';
import { applyAppearance, loadAppearance } from './lib/theme';

// accent + radius before the first paint, so there is no flash of the default theme
applyAppearance(loadAppearance());

createRoot(document.getElementById('root')!).render(
	<StrictMode>
		<App />
	</StrictMode>
);

// Web Push needs a service worker (it only shows notifications; nothing is cached)
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
