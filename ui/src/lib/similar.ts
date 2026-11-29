import { useEffect, useRef, useState } from 'react';
import type { SimilarIssue } from './types';

const cache = new Map<string, SimilarIssue[]>();

/**
 * Duplicate hints for titles being typed: debounced lookups, cached per title.
 * Returns a getter: `hints(title)` → similar open issues.
 */
export function useSimilarHints(titles: string[], delay = 400) {
	const [, setVersion] = useState(0);
	const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
	const key = titles.join('\n');
	useEffect(() => {
		clearTimeout(timer.current);
		const todo = titles
			.map((t) => t.trim().toLowerCase())
			.filter((t, i, all) => t.length >= 6 && all.indexOf(t) === i && !cache.has(t));
		if (!todo.length) return;
		timer.current = setTimeout(async () => {
			const res = await fetch('/api/issues/similar', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ titles: todo })
			}).catch(() => null);
			if (!res?.ok) return;
			const { results } = (await res.json()) as { results: SimilarIssue[][] };
			todo.forEach((t, i) => cache.set(t, results[i] ?? []));
			setVersion((v) => v + 1);
		}, delay);
		return () => clearTimeout(timer.current);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [key, delay]);
	return (title: string) => cache.get(title.trim().toLowerCase()) ?? [];
}
