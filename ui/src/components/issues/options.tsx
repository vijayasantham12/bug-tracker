import type { ReactNode } from 'react';
import { InboxIcon } from '@primer/octicons-react';
import { parseDay } from '@/components/date-picker';
import { AppDot, PriorityIcon, StatusIcon, TypeIcon } from '@/components/issue-icons';
import { milestoneLabel } from '@/lib/milestones';
import {
	PRIORITIES,
	SIZES,
	TYPES,
	TYPE_LABEL,
	type App,
	type IssuePatch,
	type Milestone,
	type Size,
	type Status
} from '@/lib/types';

/** One choice in a picker / filter menu; `text` is what search matches and chips show. */
export interface Option {
	key: string;
	text: string;
	icon?: ReactNode;
	className?: string;
	/** rendered under a heading with this name */
	group?: string;
}

export const statusOptions = (statuses: Status[]): Option[] =>
	[...statuses]
		.sort((a, b) => a.position - b.position)
		.map((s) => ({ key: String(s.id), text: s.name, icon: <StatusIcon status={s} /> }));

export const priorityOptions = (): Option[] =>
	PRIORITIES.map((p) => ({ key: String(p.value), text: p.label, icon: <PriorityIcon priority={p.value} /> }));

export const typeOptions = (): Option[] =>
	TYPES.map((t) => ({ key: t, text: TYPE_LABEL[t], icon: <TypeIcon type={t} /> }));

/** Milestones of every app, labelled "app / name" since names repeat across apps. */
export const milestoneOptions = (milestones: Milestone[], apps: App[], none = 'No milestone'): Option[] => [
	{ key: 'none', text: none, className: 'text-muted-foreground' },
	...milestones.map((m) => ({ key: String(m.id), text: milestoneLabel(m, apps), group: m.done ? 'Done' : undefined }))
];

export const sizeOptions = (none = 'No size'): Option[] => [
	{ key: 'none', text: none, className: 'text-muted-foreground' },
	...SIZES.map((s) => ({ key: s, text: s.toUpperCase() }))
];

export const inboxIcon = <InboxIcon className="text-muted-foreground" />;

export const appOptions = (apps: App[], inbox = true): Option[] => [
	...(inbox ? [{ key: 'inbox', text: 'Inbox (no app)', icon: inboxIcon }] : []),
	...apps.map((a) => ({ key: String(a.id), text: a.name, icon: <AppDot color={a.color} /> }))
];

export type PatchField = 'status' | 'priority' | 'type' | 'milestone' | 'size' | 'app';

export function toPatch(field: PatchField, key: string): IssuePatch {
	switch (field) {
		case 'status':
			return { statusId: Number(key) };
		case 'priority':
			return { priority: Number(key) };
		case 'type':
			return { type: key as IssuePatch['type'] };
		case 'milestone':
			return { milestoneId: key === 'none' ? null : Number(key) };
		case 'size':
			return { size: key === 'none' ? null : (key as Size) };
		case 'app':
			return { appId: key === 'inbox' ? null : Number(key) };
	}
}

/** Groups consecutive options by `group`, for headings in menus. */
export function groupsOf(options: Option[]) {
	const groups: { name?: string; options: Option[] }[] = [];
	for (const o of options) {
		const last = groups.at(-1);
		if (last && last.name === o.group) last.options.push(o);
		else groups.push({ name: o.group, options: [o] });
	}
	return groups;
}

export type Field = PatchField | 'labels' | 'due';

export const FIELD_LABEL: Record<Field, string> = {
	status: 'Status',
	priority: 'Priority',
	type: 'Type',
	app: 'App',
	milestone: 'Milestone',
	size: 'Size',
	labels: 'Labels',
	due: 'Due date'
};

export interface PickerRequest {
	field: Field;
	ids: number[];
	/** where to anchor; null = centered (several issues from the keyboard) */
	anchor: DOMRect | null;
}

export const shortDate = (day: string) =>
	parseDay(day)!.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
