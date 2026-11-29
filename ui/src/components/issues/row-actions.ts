import { useState, type MouseEvent } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import {
	addManyToToday,
	issueQuery,
	optimisticIssuePatch,
	optimisticIssuePatches,
	setToday,
	trashWithUndo
} from '@/lib/optimistic';
import { queryClient } from '@/lib/query';
import type { Issue, IssuePatch } from '@/lib/types';

/*
 * Every list mutation goes through the helpers in this file; they are optimistic (see
 * lib/optimistic.ts): the row changes at once and only the affected queries refetch afterwards.
 */

const who = (ids: number[]) => (ids.length === 1 ? `#${ids[0]}` : `${ids.length} issues`);

/** Applies one patch to one or more issues. Resolves false on failure (already toasted, rolled back). */
export async function patchIssues(ids: number[], patch: IssuePatch) {
	if (!ids.length) return false;
	try {
		await optimisticIssuePatch(ids, patch);
		return true;
	} catch {
		return false;
	}
}

/** Different patches per issue (e.g. each issue's own label list). */
export async function patchEach(updates: { id: number; patch: IssuePatch }[]) {
	if (!updates.length) return false;
	try {
		await optimisticIssuePatches(updates);
		return true;
	} catch {
		return false;
	}
}

/** Adds `label` to every issue, or removes it from all when they all have it already. */
export function toggleLabel(issues: Issue[], label: string) {
	const all = issues.every((i) => i.labels.includes(label));
	return patchEach(
		issues.map((i) => ({
			id: i.id,
			patch: { labels: all ? i.labels.filter((l) => l !== label) : [...new Set([...i.labels, label])] }
		}))
	);
}

/** Moves issues (and their active subtasks) to the Trash with an Undo toast. Resolves false on failure. */
export function trashIssues(ids: number[]) {
	if (!ids.length) return Promise.resolve(false);
	return trashWithUndo(ids, `Moved ${who(ids)} (and active subtasks) to Trash`, () =>
		toast(`Restored ${who(ids)}`)
	);
}

/** Adds an issue to Today, or removes it (`on` = currently in Today). */
export async function toggleToday(id: number, on: boolean) {
	try {
		await setToday(id, !on);
		toast(on ? `#${id} removed from Today` : `#${id} added to Today`);
	} catch {
		// api() already showed the error
	}
}

/** Adds several issues to Today (the ones already there are skipped). */
export async function addToToday(ids: number[], todayIds: number[]) {
	const add = ids.filter((id) => !todayIds.includes(id));
	if (!add.length) return void toast('Already in Today');
	try {
		await addManyToToday(add);
		toast(`Added ${who(add)} to Today`);
	} catch {
		// api() already showed the error
	}
}

export async function copyIssueLink(id: number) {
	try {
		await navigator.clipboard.writeText(`${location.origin}/issues/${id}`);
		toast.success(`Copied link to #${id}`);
	} catch {
		toast.error('Could not copy the link');
	}
}

let prefetchTimer: ReturnType<typeof setTimeout> | undefined;
/** Hovering a row for a moment warms the issue query and the issue page's code. */
export function prefetchIssue(id: number) {
	clearTimeout(prefetchTimer);
	prefetchTimer = setTimeout(() => {
		void queryClient.prefetchQuery(issueQuery(id));
		void import('@/pages/issue');
	}, 80);
}
export const cancelPrefetch = () => clearTimeout(prefetchTimer);

export interface IssueActions {
	/** full issue page */
	open: (id: number) => void;
	/** side panel over the list */
	peek: (id: number) => void;
	patch: (id: number, patch: IssuePatch) => void;
	/** asks first, then moves to Trash */
	trash: (issue: Issue) => void;
}

/** A plain left click (no modifier, not a new tab) on a link. */
export const isPlainClick = (e: MouseEvent) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;

/** Row actions shared by the list, board and cards; render `<TrashConfirm {...confirm} />` once. */
export function useIssueActions(peek: (id: number) => void) {
	const navigate = useNavigate();
	const [trashing, setTrashing] = useState<Issue | null>(null);

	const actions: IssueActions = {
		open: (id) => navigate(`/issues/${id}`),
		peek,
		patch: (id, patch) => void patchIssues([id], patch),
		trash: setTrashing
	};
	return { actions, confirm: { issue: trashing, onDone: () => setTrashing(null) } };
}
