import type { QueryKey } from '@tanstack/react-query';
import { toast } from 'sonner';
import { api, getJSON } from './api';
import { queryClient } from './query';
import type {
	Bootstrap,
	DashboardData,
	DoneData,
	Issue,
	IssueDetail,
	IssueEvent,
	IssueList,
	IssueLink,
	IssuePatch,
	IssueRef,
	Relation
} from './types';

/*
 * Optimistic writes: the caches change at once, the request runs, a failure puts the caches back
 * (and toasts), and afterwards only the affected queries refetch, in the background. Rows keep
 * their place in a list until that refetch (a status change doesn't re-sort or drop the row).
 */

/** How long an issue's detail stays fresh: hover prefetches, the peek and the page share it. */
export const ISSUE_STALE = 30_000;

export const issueKey = (id: number) => ['issue', id] as const;

/** The one query definition for an issue's detail. */
export const issueQuery = (id: number) => ({
	queryKey: issueKey(id),
	queryFn: () => getJSON<IssueDetail>(`/api/issues/${id}`),
	staleTime: ISSUE_STALE
});

const LISTS = ['issues'];
const DONE = ['done'];
const DASHBOARD = ['dashboard'];
const BOOTSTRAP = ['bootstrap'];
const DETAILS = ['issue'];

/** What creating issues can change (quick add, capture, share, sub-issues). */
export const CREATED_KEYS: QueryKey[] = [LISTS, BOOTSTRAP, DASHBOARD, DONE, ['labels']];

// ---------- background invalidation, held back while other optimistic writes are in flight ----------

let pending = 0;
const queued = new Map<string, { queryKey: QueryKey; refetch: boolean }>();

function queue(keys: QueryKey[], refetch = true) {
	for (const queryKey of keys) {
		const id = JSON.stringify(queryKey);
		const cur = queued.get(id);
		queued.set(id, { queryKey, refetch: refetch || !!cur?.refetch });
	}
}

/** A refetch now could overwrite another write's optimistic state with older server data. */
function flush() {
	if (pending > 0) return;
	const all = [...queued.values()];
	queued.clear();
	for (const { queryKey, refetch } of all)
		// refetch: false only marks it stale (e.g. a trashed issue, whose refetch would 404)
		void queryClient.invalidateQueries({ queryKey, refetchType: refetch ? 'active' : 'none' }).catch(() => {});
}

type Snapshot = [QueryKey, unknown][];

interface Write<T> {
	/** prefixes to snapshot (and cancel, unless `cancel` is given) before `apply` */
	touch: QueryKey[];
	/** in-flight fetches to cancel so they can't overwrite `apply` (default: `touch`) */
	cancel?: QueryKey[];
	/** the optimistic cache change */
	apply: () => void;
	request: () => Promise<T>;
	/** refetched (in the background) once no optimistic write is pending */
	invalidate: QueryKey[];
	/** marked stale without refetching */
	stale?: QueryKey[];
}

/** Runs an optimistic write; resolves with the response, rejects (after rolling back) on failure. */
export async function optimistic<T>(write: Write<T>): Promise<T> {
	const { touch, cancel = touch, apply, request, invalidate, stale = [] } = write;
	pending++;
	let snapshot: Snapshot = [];
	try {
		// cancelled fetches revert their query first, so this has to finish before `apply`
		await Promise.all(cancel.map((queryKey) => queryClient.cancelQueries({ queryKey })));
		snapshot = touch.flatMap((queryKey) => queryClient.getQueriesData({ queryKey }));
		apply();
		return await request();
	} catch (err) {
		for (const [key, data] of snapshot) queryClient.setQueryData(key, data);
		throw err;
	} finally {
		pending--;
		queue(invalidate);
		queue(stale, false);
		flush();
	}
}

/** JSON request without api()'s own invalidation; it still toasts failures. */
const send = <T = { ok: true }>(method: string, url: string, body?: unknown) =>
	api<T>(method, url, body, { invalidate: [] });

// ---------- cache helpers ----------

const boot = () => queryClient.getQueryData<Bootstrap>(BOOTSTRAP);

function mapLists(fn: (issues: Issue[]) => Issue[]) {
	queryClient.setQueriesData<IssueList>({ queryKey: LISTS }, (d) => {
		if (!d) return d;
		const issues = fn(d.issues);
		return issues === d.issues ? d : { ...d, issues, total: d.total - (d.issues.length - issues.length) };
	});
	queryClient.setQueriesData<DoneData>({ queryKey: DONE }, (d) => {
		if (!d) return d;
		const issues = fn(d.issues) as DoneData['issues'];
		return issues === d.issues ? d : { ...d, issues };
	});
	queryClient.setQueriesData<DashboardData>({ queryKey: DASHBOARD }, (d) => {
		if (!d) return d;
		const next = { ...d };
		let changed = false;
		for (const k of ['inProgress', 'upNext', 'quickWins', 'shipped', 'today'] as const) {
			const list = fn(d[k]);
			if (list !== d[k]) {
				next[k] = list;
				changed = true;
			}
		}
		return changed ? next : d;
	});
}

/** Every cached issue detail. */
function mapDetails(fn: (d: IssueDetail) => IssueDetail) {
	queryClient.setQueriesData<IssueDetail>({ queryKey: DETAILS }, (d) => (d ? fn(d) : d));
}

function mapDetail(id: number, fn: (d: IssueDetail) => IssueDetail) {
	queryClient.setQueryData<IssueDetail>(issueKey(id), (d) => (d ? fn(d) : d));
}

/** Replaces matching items, keeping the array (and its identity) when nothing matched. */
function mapWhere<T>(list: T[], hit: (t: T) => boolean, fn: (t: T) => T): T[] {
	let changed = false;
	const out = list.map((t) => {
		if (!hit(t)) return t;
		changed = true;
		return fn(t);
	});
	return changed ? out : list;
}

function filterOut<T>(list: T[], drop: (t: T) => boolean): T[] {
	const out = list.filter((t) => !drop(t));
	return out.length === list.length ? list : out;
}

/** A cached copy of the issue, from any list or detail. */
export function cachedIssue(id: number): Issue | undefined {
	const detail = queryClient.getQueryData<IssueDetail>(issueKey(id));
	if (detail) return detail.issue;
	for (const [, d] of queryClient.getQueriesData<IssueList>({ queryKey: LISTS })) {
		const hit = d?.issues.find((i) => i.id === id);
		if (hit) return hit;
	}
	const dash = queryClient.getQueryData<DashboardData>(DASHBOARD);
	if (dash)
		for (const k of ['today', 'inProgress', 'upNext', 'quickWins', 'shipped'] as const) {
			const hit = dash[k].find((i) => i.id === id);
			if (hit) return hit;
		}
	return undefined;
}

const isClosedStatus = (statusId: number) => !!boot()?.statuses.find((s) => s.id === statusId)?.isClosed;

/** The patch as Issue fields, with the denormalised names filled in from bootstrap. */
function issueFields(patch: IssuePatch): Partial<Issue> {
	// the description editor shows its own text; rolling it back on failure would eat the draft
	const { description: _description, ...rest } = patch;
	const out: Partial<Issue> = rest;
	const b = boot();
	if ('appId' in patch) {
		const app = b?.apps.find((a) => a.id === patch.appId);
		out.appName = app?.name ?? '';
		out.appColor = app?.color ?? '';
	}
	// mirror the server: another app drops the milestone, another milestone drops the piece
	if ('appId' in patch && !('milestoneId' in patch)) out.milestoneId = null;
	if ('milestoneId' in out) {
		out.milestoneName = b?.milestones.find((m) => m.id === out.milestoneId)?.name ?? null;
		if (!('scopeId' in patch)) out.scopeId = null;
	}
	if ('scopeId' in out)
		out.scopeName =
			b?.milestones.flatMap((m) => m.scopes).find((s) => s.id === out.scopeId)?.name ?? null;
	return out;
}

function patched(issue: Issue, fields: Partial<Issue>, now: string): Issue {
	const next = { ...issue, ...fields, updatedAt: now };
	if (fields.statusId !== undefined && fields.statusId !== issue.statusId) {
		const closed = isClosedStatus(fields.statusId);
		next.closedAt = closed ? (issue.closedAt ?? now) : null;
	}
	return next;
}

function patchRef<T extends IssueRef>(ref: T, fields: Partial<Issue>): T {
	const next = { ...ref };
	if (fields.title !== undefined) next.title = fields.title;
	if (fields.statusId !== undefined) {
		next.statusId = fields.statusId;
		next.isClosed = isClosedStatus(fields.statusId);
	}
	return next;
}

function applyPatches(updates: { id: number; patch: IssuePatch }[]) {
	const now = new Date().toISOString();
	const byId = new Map(updates.map((u) => [u.id, issueFields(u.patch)]));
	const hit = (i: { id: number }) => byId.has(i.id);
	mapLists((list) => mapWhere(list, hit, (i) => patched(i, byId.get(i.id)!, now)));
	mapDetails((d) => {
		const own = byId.get(d.issue.id);
		const subtasks = mapWhere(d.subtasks, hit, (r) => patchRef(r, byId.get(r.id)!));
		const parent = d.parent && hit(d.parent) ? patchRef(d.parent, byId.get(d.parent.id)!) : d.parent;
		const relations = mapWhere(
			d.relations,
			(r: Relation) => byId.has(r.otherId),
			(r) => {
				const f = byId.get(r.otherId)!;
				return {
					...r,
					otherTitle: f.title ?? r.otherTitle,
					otherClosed: f.statusId !== undefined ? isClosedStatus(f.statusId) : r.otherClosed
				};
			}
		);
		if (!own && subtasks === d.subtasks && parent === d.parent && relations === d.relations) return d;
		return { ...d, issue: own ? patched(d.issue, own, now) : d.issue, subtasks, parent, relations };
	});
}

/** Issues whose details show these issues (parents, for sub-issue progress). */
function parentsOf(ids: number[]) {
	return ids.map((id) => cachedIssue(id)?.parentId).filter((p): p is number => typeof p === 'number');
}

function patchKeys(ids: number[], patches: IssuePatch[]): QueryKey[] {
	const keys: QueryKey[] = [LISTS, DONE, DASHBOARD, BOOTSTRAP, ...[...ids, ...parentsOf(ids)].map(issueKey)];
	if (patches.some((p) => 'labels' in p)) keys.push(['labels']);
	if (patches.some((p) => 'statusId' in p || 'milestoneId' in p)) keys.push(['milestone']);
	if (patches.some((p) => 'parentId' in p))
		for (const p of patches) if (typeof p.parentId === 'number') keys.push(issueKey(p.parentId));
	return keys;
}

const ISSUE_DATA: QueryKey[] = [LISTS, DONE, DASHBOARD, DETAILS];
/** List fetches and these issues' own details; other details (e.g. a hover prefetch) keep loading. */
const cancelFor = (ids: number[]): QueryKey[] => [
	LISTS,
	DONE,
	DASHBOARD,
	...[...ids, ...parentsOf(ids)].map(issueKey)
];

// ---------- issues ----------

/** Applies one patch to one or more issues; rejects on failure (already toasted, caches restored). */
export function optimisticIssuePatch(ids: number[], patch: IssuePatch) {
	return optimistic({
		touch: ISSUE_DATA,
		cancel: cancelFor(ids),
		apply: () => applyPatches(ids.map((id) => ({ id, patch }))),
		request: () =>
			ids.length === 1
				? send('PATCH', `/api/issues/${ids[0]}`, patch)
				: send('PATCH', '/api/issues', { ids, patch }),
		invalidate: patchKeys(ids, [patch])
	});
}

/** A different patch per issue (e.g. each issue's own label list). */
export function optimisticIssuePatches(updates: { id: number; patch: IssuePatch }[]) {
	return optimistic({
		touch: ISSUE_DATA,
		cancel: cancelFor(updates.map((u) => u.id)),
		apply: () => applyPatches(updates),
		request: () => Promise.all(updates.map((u) => send('PATCH', `/api/issues/${u.id}`, u.patch))),
		invalidate: patchKeys(
			updates.map((u) => u.id),
			updates.map((u) => u.patch)
		)
	});
}

/** Moves issues (and their active sub-issues) to the Trash; their rows go at once. */
export function optimisticTrash(ids: number[]) {
	const parents = parentsOf(ids);
	return optimistic({
		touch: [...ISSUE_DATA, BOOTSTRAP],
		cancel: [...cancelFor(ids), BOOTSTRAP],
		apply: () => {
			const gone = new Set(ids);
			const drop = (i: Issue) =>
				gone.has(i.id) || (i.parentId !== null && gone.has(i.parentId) && !isClosedStatus(i.statusId));
			mapLists((list) => filterOut(list, drop));
			mapDetails((d) => {
				const subtasks = filterOut(d.subtasks, (r) => gone.has(r.id));
				return subtasks === d.subtasks ? d : { ...d, subtasks };
			});
			queryClient.setQueryData<Bootstrap>(BOOTSTRAP, (b) =>
				b && { ...b, todayIds: b.todayIds.filter((id) => !gone.has(id)) }
			);
		},
		request: () => send('DELETE', '/api/issues', { ids }),
		invalidate: [LISTS, DONE, DASHBOARD, BOOTSTRAP, ['trash'], ['milestone'], ...parents.map(issueKey)],
		// a refetch of a trashed issue would 404
		stale: ids.map(issueKey)
	});
}

/** Restores issues from the Trash (Undo). */
export const restoreIssues = (ids: number[]) =>
	api<{ ids: number[] }>('POST', '/api/trash', { ids }, {
		invalidate: [LISTS, DONE, DASHBOARD, BOOTSTRAP, ['trash'], ['milestone'], ...ids.map(issueKey)]
	});

/**
 * Trash with an Undo toast, both shown at once. Resolves false on failure: the rows come back,
 * the error is toasted and the Undo toast goes away.
 */
export function trashWithUndo(ids: number[], message: string, onRestored: () => void) {
	const done = optimisticTrash(ids).then(
		() => true,
		() => false
	);
	const toastId = toast(message, {
		action: {
			label: 'Undo',
			onClick: () =>
				void done.then(async (ok) => {
					if (!ok) return;
					try {
						await restoreIssues(ids);
						onRestored();
					} catch {
						// api() already toasted the error
					}
				})
		}
	});
	void done.then((ok) => {
		if (!ok) toast.dismiss(toastId);
	});
	return done;
}

// ---------- Today ----------

function setTodayCaches(ids: number[]) {
	queryClient.setQueryData<Bootstrap>(BOOTSTRAP, (b) => b && { ...b, todayIds: ids });
	queryClient.setQueryData<DashboardData>(DASHBOARD, (d) => {
		if (!d) return d;
		const known = new Map(d.today.map((i) => [i.id, i]));
		const today = ids.map((id) => known.get(id) ?? cachedIssue(id)).filter((i): i is Issue => !!i);
		return { ...d, today };
	});
}

const todayIds = () =>
	boot()?.todayIds ?? queryClient.getQueryData<DashboardData>(DASHBOARD)?.today.map((i) => i.id) ?? [];

const TODAY_KEYS: QueryKey[] = [BOOTSTRAP, DASHBOARD];

/** Adds (`add`) or removes one issue from Today. */
export function setToday(id: number, add: boolean) {
	return optimistic({
		touch: TODAY_KEYS,
		apply: () => {
			const cur = todayIds().filter((x) => x !== id);
			setTodayCaches(add ? [...cur, id] : cur);
		},
		request: () => send(add ? 'POST' : 'DELETE', '/api/today', { issueId: id }),
		invalidate: TODAY_KEYS
	});
}

/** Adds several issues to Today, one request each (the endpoint takes one). */
export function addManyToToday(ids: number[]) {
	return optimistic({
		touch: TODAY_KEYS,
		apply: () => setTodayCaches([...new Set([...todayIds(), ...ids])]),
		request: async () => {
			for (const id of ids) await send('POST', '/api/today', { issueId: id });
		},
		invalidate: TODAY_KEYS
	});
}

/** New Today order (409 when another device changed the list: rolled back and refetched). */
export function reorderToday(ids: number[]) {
	return optimistic({
		touch: TODAY_KEYS,
		apply: () => setTodayCaches(ids),
		request: () => send('PATCH', '/api/today', { ids }),
		invalidate: TODAY_KEYS
	});
}

// ---------- comments, links, attachments ----------

let tempId = 0;
/** Negative ids mark rows that only exist locally until the refetch replaces them. */
const nextTempId = () => --tempId;

function bumpCount(issueId: number, field: 'commentCount' | 'attachmentCount', by: number) {
	const hit = (i: Issue) => i.id === issueId;
	mapLists((list) => mapWhere(list, hit, (i) => ({ ...i, [field]: Math.max(0, i[field] + by) })));
	mapDetail(issueId, (d) => ({ ...d, issue: { ...d.issue, [field]: Math.max(0, d.issue[field] + by) } }));
}

export function addComment(issueId: number, body: string) {
	const user = boot()?.user;
	return optimistic({
		touch: [issueKey(issueId), LISTS],
		apply: () => {
			const ev: IssueEvent = {
				id: nextTempId(),
				kind: 'comment',
				field: null,
				oldValue: null,
				newValue: null,
				body,
				userId: user?.id ?? null,
				userName: user?.name ?? null,
				createdAt: new Date().toISOString()
			};
			mapDetail(issueId, (d) => ({ ...d, events: [...d.events, ev] }));
			bumpCount(issueId, 'commentCount', 1);
		},
		request: () => send('POST', `/api/issues/${issueId}/comments`, { body }),
		invalidate: [issueKey(issueId)]
	});
}

export function deleteComment(issueId: number, eventId: number) {
	return optimistic({
		touch: [issueKey(issueId), LISTS],
		apply: () => {
			mapDetail(issueId, (d) => ({ ...d, events: d.events.filter((e) => e.id !== eventId) }));
			bumpCount(issueId, 'commentCount', -1);
		},
		request: () => send('DELETE', `/api/issues/${issueId}/comments`, { eventId }),
		invalidate: [issueKey(issueId)]
	});
}

export function addLink(issueId: number, url: string, title?: string) {
	return optimistic({
		touch: [issueKey(issueId)],
		apply: () => {
			const link: IssueLink = { id: nextTempId(), url, title: title ?? null };
			mapDetail(issueId, (d) => ({ ...d, links: [...d.links, link] }));
		},
		request: () => send('POST', `/api/issues/${issueId}/links`, { url, title }),
		invalidate: [issueKey(issueId)]
	});
}

export function deleteLink(issueId: number, linkId: number) {
	return optimistic({
		touch: [issueKey(issueId)],
		apply: () => mapDetail(issueId, (d) => ({ ...d, links: d.links.filter((l) => l.id !== linkId) })),
		request: () => send('DELETE', `/api/issues/${issueId}/links`, { linkId }),
		invalidate: [issueKey(issueId)]
	});
}

/** Relations change the other issue too, and "blocked" flags in lists. */
const relationKeys = (issueId: number, otherId?: number): QueryKey[] => [
	issueKey(issueId),
	...(otherId ? [issueKey(otherId)] : []),
	LISTS,
	DASHBOARD
];

export const addRelation = (issueId: number, kind: string, otherId: number) =>
	api(
		'POST',
		`/api/issues/${issueId}/relations`,
		{ kind, otherId },
		{ invalidate: relationKeys(issueId, otherId) }
	);

export function deleteRelation(issueId: number, relation: Relation) {
	return optimistic({
		touch: [issueKey(issueId)],
		apply: () =>
			mapDetail(issueId, (d) => ({ ...d, relations: d.relations.filter((r) => r.id !== relation.id) })),
		request: () => send('DELETE', `/api/issues/${issueId}/relations`, { relationId: relation.id }),
		invalidate: relationKeys(issueId, relation.otherId)
	});
}

export function deleteAttachment(issueId: number, attachmentId: number) {
	return optimistic({
		touch: [issueKey(issueId), LISTS],
		apply: () => {
			mapDetail(issueId, (d) => ({ ...d, attachments: d.attachments.filter((a) => a.id !== attachmentId) }));
			bumpCount(issueId, 'attachmentCount', -1);
		},
		request: () => send('DELETE', `/api/issues/${issueId}/attachments`, { attachmentId }),
		invalidate: [issueKey(issueId)]
	});
}

/** What an attachment upload changes. */
export const attachmentKeys = (issueId: number): QueryKey[] => [issueKey(issueId), LISTS];
