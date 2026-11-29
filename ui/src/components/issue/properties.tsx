import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import {
	AlertIcon,
	ArrowBothIcon,
	BellIcon,
	CalendarIcon,
	GitBranchIcon,
	GitMergeIcon,
	IssueTracksIcon,
	MilestoneIcon,
	PackageIcon,
	ServerIcon,
	SlidersIcon,
	SyncIcon,
	TagIcon
} from '@primer/octicons-react';
import { Add01Icon, Cancel01Icon } from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
	CommandSeparator
} from '@/components/ui/command';
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle, DrawerTrigger } from '@/components/ui/drawer';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent } from '@/components/ui/popover';
import { Separator } from '@/components/ui/separator';
import { DatePicker, formatDay, parseDay } from '@/components/date-picker';
import { AppDot, PriorityIcon, StatusIcon, TypeIcon } from '@/components/issue-icons';
import { bugAge } from '@/lib/aging';
import { getJSON } from '@/lib/api';
import { ENV_CLASS, PRIORITY_CLASS, SEVERITY_CLASS, TYPE_CLASS } from '@/lib/format';
import { cn } from '@/lib/utils';
import {
	ENVIRONMENTS,
	PRIORITIES,
	REPEATS,
	SEVERITIES,
	SIZES,
	TYPES,
	TYPE_LABEL,
	type App,
	type Environment,
	type Issue,
	type IssuePatch,
	type IssueType,
	type Milestone,
	type Repeat,
	type Severity,
	type Size,
	type Status
} from '@/lib/types';
import { NONE, pillClass } from './constants';
import { NewMilestoneDialog } from './new-milestone-dialog';
import {
	ComboProperty,
	PillTrigger,
	PropIcon,
	PropRow,
	TextProperty,
	type PopupState,
	type PropLayout
} from './property-pill';
import { searchIssues } from './search';
import { When } from './when';

/** Property popovers that can be opened from the keyboard or by clicking. */
export type FieldKey =
	| 'status'
	| 'priority'
	| 'type'
	| 'app'
	| 'labels'
	| 'milestone'
	| 'piece'
	| 'size'
	| 'due'
	| 'repeat'
	| 'remind'
	| 'parent'
	| 'severity'
	| 'environment'
	| 'version'
	| 'fixedIn';

interface Prop {
	label: string;
	node: ReactNode;
}

const orNull = <T extends string>(v: string) => (v === NONE ? null : (v as T));
const NONE_OPTION = (text: string) => ({ value: NONE, text, icon: <span className="size-3.5" /> });

/** Generic control glyph (add / remove) in a picker's action row; property icons use PropIcon. */
const ActionIcon = ({ icon }: { icon: IconSvgElement }) => (
	<HugeiconsIcon icon={icon} strokeWidth={2} className="size-3.5 shrink-0" aria-hidden />
);

export interface PropertiesProps {
	issue: Issue;
	hasSubtasks: boolean;
	statuses: Status[];
	apps: App[];
	milestones: Milestone[];
	/** the one write path for issue fields */
	save: (patch: IssuePatch) => Promise<unknown>;
	openField: FieldKey | null;
	setOpenField: (f: FieldKey | null) => void;
}

/** Every editable property of the issue, as rows (sidebar/drawer) or a wrap of chips. */
export function PropertyList({
	layout,
	issue,
	hasSubtasks,
	statuses,
	apps,
	milestones,
	save,
	openField,
	setOpenField
}: PropertiesProps & { layout: PropLayout }) {
	const [newMilestone, setNewMilestone] = useState(false);
	const quiet = (p: Promise<unknown>) => void p.catch(() => {});
	const popup = (key: FieldKey): PopupState => ({
		open: openField === key,
		onOpenChange: (open) => setOpenField(open ? key : openField === key ? null : openField)
	});
	const bug = issue.type === 'bug';
	const status = statuses.find((s) => s.id === issue.statusId);
	// milestones belong to an app; Inbox issues get one once they have an app
	const appMilestones = milestones.filter(
		(m) => m.appId === issue.appId && (!m.done || m.id === issue.milestoneId)
	);
	const pieces = milestones.find((m) => m.id === issue.milestoneId)?.scopes ?? [];
	const appName = apps.find((a) => a.id === issue.appId)?.name ?? '';

	// rows put the label beside each control; chips only use the control
	const items: (Prop | 'divider')[] = [
		{
			label: 'Status',
			node:
			<ComboProperty
				layout={layout}
				label="Status"
				shortcut="s"
				icon={<StatusIcon status={status} className="size-3.5" />}
				value={String(issue.statusId)}
				options={statuses.map((s) => ({
					value: String(s.id),
					text: s.name,
					icon: <StatusIcon status={s} className="size-3.5" />
				}))}
				onChange={(v) => quiet(save({ statusId: Number(v) }))}
				popup={popup('status')}
			/>
		},
		{
			label: 'Priority',
			node:
			<ComboProperty
				layout={layout}
				label="Priority"
				shortcut="p"
				icon={<PriorityIcon priority={issue.priority} className="size-3.5" />}
				value={String(issue.priority)}
				options={PRIORITIES.map((p) => ({
					value: String(p.value),
					text: p.label,
					icon: <PriorityIcon priority={p.value} className="size-3.5" />,
					className: PRIORITY_CLASS[p.value]
				}))}
				onChange={(v) => quiet(save({ priority: Number(v) }))}
				popup={popup('priority')}
			/>
		},
		{
			label: 'Type',
			node:
			<ComboProperty
				layout={layout}
				label="Type"
				shortcut="t"
				icon={<TypeIcon type={issue.type} className="size-3.5" />}
				value={issue.type}
				options={TYPES.map((t) => ({
					value: t,
					text: TYPE_LABEL[t],
					icon: <TypeIcon type={t} className="size-3.5" />,
					className: TYPE_CLASS[t]
				}))}
				onChange={(v) => quiet(save({ type: v as IssueType }))}
				popup={popup('type')}
			/>
		},
		{
			label: 'App',
			node:
			<ComboProperty
				layout={layout}
				label="App"
				icon={<PropIcon icon={PackageIcon} />}
				value={issue.appId === null ? NONE : String(issue.appId)}
				options={[
					{ value: NONE, text: 'Inbox', icon: <PropIcon icon={PackageIcon} className="text-muted-foreground" /> },
					...apps
						.filter((a) => !a.archived || a.id === issue.appId)
						.map((a) => ({ value: String(a.id), text: a.name, icon: <AppDot color={a.color} /> }))
				]}
				onChange={(v) => quiet(save({ appId: v === NONE ? null : Number(v) }))}
				popup={popup('app')}
			/>
		},
		{ label: 'Labels', node: <LabelsProperty layout={layout} labels={issue.labels} save={save} popup={popup('labels')} /> },
		'divider',
		{
			label: 'Milestone',
			node:
			<ComboProperty
				layout={layout}
				label="Milestone"
				shortcut="m"
				icon={<PropIcon icon={MilestoneIcon} />}
				hint={issue.appId === null ? 'Milestone — pick an app first: milestones belong to an app' : undefined}
				value={issue.milestoneId === null ? null : String(issue.milestoneId)}
				options={[
					NONE_OPTION(issue.appId === null ? 'Pick an app first' : 'No milestone'),
					...appMilestones.map((m) => ({ value: String(m.id), text: m.name, icon: <PropIcon icon={MilestoneIcon} /> }))
				]}
				onChange={(v) => quiet(save({ milestoneId: v === NONE ? null : Number(v) }))}
				extra={issue.appId === null ? undefined : (close) => (
					<CommandItem
						value="__new__"
						keywords={['new', 'create', 'milestone']}
						onSelect={() => {
							close();
							setNewMilestone(true);
						}}
						className="text-[13px]"
					>
						<ActionIcon icon={Add01Icon} /> New milestone…
					</CommandItem>
				)}
				popup={popup('milestone')}
			/>
		},
		...(pieces.length || issue.scopeId !== null
			? ([
					{
						label: 'Piece',
						node:
						<ComboProperty
							layout={layout}
							label="Piece"
							hint="Piece of work — the part of the milestone (Hill Chart dot) this issue moves forward"
							icon={
								<span
									className="size-2.5 shrink-0 rounded-full"
									style={{ background: pieces.find((p) => p.id === issue.scopeId)?.color ?? 'var(--muted-foreground)' }}
								/>
							}
							value={issue.scopeId === null ? null : String(issue.scopeId)}
							options={[
								NONE_OPTION('No piece'),
								...pieces.map((p) => ({
									value: String(p.id),
									text: p.name,
									icon: <span className="size-2.5 shrink-0 rounded-full" style={{ background: p.color }} />
								}))
							]}
							onChange={(v) => quiet(save({ scopeId: v === NONE ? null : Number(v) }))}
							popup={popup('piece')}
						/>
					}
				] as Prop[])
			: []),
		{
			label: 'Size',
			node:
			<ComboProperty
				layout={layout}
				label="Size"
				icon={<PropIcon icon={ArrowBothIcon} />}
				value={issue.size}
				options={[NONE_OPTION('No size'), ...SIZES.map((s) => ({ value: s, text: s.toUpperCase() }))]}
				onChange={(v) => quiet(save({ size: orNull<Size>(v) }))}
				popup={popup('size')}
			/>
		},
		{ label: 'Due', node: <DueProperty layout={layout} value={issue.dueDate} closed={!!status?.isClosed} save={save} popup={popup('due')} /> },
		{
			label: 'Repeat',
			node:
			<ComboProperty
				layout={layout}
				label="Repeat"
				hint="Repeat — closing it creates the next one, due one interval later"
				icon={<PropIcon icon={SyncIcon} />}
				value={issue.repeat}
				options={[NONE_OPTION('Doesn’t repeat'), ...REPEATS.map((r) => ({ value: r.value, text: r.label }))]}
				onChange={(v) => quiet(save({ repeat: orNull<Repeat>(v) }))}
				popup={popup('repeat')}
			/>
		},
		{ label: 'Remind', node: <RemindProperty layout={layout} remindAt={issue.remindAt} save={save} popup={popup('remind')} /> },
		{
			label: 'Parent',
			node:
			<ParentProperty
				layout={layout}
				issue={issue}
				hasSubtasks={hasSubtasks}
				save={save}
				popup={popup('parent')}
			/>
		},
		'divider',
		...(bug || issue.severity
			? ([
					{
						label: 'Severity',
						node:
						<ComboProperty
							layout={layout}
							label="Severity"
							icon={<PropIcon icon={AlertIcon} />}
							value={issue.severity}
							options={[
								NONE_OPTION('No severity'),
								...SEVERITIES.map((s) => ({ value: s.value, text: s.label, className: SEVERITY_CLASS[s.value] }))
							]}
							onChange={(v) => quiet(save({ severity: orNull<Severity>(v) }))}
							popup={popup('severity')}
						/>
					}
				] as Prop[])
			: []),
		...(bug || issue.environment
			? ([
					{
						label: 'Environment',
						node:
						<ComboProperty
							layout={layout}
							label="Environment"
							icon={<PropIcon icon={ServerIcon} />}
							value={issue.environment}
							options={[
								NONE_OPTION('No environment'),
								...ENVIRONMENTS.map((e) => ({ value: e.value, text: e.label, className: ENV_CLASS[e.value] }))
							]}
							onChange={(v) => quiet(save({ environment: orNull<Environment>(v) }))}
							popup={popup('environment')}
						/>
					}
				] as Prop[])
			: []),
		...(bug || issue.version
			? ([
					{
						label: 'Found in',
						node:
						<TextProperty
							layout={layout}
							label="Found in version"
							icon={<PropIcon icon={GitBranchIcon} />}
							value={issue.version ?? ''}
							commit={(v) => quiet(save({ version: v || null }))}
							placeholder="e.g. 1.4.2"
							popup={popup('version')}
						/>
					}
				] as Prop[])
			: []),
		{
			label: 'Fixed in',
			node:
			<TextProperty
				layout={layout}
				label="Fixed in version"
				icon={<PropIcon icon={GitMergeIcon} />}
				value={issue.fixedIn ?? ''}
				commit={(v) => quiet(save({ fixedIn: v || null }))}
				placeholder="e.g. 1.4.3"
				popup={popup('fixedIn')}
			/>
		}
	];

	const dialog = <NewMilestoneDialog
			open={newMilestone}
			onOpenChange={setNewMilestone}
			appId={issue.appId}
			appName={appName}
			save={save}
		/>;

	// chips go straight into the caller's flex wrap
	if (layout === 'chips')
		return (
			<>
				{items.map((item, i) => (item === 'divider' ? null : <div key={i}>{item.node}</div>))}
				{dialog}
			</>
		);

	return (
		<div className="space-y-0.5">
			{items.map((item, i) =>
				item === 'divider' ? (
					<Separator key={i} className="my-3! opacity-60" />
				) : (
					<PropRow key={i} label={item.label}>
						{item.node}
					</PropRow>
				)
			)}
			{dialog}
		</div>
	);
}

/** Created / updated / closed, quiet; a red line when an open bug is past its priority's age limit. */
export function IssueDates({ issue, closed }: { issue: Issue; closed: boolean }) {
	const age = bugAge(issue, closed);
	return (
		<dl className="space-y-1 text-xs text-muted-foreground">
			<div>
				Created <When date={issue.createdAt} />
				{issue.createdByName ? ` by ${issue.createdByName}` : ''}
			</div>
			{age?.aging && (
				<div className="flex items-baseline gap-1.5 text-red-600 dark:text-red-400">
					<span className="size-1.5 shrink-0 translate-y-[-1px] self-center rounded-full bg-current" aria-hidden />
					<span>
						Aging: open {age.days === 1 ? '1 day' : `${age.days} days`}, past the {age.limit}-day limit for{' '}
						{PRIORITIES[issue.priority].label.toLowerCase()} bugs
					</span>
				</div>
			)}
			<div>
				Updated <When date={issue.updatedAt} />
			</div>
			{issue.closedAt && (
				<div>
					Closed <When date={issue.closedAt} />
				</div>
			)}
		</dl>
	);
}

/** Phones: the full property list (rows) in a bottom drawer, opened from the chip wrap. */
export function PropertiesDrawer(props: Omit<PropertiesProps, 'openField' | 'setOpenField'>) {
	const [open, setOpen] = useState(false);
	const [field, setField] = useState<FieldKey | null>(null);
	return (
		<Drawer open={open} onOpenChange={setOpen}>
			<DrawerTrigger
				render={<Button variant="ghost" size="sm" className={cn(pillClass('chips', false), 'text-muted-foreground')} />}
			>
				<PropIcon icon={SlidersIcon} />
				All properties
			</DrawerTrigger>
			<DrawerContent>
				<DrawerHeader>
					<DrawerTitle>Properties of #{props.issue.id}</DrawerTitle>
				</DrawerHeader>
				<div className="overflow-y-auto p-4 pt-2">
					<PropertyList layout="rows" {...props} openField={field} setOpenField={setField} />
					<Separator className="my-3 opacity-60" />
					<IssueDates
						issue={props.issue}
						closed={!!props.statuses.find((s) => s.id === props.issue.statusId)?.isClosed}
					/>
				</div>
			</DrawerContent>
		</Drawer>
	);
}

const sameList = (a: string[], b: string[]) => a.join(' ') === b.join(' ');
/** "+ui" or "ui," → "ui"; labels are single words */
const cleanLabel = (s: string) => s.trim().replace(/^\+/, '').replace(/,$/, '');

/** Labels: multi-select Command with "Create …"; each toggle saves right away. */
function LabelsProperty({
	layout,
	labels,
	save,
	popup
}: {
	layout: PropLayout;
	labels: string[];
	save: (patch: IssuePatch) => Promise<unknown>;
	popup: PopupState;
}) {
	const { data } = useQuery({ queryKey: ['labels'], queryFn: () => getJSON<{ labels: string[] }>('/api/labels') });
	const [search, setSearch] = useState('');
	const candidate = cleanLabel(search);
	const known = [...new Set([...labels, ...(data?.labels ?? [])])];
	const canCreate = !!candidate && !/\s/.test(candidate) && !known.includes(candidate);

	function toggle(label: string) {
		const next = labels.includes(label) ? labels.filter((l) => l !== label) : [...labels, label];
		setSearch('');
		if (!sameList(next, labels)) save({ labels: next }).catch(() => {});
	}

	return (
		<Popover
			open={popup.open}
			onOpenChange={(open) => {
				if (!open) setSearch('');
				popup.onOpenChange(open);
			}}
		>
			<PillTrigger
				layout={layout}
				label="Labels"
				shortcut="l"
				icon={<PropIcon icon={TagIcon} />}
				empty={!labels.length}
				className="h-auto min-h-7 py-1 whitespace-normal"
			>
				{labels.length > 0 && (
					<span className="flex flex-wrap gap-1">
						{labels.map((l) => (
							<span key={l} className="rounded-full bg-muted px-1.5 text-xs leading-5 text-foreground/80">
								{l}
							</span>
						))}
					</span>
				)}
			</PillTrigger>
			<PopoverContent align="start" className="w-60 p-0">
				<Command loop>
					<CommandInput
						placeholder="Add or create label…"
						aria-label="Labels"
						value={search}
						onValueChange={setSearch}
						onKeyDown={(e) => {
							// space or comma ends a new label, like the old space-separated field
							if ((e.key === ' ' || e.key === ',') && canCreate) {
								e.preventDefault();
								toggle(candidate);
							}
						}}
					/>
					<CommandList>
						<CommandEmpty className="py-4 text-xs text-muted-foreground">Type to create a label</CommandEmpty>
						<CommandGroup>
							{known.map((l) => (
								<CommandItem
									key={l}
									value={l}
									data-checked={labels.includes(l)}
									onSelect={() => toggle(l)}
									className="text-[13px]"
								>
									<span className="size-2 rounded-full bg-muted-foreground/40" aria-hidden />
									{l}
								</CommandItem>
							))}
						</CommandGroup>
						{canCreate && (
							<>
								<CommandSeparator />
								<CommandGroup>
									<CommandItem value={`create ${candidate}`} onSelect={() => toggle(candidate)} className="text-[13px]">
										<ActionIcon icon={Add01Icon} /> Create “{candidate}”
									</CommandItem>
								</CommandGroup>
							</>
						)}
					</CommandList>
				</Command>
			</PopoverContent>
		</Popover>
	);
}

/** Due date: the shared DatePicker behind a pill; overdue shows red. */
function DueProperty({
	layout,
	value,
	closed,
	save,
	popup
}: {
	layout: PropLayout;
	value: string | null;
	closed: boolean;
	save: (patch: IssuePatch) => Promise<unknown>;
	popup: PopupState;
}) {
	const selected = parseDay(value);
	const [today] = useState(() => formatDay(new Date()));
	const overdue = !!value && !closed && value < today;
	return (
		<DatePicker
			{...popup}
			value={value}
			onChange={(next) => next !== value && save({ dueDate: next }).catch(() => {})}
			label="Due date (d)"
			variant={layout === 'chips' && selected ? 'outline' : 'ghost'}
			size="sm"
			className={cn(pillClass(layout, !selected), overdue && 'text-red-600 dark:text-red-400')}
			trigger={
				<>
					<PropIcon icon={CalendarIcon} />
					{selected ? (
						<span className="truncate">{format(selected, layout === 'chips' ? 'd MMM' : 'EEE d MMM yyyy')}</span>
					) : (
						<span className="truncate">{layout === 'rows' ? 'Set due date' : 'Due date'}</span>
					)}
				</>
			}
		/>
	);
}

// "remind me": presets are local times; the server sends a push notification then
const at = (days: number, hour: number) => {
	const now = new Date();
	return new Date(now.getFullYear(), now.getMonth(), now.getDate() + days, hour);
};
const REMINDER_PRESETS: { label: string; at: () => Date }[] = [
	{ label: 'In 1 hour', at: () => new Date(Date.now() + 3600_000) },
	{ label: 'This evening (18:00)', at: () => at(0, 18) },
	{ label: 'Tomorrow 09:00', at: () => at(1, 9) },
	{ label: 'Next Monday 09:00', at: () => at((8 - new Date().getDay()) % 7 || 7, 9) }
];
const reminderText = (d: Date | string) =>
	new Date(d).toLocaleString(undefined, { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

/** "Remind me": presets, a custom day + time, or remove the pending one. */
function RemindProperty({
	layout,
	remindAt,
	save,
	popup
}: {
	layout: PropLayout;
	remindAt: string | null;
	save: (patch: IssuePatch) => Promise<unknown>;
	popup: PopupState;
}) {
	const [day, setDay] = useState<string | null>(null);
	const [time, setTime] = useState('09:00');
	const [today] = useState(() => formatDay(new Date()));

	async function setReminder(when: Date | null) {
		popup.onOpenChange(false);
		if (when && when.getTime() <= Date.now()) {
			toast.error('Pick a time in the future');
			return;
		}
		try {
			await save({ remindAt: when ? when.toISOString() : null });
			toast.success(when ? `Reminder set for ${reminderText(when)}` : 'Reminder removed');
		} catch {
			// api() toasted
		}
	}
	function setCustom() {
		const d = parseDay(day);
		if (!d) return;
		const [h, m] = time.split(':').map(Number);
		void setReminder(new Date(d.getFullYear(), d.getMonth(), d.getDate(), h || 0, m || 0));
	}

	return (
		<Popover {...popup}>
			<PillTrigger
				layout={layout}
				label="Remind me"
				hint={remindAt ? 'You’ll get a notification then' : 'Remind me'}
				icon={<PropIcon icon={BellIcon} />}
				empty={!remindAt}
			>
				{remindAt ? reminderText(remindAt) : null}
			</PillTrigger>
			<PopoverContent className="w-64 gap-1 p-1" align="start">
				{REMINDER_PRESETS.map((p) => (
					<Button key={p.label} variant="ghost" size="sm" className="justify-start font-normal" onClick={() => setReminder(p.at())}>
						{p.label}
					</Button>
				))}
				<Separator className="my-1" />
				<p className="px-2 text-xs text-muted-foreground">Or pick a day and time</p>
				<div className="flex gap-1.5 p-1">
					<DatePicker
						value={day}
						onChange={setDay}
						min={today}
						size="sm"
						label="Reminder day"
						placeholder="Day"
						className="min-w-0 flex-1"
					/>
					<Input
						type="time"
						value={time}
						onChange={(e) => setTime(e.currentTarget.value)}
						aria-label="Reminder time"
						className="h-7 w-24"
					/>
				</div>
				<Button size="sm" className="mx-1" disabled={!day} onClick={setCustom}>
					Set reminder
				</Button>
				{remindAt && (
					<Button
						variant="ghost"
						size="sm"
						className="mx-1 mb-1 justify-start font-normal text-muted-foreground hover:text-destructive"
						onClick={() => setReminder(null)}
					>
						<ActionIcon icon={Cancel01Icon} /> Remove reminder
					</Button>
				)}
			</PopoverContent>
		</Popover>
	);
}

/** Parent issue: searchable issue picker (via /api/search) plus "Remove parent". */
function ParentProperty({
	layout,
	issue,
	hasSubtasks,
	save,
	popup
}: {
	layout: PropLayout;
	issue: Issue;
	hasSubtasks: boolean;
	save: (patch: IssuePatch) => Promise<unknown>;
	popup: PopupState;
}) {
	const [search, setSearch] = useState('');
	const { data, isFetching } = useQuery({
		queryKey: ['search', search.trim()],
		queryFn: () => searchIssues(search.trim()),
		enabled: popup.open,
		staleTime: 10_000
	});
	const results = (data ?? []).filter((i) => i.id !== issue.id);
	const pick = (parentId: number | null) => {
		popup.onOpenChange(false);
		setSearch('');
		if (parentId !== issue.parentId) save({ parentId }).catch(() => {});
	};
	return (
		<Popover {...popup}>
			<PillTrigger
				layout={layout}
				label="Parent issue"
				hint={hasSubtasks ? 'Has sub-issues, so it can’t be a sub-issue itself' : 'Parent issue'}
				disabled={hasSubtasks}
				icon={<PropIcon icon={IssueTracksIcon} />}
				empty={!issue.parentId}
			>
				{issue.parentId ? `#${issue.parentId}` : null}
			</PillTrigger>
			<PopoverContent align="start" className="w-72 p-0">
				<Command shouldFilter={false} loop>
					<CommandInput placeholder="Search issues or #id…" aria-label="Parent issue" value={search} onValueChange={setSearch} />
					<CommandList>
						<CommandEmpty className="py-4 text-xs text-muted-foreground">
							{isFetching ? 'Searching…' : 'No issues found'}
						</CommandEmpty>
						{issue.parentId && (
							<CommandGroup>
								<CommandItem value="__remove__" onSelect={() => pick(null)} className="text-[13px] text-muted-foreground">
									<ActionIcon icon={Cancel01Icon} /> Remove parent (#{issue.parentId})
								</CommandItem>
							</CommandGroup>
						)}
						<CommandGroup heading={search.trim() ? 'Issues' : 'Recently updated'}>
							{results.map((i) => (
								<CommandItem
									key={i.id}
									value={String(i.id)}
									data-checked={i.id === issue.parentId}
									onSelect={() => pick(i.id)}
									className="text-[13px]"
								>
									<span className="shrink-0 text-xs text-muted-foreground tabular-nums">#{i.id}</span>
									<span className="truncate">{i.title}</span>
								</CommandItem>
							))}
						</CommandGroup>
					</CommandList>
				</Command>
			</PopoverContent>
		</Popover>
	);
}
