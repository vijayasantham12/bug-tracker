import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useState } from 'react';

/** Reports whether one part of the page has unsaved input; the page keeps one guard for all. */
export type ReportDirty = (key: string, dirty: boolean) => void;

export const DirtyContext = createContext<ReportDirty>(() => {});

/** Collects dirty flags from the page's components; returns whether any is set. */
export function useDirtyRegistry() {
	const [flags, setFlags] = useState<Record<string, boolean>>({});
	const report = useCallback<ReportDirty>(
		(key, dirty) => setFlags((f) => (!!f[key] === dirty ? f : { ...f, [key]: dirty })),
		[]
	);
	return [Object.values(flags).some(Boolean), report] as const;
}

export function useReportDirty(key: string, dirty: boolean) {
	const report = useContext(DirtyContext);
	useEffect(() => report(key, dirty), [report, key, dirty]);
	useEffect(() => () => report(key, false), [report, key]);
}

/**
 * A local draft of a server value. Every save refreshes the whole issue, so the draft only takes
 * the server copy when that value changed and the draft wasn't edited — changing status
 * mid-description must not wipe what you're typing.
 */
export function useServerDraft<T>(server: T, same: (a: T, b: T) => boolean = Object.is) {
	const [draft, setDraft] = useState(server);
	const [previous, setPrevious] = useState(server);
	if (!same(previous, server)) {
		setPrevious(server);
		if (same(draft, previous)) setDraft(server);
	}
	return [draft, setDraft] as const;
}

/** Ctrl/Cmd+Enter handler for text boxes. */
export function ctrlEnter(fn: (e: React.KeyboardEvent<HTMLElement>) => void) {
	return (e: React.KeyboardEvent<HTMLElement>) => {
		if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
			e.preventDefault();
			fn(e);
		}
	};
}

/** "#12" or "12" → 12; anything else → null. */
export function issueNumber(v: string) {
	const n = Number(v.trim().replace(/^#/, ''));
	return Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * Whether the element is at least `minPx` wide (content box), like a `@container` query but
 * readable in JS — the layout renders properties in one place only, so popovers have one anchor.
 */
export function useContainerWide(ref: React.RefObject<HTMLElement | null>, minPx: number) {
	const [wide, setWide] = useState(false);
	useLayoutEffect(() => {
		const node = ref.current;
		if (!node) return;
		const measure = () => setWide(node.getBoundingClientRect().width >= minPx);
		measure();
		const ro = new ResizeObserver(([entry]) => setWide(entry.contentRect.width >= minPx));
		ro.observe(node);
		return () => ro.disconnect();
	}, [ref, minPx]);
	return wide;
}
