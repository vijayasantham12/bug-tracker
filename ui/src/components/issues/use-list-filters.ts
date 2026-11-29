import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { filtersToQuery, parseFilters, type Filters, type Sort } from '@/lib/filters';

export type SetFilters = (patch: Partial<Filters>) => void;

/** Adds `v` to `arr`, or removes it if present. */
export function toggle<T>(arr: T[], v: T) {
	return arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v];
}

/** Columns that sort ascending on first click; the rest start newest/largest first. */
const ASC_FIRST: Sort[] = ['title', 'app', 'priority', 'status', 'milestone', 'size'];

/** The issue list's filters live in the URL; any filter or sort change goes back to page 1. */
export function useListFilters() {
	const [sp] = useSearchParams();
	const navigate = useNavigate();
	const filters = useMemo(() => parseFilters(sp), [sp]);
	// debounced callers (search) must not apply a patch on top of stale filters
	const latest = useRef(filters);
	useEffect(() => {
		latest.current = filters;
	}, [filters]);

	const setFilters: SetFilters = useCallback(
		(patch) => {
			const p = { ...patch };
			if (p.apps && p.inbox === undefined) p.inbox = false;
			if (p.inbox) p.apps = [];
			navigate(`/${filtersToQuery({ ...latest.current, page: 1, ...p })}`, { replace: true });
		},
		[navigate]
	);

	const sortBy = useCallback(
		(s: Sort) => {
			const f = latest.current;
			if (f.sort === s) setFilters({ dir: f.dir === 'asc' ? 'desc' : 'asc' });
			else setFilters({ sort: s, dir: ASC_FIRST.includes(s) ? 'asc' : 'desc' });
		},
		[setFilters]
	);

	const pageUrl = useCallback((n: number) => `/${filtersToQuery({ ...filters, page: n })}`, [filters]);

	const isFiltered = filtersToQuery({ ...filters, sort: 'id', dir: 'desc', page: 1 }) !== '';
	const inboxOnly =
		filtersToQuery({ ...filters, dateField: 'created', sort: 'id', dir: 'desc', page: 1 }) === '?inbox=1';
	/** saved views store the current filters + sort, without the page */
	const viewQuery = filtersToQuery({ ...filters, page: 1 });

	return { filters, setFilters, sortBy, pageUrl, isFiltered, inboxOnly, viewQuery };
}

export const SORT_LABEL: Record<Sort, string> = {
	id: 'Number',
	title: 'Title',
	app: 'App',
	status: 'Status',
	priority: 'Priority',
	type: 'Type',
	milestone: 'Milestone',
	size: 'Size',
	updated: 'Updated',
	created: 'Created'
};

/** Local calendar date as YYYY-MM-DD. */
export { formatDay as isoDate } from '@/components/date-picker';
