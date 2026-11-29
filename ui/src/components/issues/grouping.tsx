import type { ReactNode } from 'react';
import { AppDot, PriorityIcon, StatusIcon, TypeIcon } from '@/components/issue-icons';
import { milestoneLabel } from '@/lib/milestones';
import type { QuickAddValues } from '@/lib/quickadd';
import { PRIORITIES, TYPES, TYPE_LABEL, type Bootstrap, type Issue, type IssuePatch } from '@/lib/types';
import type { Grouping } from './columns';
import { inboxIcon } from './options';

export interface Group {
	key: string;
	label: string;
	icon: ReactNode;
	issues: Issue[];
	/** moving an issue into this group (board drag and drop); null when it can't be set */
	patch: IssuePatch | null;
	/** quick add values for a new issue in this group */
	prefill: QuickAddValues;
}

type Def = Omit<Group, 'issues'>;

function defsFor(grouping: Grouping, boot: Pick<Bootstrap, 'statuses' | 'apps' | 'milestones'>): Def[] {
	switch (grouping) {
		case 'status':
			return [...boot.statuses]
				.sort((a, b) => a.position - b.position)
				.map((s) => ({
					key: String(s.id),
					label: s.name,
					icon: <StatusIcon status={s} />,
					patch: { statusId: s.id },
					prefill: { statusId: s.id }
				}));
		case 'priority':
			return PRIORITIES.map((p) => ({
				key: String(p.value),
				label: p.label,
				icon: <PriorityIcon priority={p.value} />,
				patch: { priority: p.value },
				prefill: { priority: p.value }
			}));
		case 'type':
			return TYPES.map((t) => ({
				key: t,
				label: TYPE_LABEL[t],
				icon: <TypeIcon type={t} />,
				patch: { type: t },
				prefill: { type: t }
			}));
		case 'app':
			return [
				{ key: 'inbox', label: 'Inbox', icon: inboxIcon, patch: { appId: null }, prefill: { app: null } },
				...boot.apps
					.filter((a) => !a.archived)
					.map((a) => ({
						key: String(a.id),
						label: a.name,
						icon: <AppDot color={a.color} className="mx-1" />,
						patch: { appId: a.id },
						prefill: { app: a.name }
					}))
			];
		case 'milestone':
			return [
				...[...boot.milestones]
					.sort((a, b) => Number(a.done) - Number(b.done))
					.map((m) => ({
						key: String(m.id),
						label: milestoneLabel(m, boot.apps),
						icon: null,
						// a milestone lives in one app, so the issue goes there too
						patch: { appId: m.appId, milestoneId: m.id },
						prefill: { app: boot.apps.find((a) => a.id === m.appId)?.name ?? null, milestone: m.name }
					})),
				{ key: 'none', label: 'No milestone', icon: null, patch: { milestoneId: null }, prefill: { milestone: null } }
			];
		case 'none':
			return [{ key: 'all', label: 'All issues', icon: null, patch: null, prefill: {} }];
	}
}

function keyOf(grouping: Grouping, i: Issue) {
	switch (grouping) {
		case 'status':
			return String(i.statusId);
		case 'priority':
			return String(i.priority);
		case 'type':
			return i.type;
		case 'app':
			return i.appId === null ? 'inbox' : String(i.appId);
		case 'milestone':
			return i.milestoneId === null ? 'none' : String(i.milestoneId);
		case 'none':
			return 'all';
	}
}

/**
 * Buckets the (already sorted) issues into groups in the grouping's natural order: statuses by
 * position, priorities urgent → low, apps as in the sidebar. Order within a group is kept.
 * `includeEmpty` keeps groups without issues (board columns you can drop into).
 */
export function groupIssues(
	issues: Issue[],
	grouping: Grouping,
	boot: Pick<Bootstrap, 'statuses' | 'apps' | 'milestones'>,
	includeEmpty = false
): Group[] {
	const groups: Group[] = defsFor(grouping, boot).map((d) => ({ ...d, issues: [] }));
	const byKey = new Map(groups.map((g) => [g.key, g]));
	for (const issue of issues) {
		const key = keyOf(grouping, issue);
		let g = byKey.get(key);
		if (!g) {
			// an archived app, or a status/milestone bootstrap doesn't know yet
			g = {
				key,
				label: grouping === 'app' ? issue.appName : grouping === 'milestone' ? (issue.milestoneName ?? key) : key,
				icon: grouping === 'app' ? <AppDot color={issue.appColor} className="mx-1" /> : null,
				issues: [],
				patch: null,
				prefill: {}
			};
			byKey.set(key, g);
			groups.push(g);
		}
		g.issues.push(issue);
	}
	return includeEmpty ? groups : groups.filter((g) => g.issues.length);
}
