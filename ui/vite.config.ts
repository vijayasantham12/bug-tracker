import react, { reactCompilerPreset } from '@vitejs/plugin-react';
import babel from '@rolldown/plugin-babel';
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import path from 'node:path';

const backend = process.env.BACKEND_URL ?? 'http://localhost:8080';

// https://vite.dev/config/
export default defineConfig({
	plugins: [react(), babel({ presets: [reactCompilerPreset()] }), tailwindcss()],
	resolve: {
		alias: {
			'@': path.resolve(import.meta.dirname, './src')
		}
	},
	build: {
		// the lazily loaded Tiptap editor chunk is ~550 kB; everything on the critical path is far smaller
		chunkSizeWarningLimit: 600,
		rolldownOptions: {
			output: {
				// Long-lived vendor chunks: they rarely change, so browsers keep them cached across deploys.
				codeSplitting: {
					groups: [
						{ name: 'react', test: /node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
						{ name: 'router', test: /node_modules[\\/](react-router|@tanstack)[\\/]/ }
					]
				}
			}
		}
	},
	server: {
		// Keep the browser's Host header so the backend's same-origin (CSRF) check passes.
		proxy: {
			'/api': { target: backend, changeOrigin: false },
			'/attachments': { target: backend, changeOrigin: false },
			'/healthz': { target: backend, changeOrigin: false }
		}
	}
});
