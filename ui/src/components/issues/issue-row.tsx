import { memo, type MouseEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import {
	BellIcon,
	BlockedIcon,
	CommentIcon,
	IssueTracksIcon,
	MilestoneIcon,
	PaperclipIcon,
	SyncIcon,
	TasklistIcon,
	type Icon as Octicon
} from '@primer/octicons-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { AppDot, PriorityIcon, StatusIcon, TypeIcon } from '@/components/issue-icons';
import { IssueRef } from '@/components/issue-ref';
import { TodayToggle } from '@/components/today-toggle';
import { bugAge, shortAge } from '@/lib/aging';
import { ago, fullDate, SEVERITY_CLASS } from '@/lib/format';
import { PRIORITIES, TYPE_LABEL, type Issue, type Milestone, type Status } from '@/lib/types';
import { cn } from '@/lib/utils';
import { COL, type Density, type Property } from './columns';
import { shortDate, type Field } from './options';
import { IssueContextMenu } from './issue-context-menu';
import { cancelPrefetch, isPlainClick, prefetchIssue, type IssueActions } from './row-actions';
import type { SetFilters } from './use-list-filters';

/** Everything rows need that doesn't change per row (keep it stable so memoized rows skip renders). */
export interface RowContext {
	statusById: Map<number, Status>;
	statuses: Status[];
	milestones: Milestone[];
	todayIds: number[];
	today: string;
	show: (p: Property) => boolean;
	density: Density;
	actions: IssueActions;
	setFilters: SetFilters;
	/** checkbox / Shift+click / Cmd+click on a row */
	select: (id: number, mode: 'toggle' | 'range') => void;
	openPicker: (field: Field, id: number, el: Element) => void;
	setHover: (id: number | null) => void;
}

const Icon = ({ icon: Glyph, className }: { icon: Octicon; className?: string }) => (
	<Glyph className={cn('size-3.5 shrink-0', className)} aria-hidden="true" />
);

function Tip({ tip, children, className }: { tip: ReactNode; children: ReactNode; className?: string }) {
	return (
		<Tooltip>
			<TooltipTrigger render={<span className={cn('inline-flex shrink-0 items-center gap-0.5', className)} />}>
				{children}
			</TooltipTrigger>
			<TooltipContent>{tip}</TooltipContent>
		</Tooltip>
	);
}

/**
 * Fixed column widths shared by rows and the table header, so values line up down the page.
 * Icon columns (priority/status/type/today) are the 24px icon buttons.
 */

/** 'YYYY-MM-DD' + n days */
function addDays(day: string, n: number) {
	const [y, m, d] = day.split('-').map(Number);
	const t = new Date(y, m - 1, d + n);
	return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, '0')}-${String(t.getDate()).padStart(2, '0')}`;
}

/** Empty cell: invisible until the row is hovered, then a faint dash you can click to set it. */
function EmptyCell() {
	return <span className="text-muted-foreground/0 transition-colors group-hover/row:text-muted-foreground/50">—</span>;
}

/** A quiet clickable property (opens the field picker). */
function Cell({
	label,
	onPick,
	className,
	children,
	icon = false
}: {
	label: string;
	onPick: (el: Element) => void;
	className?: string;
	children: ReactNode;
	icon?: boolean;
}) {
	return (
		<Button
			variant="ghost"
			size={icon ? 'icon-xs' : 'xs'}
			aria-label={label}
			title={label}
			className={cn('shrink-0 font-normal', !icon && 'max-w-40 px-1.5 text-muted-foreground', className)}
			onClick={(e) => {
				e.stopPropagation();
				onPick(e.currentTarget);
			}}
		>
			{children}
		</Button>
	);
}

/** Single-line Linear-style issue row. */
export const IssueRow = memo(function IssueRow({
	issue,
	selected,
	cursor,
	showCheckbox,
	fresh,
	ctx
}: {
	issue: Issue;
	selected: boolean;
	cursor: boolean;
	/** something is selected: every checkbox shows */
	showCheckbox: boolean;
	fresh: boolean;
	ctx: RowContext;
}) {
	const { show } = ctx;
	const status = ctx.statusById.get(issue.statusId);
	const closed = !!status?.isClosed;
	const inToday = ctx.todayIds.includes(issue.id);
	const overdue = !!issue.dueDate && issue.dueDate < ctx.today && !closed;
	const dueSoon = !!issue.dueDate && !overdue && !closed && issue.dueDate <= addDays(ctx.today, 3);
	const age = show('age') ? bugAge(issue, closed) : null;
	const milestone = ctx.milestones.find((m) => m.id === issue.milestoneId);
	const pick = (field: Field) => (el: Element) => ctx.openPicker(field, issue.id, el);
	const comfortable = ctx.density === 'comfortable';

	function onRowClick(e: MouseEvent) {
		if ((e.target as HTMLElement).closest('a, button, [role="checkbox"], input')) return;
		if (e.altKey) ctx.actions.open(issue.id);
		else if (e.shiftKey) ctx.select(issue.id, 'range');
		else if (e.metaKey || e.ctrlKey) ctx.select(issue.id, 'toggle');
		else ctx.actions.peek(issue.id);
	}

	return (
		<IssueContextMenu
			issue={issue}
			statuses={ctx.statuses}
			status={status}
			inToday={inToday}
			actions={ctx.actions}
			render={
				<div
					data-issue={issue.id}
					aria-selected={selected}
					onClick={onRowClick}
					onPointerEnter={() => {
						prefetchIssue(issue.id);
						ctx.setHover(issue.id);
					}}
					onPointerLeave={() => {
						cancelPrefetch();
						ctx.setHover(null);
					}}
				/>
			}
			className={cn(
				'group/row relative flex cursor-default items-center gap-1.5 border-b border-border/60 pr-3 pl-1 text-[13px] transition-colors duration-150 select-none hover:bg-muted/50',
				comfortable ? 'h-11' : 'h-9',
				selected && 'bg-primary/5 hover:bg-primary/10',
				cursor && 'bg-muted/70 before:absolute before:inset-y-0 before:left-0 before:w-0.5 before:bg-primary',
				fresh && 'bg-amber-50 dark:bg-amber-950/40'
			)}
		>
			<span className="flex w-6 shrink-0 justify-center">
				<Checkbox
					checked={selected}
					aria-label={`Select #${issue.id}`}
					className={cn(
						'opacity-0 transition-opacity duration-150 group-hover/row:opacity-100 focus-visible:opacity-100',
						(selected || showCheckbox) && 'opacity-100'
					)}
					onClick={(e) => {
						e.preventDefault();
						e.stopPropagation();
						ctx.select(issue.id, e.shiftKey ? 'range' : 'toggle');
					}}
				/>
			</span>
			{show('priority') && (
				<Cell icon label={`Priority: ${PRIORITIES[issue.priority]?.label} (p)`} onPick={pick('priority')}>
					<PriorityIcon priority={issue.priority} className="size-3.5" />
				</Cell>
			)}
			{show('id') && <span className={cn(COL.id, 'text-xs text-muted-foreground tabular-nums')}>#{issue.id}</span>}
			{show('status') && (
				<Cell icon label={`Status: ${status?.name ?? '?'} (s)`} onPick={pick('status')}>
					<StatusIcon status={status} className="size-3.5" />
				</Cell>
			)}
			{show('type') && (
				<Cell icon label={`Type: ${TYPE_LABEL[issue.type]} (t)`} onPick={pick('type')}>
					<TypeIcon type={issue.type} className="size-3.5 opacity-80" />
				</Cell>
			)}
			<span className="flex min-w-0 flex-1 items-center gap-2">
				{issue.parentId && (
					<IssueRef id={issue.parentId} className="inline-flex shrink-0 items-center gap-0.5 text-xs font-normal text-muted-foreground">
						<Icon icon={IssueTracksIcon} />
						<span className="sr-only">Subtask of </span>#{issue.parentId}
					</IssueRef>
				)}
				<Link
					to={`/issues/${issue.id}`}
					draggable={false}
					onClick={(e) => {
						if (e.altKey && e.button === 0) {
							e.preventDefault();
							ctx.actions.open(issue.id);
							return;
						}
						if (!isPlainClick(e)) return;
						e.preventDefault();
						ctx.actions.peek(issue.id);
					}}
					className={cn('truncate font-medium outline-none focus-visible:underline', closed && 'text-muted-foreground line-through decoration-muted-foreground/40')}
				>
					{issue.title}
				</Link>
				{issue.isBlocked && !closed && (
					<Tip tip="Blocked by an open issue" className="text-red-500">
						<Icon icon={BlockedIcon} />
					</Tip>
				)}
				{issue.type === 'bug' && issue.severity && (issue.severity === 'critical' || issue.severity === 'major') && (
					<span className={cn('shrink-0 text-xs', SEVERITY_CLASS[issue.severity])}>{issue.severity}</span>
				)}
				{issue.subtaskCount > 0 && (
					<Button
						variant="ghost"
						size="xs"
						title="Subtasks done — click to list them"
						className={cn(
							'h-5 shrink-0 gap-0.5 px-1 font-normal tabular-nums',
							issue.subtaskDone === issue.subtaskCount ? 'text-green-600 dark:text-green-400' : 'text-muted-foreground'
						)}
						onClick={() => ctx.setFilters({ parent: issue.id, status: 'all' })}
					>
						<Icon icon={TasklistIcon} />
						{issue.subtaskDone}/{issue.subtaskCount}
					</Button>
				)}
				{issue.repeat && (
					<Tip tip={`Repeats ${issue.repeat}`} className="text-muted-foreground">
						<Icon icon={SyncIcon} />
					</Tip>
				)}
				{issue.remindAt && (
					<Tip tip={`Reminder ${new Date(issue.remindAt).toLocaleString()}`} className="text-muted-foreground">
						<Icon icon={BellIcon} />
					</Tip>
				)}
				{comfortable && issue.commentCount > 0 && (
					<Tip tip="Comments" className="text-xs text-muted-foreground">
						<Icon icon={CommentIcon} /> {issue.commentCount}
					</Tip>
				)}
				{comfortable && issue.attachmentCount > 0 && (
					<Tip tip="Attachments" className="text-xs text-muted-foreground">
						<Icon icon={PaperclipIcon} /> {issue.attachmentCount}
					</Tip>
				)}
				{show('labels') && issue.labels.length > 0 && (
					<span className="flex min-w-0 shrink items-center gap-1 overflow-hidden">
						{issue.labels.slice(0, 3).map((l) => (
							<Badge
								key={l}
								variant="outline"
								render={<button type="button" />}
								className="h-5 max-w-28 min-w-6 shrink cursor-pointer border-border/80 px-1.5 text-[11px] font-normal text-muted-foreground hover:text-foreground"
								onClick={() => ctx.setFilters({ label: l })}
							>
								<span className="truncate">{l}</span>
							</Badge>
						))}
						{issue.labels.length > 3 && <span className="text-xs text-muted-foreground">+{issue.labels.length - 3}</span>}
					</span>
				)}
			</span>
			<span className={cn('flex w-6 shrink-0 justify-center', !inToday && 'opacity-0 group-hover/row:opacity-100 focus-within:opacity-100')}>
				{(!closed || inToday) && <TodayToggle issueId={issue.id} selected={inToday} compact />}
			</span>
			{show('milestone') && (
				<Cell label="Milestone (m)" onPick={pick('milestone')} className={COL.milestone}>
					{issue.milestoneId !== null ? (
						<>
							<Icon icon={MilestoneIcon} />
							<span className="truncate">{milestone?.name ?? issue.milestoneName}</span>
						</>
					) : (
						<EmptyCell />
					)}
				</Cell>
			)}
			{show('size') && (
				<Cell label="Size" onPick={pick('size')} className={cn(COL.size, 'uppercase')}>
					{issue.size ?? <EmptyCell />}
				</Cell>
			)}
			{show('due') && (
				<Cell
					label={issue.dueDate ? `Due ${issue.dueDate}${overdue ? ' (overdue)' : ''} (d)` : 'Due date (d)'}
					onPick={pick('due')}
					className={cn(
						COL.due,
						'tabular-nums',
						dueSoon && 'text-amber-600 dark:text-amber-400',
						overdue && 'text-red-600 dark:text-red-400'
					)}
				>
					{issue.dueDate ? (
						<>
							{(overdue || dueSoon) && <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden />}
							{shortDate(issue.dueDate)}
						</>
					) : (
						<EmptyCell />
					)}
				</Cell>
			)}
			{show('app') && (
				<Cell label={`App: ${issue.appId === null ? 'Inbox' : issue.appName} (a)`} onPick={pick('app')} className={COL.app}>
					{issue.appId === null ? (
						<span className="text-muted-foreground/70">Inbox</span>
					) : (
						<>
							<AppDot color={issue.appColor} />
							<span className="truncate">{issue.appName}</span>
						</>
					)}
				</Cell>
			)}
			{show('age') &&
				(age ? (
					<Tooltip>
						<TooltipTrigger
							render={
								<span
									className={cn(
										COL.age,
										'flex items-center gap-1 text-xs text-muted-foreground tabular-nums',
										age.aging && 'text-red-600 dark:text-red-400'
									)}
								/>
							}
						>
							{age.aging && <span className="size-1.5 shrink-0 rounded-full bg-current" aria-hidden />}
							{shortAge(age.days)}
						</TooltipTrigger>
						<TooltipContent>
							Open {age.days === 1 ? '1 day' : `${age.days} days`}
							{age.limit === null
								? ' · low priority bugs never age'
								: age.aging
									? ` · past the ${age.limit}-day limit for ${PRIORITIES[issue.priority].label.toLowerCase()} bugs`
									: ` · ${PRIORITIES[issue.priority].label.toLowerCase()} bugs age after ${age.limit === 1 ? '1 day' : `${age.limit} days`}`}
						</TooltipContent>
					</Tooltip>
				) : (
					<span className={COL.age} aria-hidden />
				))}
			{show('updated') && (
				<Tooltip>
					<TooltipTrigger render={<span className={cn(COL.updated, 'text-right text-xs text-muted-foreground tabular-nums')} />}>
						{ago(issue.updatedAt)}
					</TooltipTrigger>
					<TooltipContent>
						Updated {fullDate(issue.updatedAt)} · created {fullDate(issue.createdAt)}
					</TooltipContent>
				</Tooltip>
			)}
		</IssueContextMenu>
	);
});
