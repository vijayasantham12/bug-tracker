/**
 * Appearance presets: accent colour and corner radius. Light/dark/system lives in next-themes.
 * The accent is applied as `data-accent` on <html> (palettes in index.css) and the radius as an
 * inline `--radius`. Both are stored in this browser only.
 */

export const ACCENTS = [
	{ value: 'default', label: 'Sky', swatch: 'oklch(0.5 0.134 242.749)' },
	{ value: 'neutral', label: 'Neutral', swatch: 'oklch(0.21 0.006 285.885)' },
	{ value: 'blue', label: 'Blue', swatch: 'oklch(0.546 0.245 262.881)' },
	{ value: 'violet', label: 'Violet', swatch: 'oklch(0.541 0.281 293.009)' },
	{ value: 'green', label: 'Green', swatch: 'oklch(0.627 0.194 149.214)' },
	{ value: 'orange', label: 'Orange', swatch: 'oklch(0.646 0.222 41.116)' },
	{ value: 'rose', label: 'Rose', swatch: 'oklch(0.586 0.253 17.585)' }
] as const;

export type Accent = (typeof ACCENTS)[number]['value'];

export const RADII = ['0', '0.3', '0.5', '0.625', '0.75', '1'] as const;
export type Radius = (typeof RADII)[number];

export const DEFAULT_APPEARANCE: Appearance = { accent: 'default', radius: '0.625' };

export interface Appearance {
	accent: Accent;
	radius: Radius;
}

const KEY = 'appearance';

export function loadAppearance(): Appearance {
	try {
		const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Appearance> | null;
		return {
			accent: ACCENTS.some((a) => a.value === saved?.accent) ? saved!.accent! : DEFAULT_APPEARANCE.accent,
			radius: RADII.includes(saved?.radius as Radius) ? saved!.radius! : DEFAULT_APPEARANCE.radius
		};
	} catch {
		return DEFAULT_APPEARANCE; // storage blocked or corrupt
	}
}

/** Sets the accent and radius on <html>. */
export function applyAppearance({ accent, radius }: Appearance) {
	const root = document.documentElement;
	if (accent === 'default') delete root.dataset.accent;
	else root.dataset.accent = accent;
	if (radius === DEFAULT_APPEARANCE.radius) root.style.removeProperty('--radius');
	else root.style.setProperty('--radius', `${radius}rem`);
}

/** Applies and remembers the choice. */
export function saveAppearance(appearance: Appearance) {
	applyAppearance(appearance);
	try {
		localStorage.setItem(KEY, JSON.stringify(appearance));
	} catch {
		// storage blocked: the choice lasts for this page load
	}
}
