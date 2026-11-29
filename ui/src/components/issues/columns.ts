import { useState } from 'react';

/** Display settings of the issue list (the Display menu), remembered per browser. */

export const GROUPINGS = [
	{ value: 'status', label: 'Status' },
	{ value: 'priority', label: 'Priority' },
	{ value: 'app', label: 'App' },
	{ value: 'milestone', label: 'Milestone' },
	{ value: 'type', label: 'Type' },
	{ value: 'none', label: 'No grouping' }
] as const;
export type Grouping = (typeof GROUPINGS)[number]['value'];

/** Row properties the Display menu can hide (title always shows). */
export const PROPERTIES = [
	{ key: 'id', label: 'ID' },
	{ key: 'status', label: 'Status' },
	{ key: 'priority', label: 'Priority' },
	{ key: 'type', label: 'Type' },
	{ key: 'app', label: 'App' },
	{ key: 'labels', label: 'Labels' },
	{ key: 'milestone', label: 'Milestone' },
	{ key: 'size', label: 'Size' },
	{ key: 'due', label: 'Due' },
	{ key: 'age', label: 'Bug age' },
	{ key: 'updated', label: 'Updated' }
] as const;
export type Property = (typeof PROPERTIES)[number]['key'];

export const DENSITIES = [
	{ value: 'compact', label: 'Compact' },
	{ value: 'comfortable', label: 'Comfortable' }
] as const;
export type Density = (typeof DENSITIES)[number]['value'];

export type ViewMode = 'list' | 'board';

function load<T>(key: string, parse: (v: unknown) => T | undefined, fallback: T): T {
	try {
		const raw = localStorage.getItem(key);
		return raw === null ? fallback : (parse(JSON.parse(raw)) ?? fallback);
	} catch {
		return fallback; // unreadable or blocked storage
	}
}

function save(key: string, value: unknown) {
	try {
		localStorage.setItem(key, JSON.stringify(value));
	} catch {
		// storage blocked: the choice just lasts until reload
	}
}

const strings = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined);
const oneOf =
	<T extends string>(values: readonly T[]) =>
	(v: unknown) =>
		values.includes(v as T) ? (v as T) : undefined;

export function useDisplay() {
	const [grouping, setGroupingState] = useState<Grouping>(() =>
		load('list.grouping', oneOf(GROUPINGS.map((g) => g.value)), 'none')
	);
	const [density, setDensityState] = useState<Density>(() =>
		load('list.density', oneOf(DENSITIES.map((d) => d.value)), 'compact')
	);
	const [view, setViewState] = useState<ViewMode>(() => load('list.view', oneOf(['list', 'board'] as const), 'list'));
	const [hidden, setHidden] = useState<string[]>(() => load('list.hiddenProps', strings, ['size']));
	const [collapsed, setCollapsed] = useState<string[]>(() => load('list.collapsed', strings, []));
	const [fullWidth, setFullWidthState] = useState<boolean>(() =>
		load('list.fullWidth', (v) => (typeof v === 'boolean' ? v : undefined), false)
	);

	const setGrouping = (g: Grouping) => {
		setGroupingState(g);
		save('list.grouping', g);
	};
	const setDensity = (d: Density) => {
		setDensityState(d);
		save('list.density', d);
	};
	const setView = (v: ViewMode) => {
		setViewState(v);
		save('list.view', v);
	};
	const setFullWidth = (on: boolean) => {
		setFullWidthState(on);
		save('list.fullWidth', on);
	};
	const toggleProp = (p: Property) => {
		const next = hidden.includes(p) ? hidden.filter((x) => x !== p) : [...hidden, p];
		setHidden(next);
		save('list.hiddenProps', next);
	};
	/** collapse keys are `<grouping>:<group key>` */
	const toggleCollapsed = (key: string) => {
		const next = collapsed.includes(key) ? collapsed.filter((x) => x !== key) : [...collapsed, key];
		setCollapsed(next);
		save('list.collapsed', next);
	};
	const show = (p: Property) => !hidden.includes(p);
	const isCollapsed = (key: string) => collapsed.includes(`${grouping}:${key}`);

	return {
		grouping,
		setGrouping,
		density,
		setDensity,
		view,
		setView,
		fullWidth,
		setFullWidth,
		show,
		toggleProp,
		isCollapsed,
		toggleCollapsed: (key: string) => toggleCollapsed(`${grouping}:${key}`)
	};
}
export type Display = ReturnType<typeof useDisplay>;

export const COL = {
	check: 'w-6 shrink-0',
	icon: 'w-6 shrink-0',
	id: 'w-12 shrink-0',
	milestone: 'w-36 shrink-0 justify-start',
	size: 'w-10 shrink-0 justify-center',
	due: 'w-[4.5rem] shrink-0 justify-start',
	app: 'w-28 shrink-0 justify-start',
	updated: 'w-14 shrink-0',
	age: 'w-10 shrink-0 justify-end'
};
