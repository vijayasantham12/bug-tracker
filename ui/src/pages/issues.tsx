import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { InboxIcon } from '@primer/octicons-react';
import { Skeleton } from '@/components/ui/skeleton';
import { QuickAdd, type QuickAddValues } from '@/components/quick-add';
import { useDisplay } from '@/components/issues/columns';
import { EmptyMessage } from '@/components/issues/empty-message';
import { FieldPicker } from '@/components/issues/field-picker';
import type { Field, PickerRequest } from '@/components/issues/options';
import type { FilterContext } from '@/components/issues/filter-defs';
import { groupIssues, type Group } from '@/components/issues/grouping';
import { IssueBoard } from '@/components/issues/issue-board';
import { IssueCards } from '@/components/issues/issue-cards';
import { TrashConfirm, TrashManyConfirm } from '@/components/issues/issue-context-menu';
import { IssueList } from '@/components/issues/issue-list';
import { IssuePeek, type PeekStep } from '@/components/issues/issue-peek';
import type { RowContext } from '@/components/issues/issue-row';
import { ListHeader } from '@/components/issues/list-header';
import { ListPagination } from '@/components/issues/list-pagination';
import { addToToday, copyIssueLink, patchIssues, useIssueActions } from '@/components/issues/row-actions';
import { SavedViews } from '@/components/issues/saved-views';
import { SelectionBar } from '@/components/issues/selection-bar';
import { ShortcutsDialog } from '@/components/issues/shortcuts-dialog';
import { isoDate, useListFilters } from '@/components/issues/use-list-filters';
import { useBootstrap } from '@/hooks/use-bootstrap';
import { modalOpen, useKeydown } from '@/hooks/use-hotkey';
import { getJSON } from '@/lib/api';
import { GROUPED_PAGE_SIZE, PAGE_SIZE, parseFilters } from '@/lib/filters';
import { nav } from '@/lib/nav';
import { queryClient } from '@/lib/query';
import type { IssueList as IssueListData, SavedView } from '@/lib/types';

const PICKER_KEYS: Record<string, Field> = { s: 'status', p: 'priority', t: 'type', m: 'milestone', l: 'labels', a: 'app', d: 'due' };
const EMPTY_LIST: IssueListData = { issues: [], total: 0, upcoming: 0 };

/** Where the list was when you left it (opening an issue page), restored when you come back. */
const memory = { search: '\0', cursorId: null as number | null, scrollY: 0 };

/** The list's query string without the side panel's `peek` param. */
function withoutPeek(search: string) {
	const s = search.replace(/[?&]peek=[^&]*/g, '');
	return s && s[0] !== '?' ? `?${s.slice(1)}` : s;
}

const rowEl = (id: number) => document.querySelector(`[data-issue="${id}"]`);

export default function IssuesPage() {
	const boot = useBootstrap();
	const location = useLocation();
	const navigate = useNavigate();
	const { filters, setFilters, sortBy, pageUrl, isFiltered, inboxOnly, viewQuery } = useListFilters();
	const display = useDisplay();

	// ?peek=<id> opens that issue in a side panel; it is not part of the list query
	const search = withoutPeek(location.search);
	const peekParam = Number(new URLSearchParams(location.search).get('peek'));
	const peekId = Number.isInteger(peekParam) && peekParam > 0 ? peekParam : null;
	// grouped list and board show bigger pages so groups aren't cut at 100 rows
	const pageSize = display.view === 'board' || display.grouping !== 'none' ? GROUPED_PAGE_SIZE : PAGE_SIZE;
	const apiSearch = pageSize === PAGE_SIZE ? search : `${search}${search ? '&' : '?'}limit=${pageSize}`;
	const list = useQuery({
		queryKey: ['issues', apiSearch],
		queryFn: () => getJSON<IssueListData>('/api/issues' + apiSearch),
		placeholderData: keepPreviousData
	});
	const labelsQuery = useQuery({ queryKey: ['labels'], queryFn: () => getJSON<{ labels: string[] }>('/api/labels') });
	const viewsQuery = useQuery({ queryKey: ['views'], queryFn: () => getJSON<{ views: SavedView[] }>('/api/views') });
	const data = list.data ?? EMPTY_LIST;
	const issues = data.issues;
	const views = viewsQuery.data?.views ?? [];
	const labels = labelsQuery.data?.labels ?? [];

	useEffect(() => {
		nav.listUrl = location.pathname + search;
	}, [location.pathname, search]);

	// pushed, so Back closes the panel; a shared ?peek= link closes by dropping the param
	const openPeek = useCallback(
		(id: number) => {
			const base = withoutPeek(location.search);
			navigate({ search: `${base ? `${base}&` : '?'}peek=${id}` }, { state: { peek: true } });
		},
		[location.search, navigate]
	);
	// the sheet and IssueView's onClose can both fire for one Esc: close once
	const closing = useRef(false);
	useEffect(() => {
		closing.current = false;
	}, [peekId]);
	function closePeek() {
		if (peekId === null || closing.current) return;
		closing.current = true;
		if ((location.state as { peek?: boolean } | null)?.peek) navigate(-1);
		else navigate({ search: withoutPeek(location.search) }, { replace: true });
	}
	const { actions, confirm: trashConfirm } = useIssueActions(openPeek);

	const statusById = useMemo(() => new Map(boot.statuses.map((s) => [s.id, s])), [boot.statuses]);
	const searchRef = useRef<HTMLInputElement>(null);
	const quickAddRef = useRef<HTMLDivElement>(null);

	// ---------- groups, and the rows in on-screen order (for j/k and ranges) ----------
	const board = display.view === 'board';
	const groups = useMemo(() => groupIssues(issues, display.grouping, boot), [issues, display.grouping, boot]);
	const boardGroups = useMemo(
		() => groupIssues(issues, display.grouping === 'none' ? 'status' : display.grouping, boot, true),
		[issues, display.grouping, boot]
	);
	const flat = useMemo(
		() =>
			board
				? boardGroups.flatMap((g) => g.issues)
				: display.grouping === 'none'
					? issues
					: groups.filter((g) => !display.isCollapsed(g.key)).flatMap((g) => g.issues),
		[board, boardGroups, groups, issues, display]
	);

	// ---------- selection, freshly added rows, keyboard cursor ----------
	const [selectedRaw, setSelected] = useState<Set<number>>(() => new Set());
	const [fresh, setFresh] = useState<number[]>([]);
	const [cursorId, setCursorId] = useState<number | null>(() => (memory.search === search ? memory.cursorId : null));
	const [picker, setPicker] = useState<PickerRequest | null>(null);
	const [refreshing, setRefreshing] = useState(false);
	const [filterOpen, setFilterOpen] = useState(false);
	const [shortcutsOpen, setShortcutsOpen] = useState(false);
	const [trashIds, setTrashIds] = useState<number[] | null>(null);
	const [prefill, setPrefill] = useState<{ values: QuickAddValues; nonce: number }>();
	/** range selection starts here */
	const anchor = useRef<number | null>(null);
	const hover = useRef<number | null>(null);

	// selections that are no longer visible don't count
	const selected = useMemo(() => {
		const ids = new Set(issues.map((i) => i.id));
		return [...selectedRaw].every((id) => ids.has(id)) ? selectedRaw : new Set([...selectedRaw].filter((id) => ids.has(id)));
	}, [selectedRaw, issues]);
	const selectedRef = useRef(selected);
	useEffect(() => {
		selectedRef.current = selected;
	}, [selected]);
	const cursor = cursorId !== null && flat.some((i) => i.id === cursorId) ? cursorId : null;

	// ---------- coming back from an issue page: same cursor, same scroll ----------
	const restored = useRef(false);
	useEffect(() => {
		if (restored.current || !list.data) return;
		restored.current = true;
		if (memory.search === search && memory.scrollY) requestAnimationFrame(() => window.scrollTo(0, memory.scrollY));
	}, [list.data, search]);
	const leaving = useRef({ search, cursor });
	useEffect(() => {
		leaving.current = { search, cursor };
	}, [search, cursor]);
	useEffect(
		() => () => {
			memory.search = leaving.current.search;
			memory.cursorId = leaving.current.cursor;
			memory.scrollY = window.scrollY;
		},
		[]
	);

	const select = useCallback(
		(id: number, mode: 'toggle' | 'range') => {
			const from = anchor.current;
			if (mode === 'range' && from !== null) {
				const a = flat.findIndex((i) => i.id === from);
				const b = flat.findIndex((i) => i.id === id);
				if (a >= 0 && b >= 0) {
					const range = flat.slice(Math.min(a, b), Math.max(a, b) + 1).map((i) => i.id);
					setSelected((sel) => new Set([...sel, ...range]));
					setCursorId(id);
					return;
				}
			}
			anchor.current = id;
			setCursorId(id);
			setSelected((sel) => {
				const next = new Set(sel);
				if (!next.delete(id)) next.add(id);
				return next;
			});
		},
		[flat]
	);

	/** opened from a row's cell: the whole selection if that row is in it */
	const openPicker = useCallback((field: Field, id: number, el: Element) => {
		const sel = selectedRef.current;
		const ids = sel.has(id) && sel.size > 1 ? [...sel] : [id];
		setPicker({ field, ids, anchor: el.getBoundingClientRect() });
	}, []);

	/** selected rows, else the cursor row, else the hovered row */
	function targets(): number[] {
		if (selected.size) return [...selected];
		const id = cursor ?? hover.current;
		return id !== null ? [id] : [];
	}

	function openPickerFor(field: Field) {
		const ids = targets();
		if (!ids.length) return;
		const el = ids.length === 1 ? rowEl(ids[0]) : null;
		const r = el?.getBoundingClientRect();
		// under the row, roughly where the title starts
		setPicker({ field, ids, anchor: r ? new DOMRect(r.left + 48, r.top, 0, r.height) : null });
	}

	function onCreated(ids: number[]) {
		setFresh(ids);
		setTimeout(() => setFresh([]), 2500);
	}

	async function refresh() {
		if (refreshing) return;
		setRefreshing(true);
		try {
			await queryClient.invalidateQueries();
		} finally {
			setRefreshing(false);
		}
	}

	function addInGroup(g: Group) {
		setPrefill({ values: g.prefill, nonce: Date.now() });
		window.scrollTo({ top: 0, behavior: 'smooth' });
	}

	function focusComposer() {
		quickAddRef.current?.querySelector('textarea')?.focus();
	}

	function moveCursor(delta: number, extend = false) {
		if (!flat.length) return;
		const at = cursor === null ? -1 : flat.findIndex((i) => i.id === cursor);
		const next = flat[at < 0 ? (delta > 0 ? 0 : flat.length - 1) : Math.max(0, Math.min(flat.length - 1, at + delta))];
		if (extend) {
			const ids = [next.id, ...(at >= 0 ? [flat[at].id] : [])];
			setSelected((sel) => new Set([...sel, ...ids]));
			if (anchor.current === null && at >= 0) anchor.current = flat[at].id;
		} else anchor.current = next.id;
		setCursorId(next.id);
		rowEl(next.id)?.scrollIntoView({ block: 'nearest' });
	}

	// side panel j/k: neighbours in on-screen order; stepping replaces the history entry (Back still
	// closes the panel in one go) and moves the list cursor along so closing lands on that row
	const peekAt = peekId === null ? -1 : flat.findIndex((i) => i.id === peekId);
	const peekStep: PeekStep | undefined =
		peekAt < 0
			? undefined
			: {
					prev: peekAt > 0 ? flat[peekAt - 1].id : null,
					next: peekAt < flat.length - 1 ? flat[peekAt + 1].id : null,
					go: (id) => {
						const base = withoutPeek(location.search);
						navigate({ search: `${base ? `${base}&` : '?'}peek=${id}` }, { replace: true, state: location.state });
						anchor.current = id;
						setCursorId(id);
						rowEl(id)?.scrollIntoView({ block: 'nearest' });
					}
				};

	function trashTargets() {
		const ids = targets();
		if (!ids.length) return;
		if (ids.length === 1 && !selected.size) {
			const issue = issues.find((i) => i.id === ids[0]);
			if (issue) actions.trash(issue);
		} else setTrashIds(ids);
	}

	// ---------- keyboard-first: see ShortcutsDialog for the list ----------
	useKeydown((e) => {
		if (modalOpen() || document.querySelector('[role="menu"]')) return;
		const k = e.key;
		// ⌘⇧C / Ctrl+Shift+C: copy link to the cursor (or first selected) issue
		if ((e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey && k.toLowerCase() === 'c') {
			const id = cursor ?? targets()[0];
			if (id === undefined) return;
			e.preventDefault();
			void copyIssueLink(id);
			return;
		}
		if (e.metaKey || e.ctrlKey || e.altKey) return;
		const current = cursor !== null ? cursor : null;
		if (k === '/') searchRef.current?.focus();
		else if (k === '?') setShortcutsOpen(true);
		else if (k === 'f') setFilterOpen(true);
		else if (k === 'j' || (k === 'ArrowDown' && !e.shiftKey)) moveCursor(1);
		else if (k === 'k' || (k === 'ArrowUp' && !e.shiftKey)) moveCursor(-1);
		else if (k === 'ArrowDown' && e.shiftKey) moveCursor(1, true);
		else if (k === 'ArrowUp' && e.shiftKey) moveCursor(-1, true);
		else if (k === 'Enter' && e.shiftKey && current !== null) navigate(`/issues/${current}`);
		else if ((k === 'Enter' || k === 'o') && current !== null) openPeek(current);
		else if (k === 'x' && (current ?? hover.current) !== null) select((current ?? hover.current)!, 'toggle');
		else if (k === 'r') void refresh();
		else if (k === 'c') focusComposer();
		else if (PICKER_KEYS[k] && targets().length) openPickerFor(PICKER_KEYS[k]);
		else if ((k === '#' || k === 'Backspace' || k === 'Delete') && targets().length) trashTargets();
		else if (k === 'Escape' && (selected.size || cursor !== null)) {
			if (selected.size) setSelected(new Set());
			else setCursorId(null);
		} else return;
		// handled: also stops the shell's own single-letter shortcuts (`m` → capture)
		e.preventDefault();
	});

	const [today] = useState(() => isoDate(new Date()));
	const setHover = useCallback((id: number | null) => {
		hover.current = id;
	}, []);
	const ctx: RowContext = useMemo(
		() => ({
			statusById,
			statuses: boot.statuses,
			milestones: boot.milestones,
			todayIds: boot.todayIds,
			today,
			show: display.show,
			density: display.density,
			actions,
			setFilters,
			select,
			openPicker,
			setHover
		}),
		[statusById, boot, today, display.show, display.density, actions, setFilters, select, openPicker, setHover]
	);

	const filterCtx: FilterContext = {
		statuses: boot.statuses,
		apps: boot.apps,
		milestones: boot.milestones,
		labels,
		upcoming: data.upcoming
	};

	const pages = Math.max(1, Math.ceil(data.total / pageSize));
	const first = (filters.page - 1) * pageSize + 1;
	const count =
		data.total > pageSize && issues.length
			? `${first}–${first + issues.length - 1} of ${data.total.toLocaleString()}`
			: `${data.total} issue${data.total === 1 ? '' : 's'}`;

	const empty = (
		<EmptyMessage
			total={data.total}
			page={filters.page}
			pages={pages}
			pageUrl={pageUrl}
			inboxOnly={inboxOnly}
			isFiltered={isFiltered}
			onClearFilters={() => setFilters({ ...parseFilters(new URLSearchParams()), sort: filters.sort, dir: filters.dir })}
			onCreate={focusComposer}
		/>
	);

	return (
		<div className="text-sm">
			{filters.inbox && (
				<h1 className="mb-2 flex items-center gap-1.5 text-[13px] font-medium" title="Capture now, organize later. Move an issue to an app when you're ready.">
					<InboxIcon className="size-4 text-muted-foreground" />
					Inbox
				</h1>
			)}

			{/* phones use the shell's + tab instead */}
			<div ref={quickAddRef} className="mb-3 max-md:hidden">
				<QuickAdd inbox={filters.inbox} onCreated={onCreated} prefill={prefill} />
			</div>

			<SavedViews views={views} viewQuery={viewQuery} isFiltered={isFiltered} />

			<ListHeader
				filters={filters}
				setFilters={setFilters}
				isFiltered={isFiltered}
				ctx={filterCtx}
				count={count}
				refreshing={refreshing}
				onRefresh={refresh}
				searchRef={searchRef}
				filterOpen={filterOpen}
				setFilterOpen={setFilterOpen}
				display={display}
				onShortcuts={() => setShortcutsOpen(true)}
			/>

			{list.isPending ? (
				<div className="mt-2 space-y-1">
					{Array.from({ length: 10 }, (_, i) => (
						<Skeleton key={i} className="h-8 w-full" />
					))}
				</div>
			) : list.isError && !list.data ? (
				<p className="mt-6 text-center text-destructive">Could not load issues: {list.error.message}</p>
			) : board ? (
				<div className="mt-3">
					<IssueBoard
						groups={boardGroups}
						groupBy={display.grouping === 'none' ? 'status' : display.grouping}
						selected={selected}
						cursorId={cursor}
						ctx={ctx}
						onAdd={addInGroup}
						onMove={(ids, g) => {
							if (!g.patch) return;
							void patchIssues(ids, g.patch).then((ok) => {
								if (ok) toast(`${ids.length === 1 ? `#${ids[0]}` : `${ids.length} issues`} → ${g.label}`);
							});
						}}
					/>
				</div>
			) : (
				<div
					data-full-width={display.fullWidth || undefined}
					className={list.isPlaceholderData ? 'opacity-70 transition-opacity' : undefined}
				>
					<IssueCards
						issues={issues}
						statuses={boot.statuses}
						statusById={statusById}
						todayIds={boot.todayIds}
						today={today}
						fresh={fresh}
						actions={actions}
						empty={empty}
					/>
					<IssueList
						groups={groups}
						display={display}
						selected={selected}
						cursorId={cursor}
						fresh={fresh}
						ctx={ctx}
						onAdd={addInGroup}
						empty={empty}
						sorting={{ sort: filters.sort, dir: filters.dir, onSort: sortBy }}
						onToggleAll={() =>
							setSelected(selected.size >= issues.length && issues.length > 0 ? new Set() : new Set(issues.map((i) => i.id)))
						}
					/>
				</div>
			)}

			<ListPagination page={filters.page} pages={pages} pageUrl={pageUrl} count={count} />

			<SelectionBar
				count={selected.size}
				onPick={(field, el) => setPicker({ field, ids: [...selected], anchor: el.getBoundingClientRect() })}
				onToday={() => void addToToday([...selected], boot.todayIds)}
				onTrash={() => setTrashIds([...selected])}
				onClear={() => setSelected(new Set())}
			/>
			<FieldPicker request={picker} onClose={() => setPicker(null)} issues={issues} boot={boot} labels={labels} />
			<ShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
			<IssuePeek id={peekId} onClose={closePeek} step={peekStep} />
			<TrashConfirm {...trashConfirm} />
			<TrashManyConfirm
				ids={trashIds}
				onDone={(trashed) => {
					if (trashed) setSelected(new Set());
					setTrashIds(null);
				}}
			/>
		</div>
	);
}
