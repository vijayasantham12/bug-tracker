import {
	AlertIcon,
	ArrowBothIcon,
	BlockedIcon,
	CalendarIcon,
	ChecklistIcon,
	CircleIcon,
	GraphBarVerticalIcon,
	HistoryIcon,
	MilestoneIcon,
	PackageIcon,
	ServerIcon,
	TagIcon,
	type Icon
} from '@primer/octicons-react';
import { AppDot } from '@/components/issue-icons';
import { DATE_FIELDS, type Filters } from '@/lib/filters';
import { milestoneLabel } from '@/lib/milestones';
import { ENVIRONMENTS, SEVERITIES, SIZES, type App, type Milestone, type Status } from '@/lib/types';
import { inboxIcon, priorityOptions, statusOptions, typeOptions, type Option } from './options';
import { toggle } from './use-list-filters';

export interface FilterContext {
	statuses: Status[];
	apps: App[];
	milestones: Milestone[];
	labels: string[];
	/** repeating issues hidden until near their due date */
	upcoming: number;
}

export type FilterKey =
	| 'status'
	| 'priority'
	| 'type'
	| 'app'
	| 'label'
	| 'milestone'
	| 'severity'
	| 'env'
	| 'size'
	| 'due'
	| 'state'
	| 'date';

export interface FilterProp {
	key: FilterKey;
	label: string;
	icon: Icon;
	/** several values at once (checkmarks stay open) vs pick one */
	multi: boolean;
	options: (ctx: FilterContext) => Option[];
	selected: (f: Filters) => string[];
	/** the filter patch for clicking option `key` */
	toggle: (f: Filters, key: string) => Partial<Filters>;
	active: (f: Filters) => boolean;
	clear: Partial<Filters>;
	/** verb for the chip: "Status is Open", "Priority is any of" */
	verb?: string;
}

const SPECIAL_STATUS = ['open', 'closed', 'all'];
const lower = (s: string) => s.toLowerCase();

/** multi-select over a string-array filter field */
function arrayProp<K extends 'priorities' | 'types' | 'severities' | 'envs' | 'sizes'>(
	field: K,
	toKey: (v: Filters[K][number]) => string,
	fromKey: (k: string) => Filters[K][number]
) {
	return {
		multi: true,
		selected: (f: Filters) => (f[field] as Filters[K][number][]).map(toKey),
		toggle: (f: Filters, key: string) => ({
			[field]: toggle(f[field] as Filters[K][number][], fromKey(key)).sort()
		}),
		active: (f: Filters) => f[field].length > 0,
		clear: { [field]: [] } as Partial<Filters>
	};
}

export const FILTER_PROPS: FilterProp[] = [
	{
		key: 'status',
		label: 'Status',
		icon: CircleIcon,
		multi: true,
		options: (ctx) => [
			{ key: 'open', text: 'Any open status' },
			{ key: 'closed', text: 'Any closed status' },
			...statusOptions(ctx.statuses).map((o) => ({ ...o, group: 'Status' }))
		],
		selected: (f) => (f.status === 'all' ? [] : f.status.split(',')),
		toggle: (f, key) => {
			if (SPECIAL_STATUS.includes(key)) return { status: f.status === key ? 'all' : key };
			const ids = SPECIAL_STATUS.includes(f.status) ? [] : f.status.split(',');
			const next = toggle(ids, key);
			return { status: next.length ? next.join(',') : 'open' };
		},
		active: (f) => f.status !== 'open',
		clear: { status: 'open' }
	},
	{
		key: 'priority',
		label: 'Priority',
		icon: GraphBarVerticalIcon,
		options: () => priorityOptions(),
		...arrayProp('priorities', String, Number)
	},
	{
		key: 'type',
		label: 'Type',
		icon: ChecklistIcon,
		options: () => typeOptions(),
		...arrayProp(
			'types',
			(t) => t,
			(k) => k as Filters['types'][number]
		)
	},
	{
		key: 'app',
		label: 'App',
		icon: PackageIcon,
		multi: true,
		options: (ctx) => [
			{ key: 'inbox', text: 'Inbox (no app)', icon: inboxIcon },
			...ctx.apps.map((a) => ({
				key: a.name,
				text: a.name,
				icon: <AppDot color={a.color} className="mx-1" />,
				group: a.archived ? 'Archived' : undefined
			}))
		],
		selected: (f) => (f.inbox ? ['inbox'] : f.apps),
		toggle: (f, key) => {
			if (key === 'inbox') return { inbox: !f.inbox };
			const on = f.apps.some((a) => lower(a) === lower(key));
			return { apps: on ? f.apps.filter((a) => lower(a) !== lower(key)) : [...f.apps, key] };
		},
		active: (f) => f.inbox || f.apps.length > 0,
		clear: { apps: [], inbox: false }
	},
	{
		key: 'label',
		label: 'Label',
		icon: TagIcon,
		multi: false,
		options: (ctx) => ctx.labels.map((l) => ({ key: l, text: l })),
		selected: (f) => (f.label ? [f.label] : []),
		toggle: (f, key) => ({ label: f.label === key ? '' : key }),
		active: (f) => !!f.label,
		clear: { label: '' }
	},
	{
		key: 'milestone',
		label: 'Milestone',
		icon: MilestoneIcon,
		multi: false,
		options: (ctx) => [
			{ key: 'none', text: 'No milestone', className: 'text-muted-foreground' },
			...ctx.milestones.map((m) => ({ key: String(m.id), text: milestoneLabel(m, ctx.apps), group: m.done ? 'Done' : undefined }))
		],
		selected: (f) => (f.milestone ? [f.milestone] : []),
		toggle: (f, key) => ({ milestone: f.milestone === key ? '' : key }),
		active: (f) => !!f.milestone,
		clear: { milestone: '' }
	},
	{
		key: 'severity',
		label: 'Severity',
		icon: AlertIcon,
		options: () => SEVERITIES.map((s) => ({ key: s.value, text: s.label })),
		...arrayProp(
			'severities',
			(s) => s,
			(k) => k as Filters['severities'][number]
		)
	},
	{
		key: 'env',
		label: 'Environment',
		icon: ServerIcon,
		options: () => ENVIRONMENTS.map((e) => ({ key: e.value, text: e.label })),
		...arrayProp(
			'envs',
			(e) => e,
			(k) => k as Filters['envs'][number]
		)
	},
	{
		key: 'size',
		label: 'Size',
		icon: ArrowBothIcon,
		options: () => SIZES.map((s) => ({ key: s, text: s.toUpperCase() })),
		...arrayProp(
			'sizes',
			(s) => s,
			(k) => k as Filters['sizes'][number]
		)
	},
	{
		key: 'due',
		label: 'Due',
		icon: CalendarIcon,
		multi: false,
		options: () => [
			{ key: 'overdue', text: 'Overdue', className: 'text-red-600 dark:text-red-400' },
			{ key: 'week', text: 'Due this week' }
		],
		selected: (f) => (f.overdue ? ['overdue'] : f.dueWeek ? ['week'] : []),
		toggle: (f, key) =>
			key === 'overdue' ? { overdue: !f.overdue, dueWeek: false } : { dueWeek: !f.dueWeek, overdue: false },
		active: (f) => f.overdue || f.dueWeek,
		clear: { overdue: false, dueWeek: false }
	},
	{
		key: 'state',
		label: 'Blocked / aging / repeating',
		icon: BlockedIcon,
		multi: true,
		verb: 'is',
		options: (ctx) => [
			{ key: 'blocked', text: 'Blocked' },
			{ key: 'aging', text: 'Aging bugs', className: 'text-red-600 dark:text-red-400' },
			{ key: 'upcoming', text: `Upcoming repeats${ctx.upcoming ? ` (${ctx.upcoming})` : ''}` }
		],
		selected: (f) => [
			...(f.blocked ? ['blocked'] : []),
			...(f.aging ? ['aging'] : []),
			...(f.upcoming ? ['upcoming'] : [])
		],
		toggle: (f, key) =>
			key === 'blocked' ? { blocked: !f.blocked } : key === 'aging' ? { aging: !f.aging } : { upcoming: !f.upcoming },
		active: (f) => f.blocked || f.aging || f.upcoming,
		clear: { blocked: false, aging: false, upcoming: false }
	},
	{
		key: 'date',
		label: 'Date range',
		icon: HistoryIcon,
		multi: false,
		options: () => [],
		selected: () => [],
		toggle: () => ({}),
		active: (f) => !!(f.dateFrom || f.dateTo),
		clear: { dateFrom: '', dateTo: '' }
	}
];

export const filterProp = (key: FilterKey) => FILTER_PROPS.find((p) => p.key === key)!;

/** Chip text for the property's current value: "Open", "High, Urgent", "3 statuses". */
export function chipValue(prop: FilterProp, f: Filters, ctx: FilterContext): string {
	if (prop.key === 'date') {
		const field = DATE_FIELDS.find((d) => d.value === f.dateField)?.label ?? 'Created';
		const range = f.dateFrom && f.dateTo ? `${f.dateFrom} – ${f.dateTo}` : f.dateFrom ? `≥ ${f.dateFrom}` : `≤ ${f.dateTo}`;
		return `${field} ${range}`;
	}
	if (prop.key === 'status' && f.status === 'all') return 'Any (incl. closed)';
	const sel = prop.selected(f);
	const options = prop.options(ctx);
	const names = sel.map((k) => options.find((o) => lower(o.key) === lower(k))?.text ?? k);
	return names.length > 2 ? `${names.length} values` : names.join(', ');
}

export const chipVerb = (prop: FilterProp, f: Filters) =>
	prop.verb ?? (prop.key === 'date' ? '' : prop.selected(f).length > 1 ? 'is any of' : 'is');
