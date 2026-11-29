import { api } from '@/lib/api';
import { CREATED_KEYS, issueKey, optimisticIssuePatch } from '@/lib/optimistic';
import type { Issue, IssuePatch } from '@/lib/types';

/**
 * Writes made from the issue page. Patches are optimistic (the page, lists and dashboard change
 * at once; a failure rolls back and toasts) and resolve once the server has answered.
 */
export const patchIssue = (id: number, patch: IssuePatch) => optimisticIssuePatch([id], patch);

/** A task under `parent`, in the same app and milestone. */
export const createSubIssue = (parent: Issue, title: string) =>
	api<{ ids: number[] }>(
		'POST',
		'/api/issues',
		{
			items: [
				{
					title,
					apps: parent.appId === null ? [] : [parent.appName],
					type: 'task',
					parentId: parent.id,
					milestone: parent.milestoneName ?? undefined
				}
			]
		},
		{ invalidate: [issueKey(parent.id), ...CREATED_KEYS] }
	);
