import { useState, type ReactNode } from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarIcon, MilestoneIcon, TagIcon } from '@primer/octicons-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { DatePanel } from '@/components/date-picker';
import { AppDot, PriorityIcon, StatusIcon, TypeIcon } from '@/components/issue-icons';
import { getJSON } from '@/lib/api';
import type { QuickAddValues } from '@/lib/quickadd';
import { PRIORITIES, TYPE_LABEL, type App, type IssueType, type Milestone, type Status } from '@/lib/types';
import { cn } from '@/lib/utils';
import { OptionCommand } from './option-command';
import { inboxIcon, priorityOptions, shortDate, statusOptions, typeOptions } from './options';

/** What the pills show: the override, else the first line's syntax token, else the default. */
export interface PillValues {
	statusId: number | null;
	type: IssueType;
	priority: number | null;
	/** null = Inbox */
	app: string | null;
	extraApps: number;
	labels: string[];
	milestone: string | null;
	dueDate: string | null;
}

function Pill({
	label,
	set,
	icon,
	children,
	content,
	wide
}: {
	label: string;
	/** has a value (override or syntax) vs showing the placeholder/default */
	set: boolean;
	icon?: ReactNode;
	children: ReactNode;
	content: (close: () => void) => ReactNode;
	wide?: boolean;
}) {
	const [open, setOpen] = useState(false);
	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger
				render={
					<Button
						variant="outline"
						size="xs"
						aria-label={label}
						className={cn(
							'h-6 max-w-44 rounded-full border-border/60 font-normal shadow-none',
							!set && 'text-muted-foreground'
						)}
					/>
				}
			>
				{icon}
				<span className="truncate">{children}</span>
			</PopoverTrigger>
			<PopoverContent align="start" className={cn('gap-0 p-0', wide ? 'w-auto' : 'w-56')}>
				{content(() => setOpen(false))}
			</PopoverContent>
		</Popover>
	);
}

/** Property pills under the quick-add box. Choosing a value overrides the matching syntax token. */
export function QuickAddPills({
	values,
	overrides,
	onChange,
	statuses,
	apps,
	milestones
}: {
	values: PillValues;
	overrides: QuickAddValues;
	onChange: (patch: QuickAddValues) => void;
	statuses: Status[];
	apps: App[];
	milestones: Milestone[];
}) {
	const { data } = useQuery({
		queryKey: ['labels'],
		queryFn: () => getJSON<{ labels: string[] }>('/api/labels'),
		staleTime: 30_000
	});
	const allLabels = [...new Set([...(data?.labels ?? []), ...values.labels])].sort();
	const status = statuses.find((s) => s.id === values.statusId);
	const defaultStatus = statuses.find((s) => s.isDefault) ?? statuses[0];
	const app = apps.find((a) => a.name.toLowerCase() === values.app?.toLowerCase());

	return (
		<div className="flex flex-wrap items-center gap-1">
			{statuses.length > 0 && (
				<Pill
					label="Status"
					set={overrides.statusId !== undefined}
					icon={<StatusIcon status={status ?? defaultStatus} className="size-3" />}
					content={(close) => (
						<OptionCommand
							placeholder="Status…"
							options={statusOptions(statuses)}
							selected={[String((status ?? defaultStatus)?.id)]}
							onSelect={(k) => {
								onChange({ statusId: Number(k) === defaultStatus?.id ? undefined : Number(k) });
								close();
							}}
						/>
					)}
				>
					{(status ?? defaultStatus)?.name}
				</Pill>
			)}
			<Pill
				label="Type"
				set
				icon={<TypeIcon type={values.type} className="size-3" />}
				content={(close) => (
					<OptionCommand
						placeholder="Type…"
						options={typeOptions()}
						selected={[values.type]}
						onSelect={(k) => {
							onChange({ type: k as IssueType });
							close();
						}}
					/>
				)}
			>
				{TYPE_LABEL[values.type]}
			</Pill>
			<Pill
				label="Priority"
				set={values.priority !== null}
				icon={<PriorityIcon priority={values.priority ?? 2} className="size-3" />}
				content={(close) => (
					<OptionCommand
						placeholder="Priority…"
						options={priorityOptions()}
						selected={values.priority === null ? [] : [String(values.priority)]}
						onSelect={(k) => {
							onChange({ priority: Number(k) });
							close();
						}}
					/>
				)}
			>
				{values.priority === null ? 'Priority' : PRIORITIES[values.priority].label}
			</Pill>
			<Pill
				label="App"
				set
				icon={app ? <AppDot color={app.color} /> : values.app ? undefined : inboxIcon}
				content={(close) => (
					<OptionCommand
						placeholder="App…"
						options={[
							{ key: 'inbox', text: 'Inbox (no app)', icon: inboxIcon },
							...apps.filter((a) => !a.archived).map((a) => ({ key: a.name, text: a.name, icon: <AppDot color={a.color} /> }))
						]}
						selected={[values.app ?? 'inbox']}
						onSelect={(k) => {
							onChange({ app: k === 'inbox' ? null : k });
							close();
						}}
					/>
				)}
			>
				{values.app ?? 'Inbox'}
				{values.extraApps > 0 && ` +${values.extraApps}`}
			</Pill>
			<Pill
				label="Labels"
				set={values.labels.length > 0}
				icon={<TagIcon className="size-3" />}
				content={() => {
					const toggleL = (l: string) =>
						onChange({ labels: values.labels.includes(l) ? values.labels.filter((x) => x !== l) : [...values.labels, l] });
					return (
						<OptionCommand
							placeholder="Labels…"
							options={allLabels.map((l) => ({ key: l, text: l }))}
							selected={values.labels}
							onSelect={toggleL}
							onCreate={(l) => toggleL(l.toLowerCase().replace(/\s+/g, '-'))}
							createLabel="New label"
						/>
					);
				}}
			>
				{values.labels.length ? values.labels.join(', ') : 'Labels'}
			</Pill>
			<Pill
				label="Milestone"
				set={!!values.milestone}
				icon={<MilestoneIcon className="size-3" />}
				content={(close) => (
					<OptionCommand
						placeholder="Milestone…"
						options={[
							{ key: '__none', text: app ? 'No milestone' : 'Pick an app first', className: 'text-muted-foreground' },
							// milestones belong to an app: only the chosen app's
							...milestones.filter((m) => !m.done && m.appId === app?.id).map((m) => ({ key: m.name, text: m.name }))
						]}
						selected={[values.milestone ?? '__none']}
						onSelect={(k) => {
							onChange({ milestone: k === '__none' ? null : k });
							close();
						}}
						onCreate={(m) => {
							onChange({ milestone: m.replace(/\s+/g, '-') });
							close();
						}}
						createLabel="New milestone"
					/>
				)}
			>
				{values.milestone ?? 'Milestone'}
			</Pill>
			<Pill
				label="Due date"
				set={!!values.dueDate}
				wide
				icon={<CalendarIcon className="size-3" />}
				content={(close) => {
					const setDue = (d: string | null) => {
						onChange({ dueDate: d });
						close();
					};
					return <DatePanel value={values.dueDate ?? null} onPick={setDue} clearText="No due date" />;
				}}
			>
				{values.dueDate ? shortDate(values.dueDate) : 'Due'}
			</Pill>
		</div>
	);
}
