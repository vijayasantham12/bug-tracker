import { useEffect, useRef, useState, type DragEvent } from 'react';
import { Link } from 'react-router';
import { HugeiconsIcon } from '@hugeicons/react';
import { BlockedIcon, CalendarIcon, EyeClosedIcon, MilestoneIcon, PlusIcon } from '@primer/octicons-react';
import { MoreHorizontalIcon, PlusSignIcon } from '@hugeicons/core-free-icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { AppDot, PriorityIcon, StatusIcon, TypeIcon } from '@/components/issue-icons';
import { bugAge, shortAge } from '@/lib/aging';
import type { Issue } from '@/lib/types';
import { cn } from '@/lib/utils';
import type { Group } from './grouping';
import { IssueContextMenu } from './issue-context-menu';
import type { RowContext } from './issue-row';
import { shortDate } from './options';
import { cancelPrefetch, isPlainClick, prefetchIssue } from './row-actions';

const MIME = 'application/x-issue-ids';
const COLUMN_W = 'w-[85vw] sm:w-[19rem]';
/** Thin, quiet scrollbars (Firefox + Chromium); no custom component needed. */
const THIN_SCROLL = '[scrollbar-width:thin] [scrollbar-color:var(--border)_transparent]';

/** A small outlined property chip on a card, like Linear's. */
const chip = 'h-5 gap-1 rounded-[5px] border-border/70 px-1.5 text-[11px] font-normal text-muted-foreground';

function useHiddenColumns(groupBy: string) {
	const storageKey = `board.hidden.${groupBy}`;
	const read = () => {
		try {
			return new Set<string>(JSON.parse(localStorage.getItem(storageKey) ?? '[]'));
		} catch {
			return new Set<string>();
		}
	};
	const [hidden, setHidden] = useState(read);
	const [key, setKey] = useState(storageKey);
	if (key !== storageKey) {
		setKey(storageKey);
		setHidden(read());
	}
	const toggle = (k: string) => {
		const next = new Set(hidden);
		if (next.has(k)) next.delete(k);
		else next.add(k);
		setHidden(next);
		try {
			localStorage.setItem(storageKey, JSON.stringify([...next]));
		} catch {
			// storage unavailable: keep it for this session
		}
	};
	return { hidden, toggle };
}

/** Height from the board's top edge to the bottom of the window, so columns scroll on their own. */
function useFillHeight() {
	const ref = useRef<HTMLDivElement>(null);
	const [height, setHeight] = useState<number>();
	useEffect(() => {
		const measure = () => {
			const top = ref.current?.getBoundingClientRect().top ?? 0;
			setHeight(Math.max(320, window.innerHeight - top - 12));
		};
		measure();
		window.addEventListener('resize', measure);
		const ro = new ResizeObserver(measure);
		if (ref.current?.parentElement) ro.observe(ref.current.parentElement);
		return () => {
			window.removeEventListener('resize', measure);
			ro.disconnect();
		};
	}, []);
	return { ref, height };
}

function BoardCard({
	issue,
	selected,
	cursor,
	dragging,
	showStatus,
	ctx,
	onDragStart,
	onDragEnd
}: {
	issue: Issue;
	selected: boolean;
	cursor: boolean;
	dragging: boolean;
	/** status icon next to the title, when the board isn't grouped by status */
	showStatus: boolean;
	ctx: RowContext;
	onDragStart: (e: DragEvent, issue: Issue) => void;
	onDragEnd: () => void;
}) {
	const status = ctx.statusById.get(issue.statusId);
	const closed = !!status?.isClosed;
	const overdue = !!issue.dueDate && issue.dueDate < ctx.today && !closed;
	const { show } = ctx;
	const age = show('age') ? bugAge(issue, closed) : null;
	const pick = (field: Parameters<RowContext['openPicker']>[0]) => (e: React.MouseEvent) => {
		e.stopPropagation();
		ctx.openPicker(field, issue.id, e.currentTarget);
	};
	return (
		<IssueContextMenu
			issue={issue}
			statuses={ctx.statuses}
			status={status}
			inToday={ctx.todayIds.includes(issue.id)}
			actions={ctx.actions}
			render={
				<div
					data-issue={issue.id}
					draggable
					onDragStart={(e: DragEvent) => onDragStart(e, issue)}
					onDragEnd={onDragEnd}
					onClick={(e) => {
						if ((e.target as HTMLElement).closest('a, button')) return;
						if (e.altKey) ctx.actions.open(issue.id);
						else if (e.shiftKey) ctx.select(issue.id, 'range');
						else if (e.metaKey || e.ctrlKey) ctx.select(issue.id, 'toggle');
						else ctx.actions.peek(issue.id);
					}}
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
				'group/card flex cursor-default flex-col gap-2 rounded-lg border border-border/60 bg-card px-3 py-2.5 text-[13px] shadow-[0_1px_2px_0_var(--shadow-color,rgb(0_0_0/0.04))] transition-[background-color,border-color,box-shadow,opacity] duration-150 select-none',
				'hover:border-border hover:bg-accent/40 dark:border-white/[0.07] dark:bg-white/[0.045] dark:hover:border-white/[0.12] dark:hover:bg-white/[0.07]',
				selected && 'border-primary/50 bg-primary/5 hover:bg-primary/10 dark:bg-primary/10',
				cursor && 'ring-1 ring-ring/60',
				dragging && 'opacity-40'
			)}
		>
			<div className="flex h-4 items-center gap-1.5 text-xs text-muted-foreground">
				{show('id') && <span className="tabular-nums">#{issue.id}</span>}
				{show('type') && <TypeIcon type={issue.type} className="size-3.5 opacity-80" />}
				{issue.isBlocked && !closed && (
					<Tooltip>
						<TooltipTrigger render={<span className="inline-flex" />}>
							<BlockedIcon className="size-3.5 text-red-500" aria-label="Blocked" />
						</TooltipTrigger>
						<TooltipContent>Blocked</TooltipContent>
					</Tooltip>
				)}
				{show('updated') && (
					<span className="ml-auto opacity-0 transition-opacity group-hover/card:opacity-100">
						{shortDate(issue.updatedAt.slice(0, 10))}
					</span>
				)}
			</div>

			<div className="flex items-start gap-2">
				{showStatus && show('status') && (
					<Button
						variant="ghost"
						size="icon-xs"
						className="-my-0.5 -ml-1 size-5 shrink-0"
						aria-label={`Status: ${status?.name ?? 'unknown'} (s)`}
						onClick={pick('status')}
					>
						<StatusIcon status={status} className="size-3.5" />
					</Button>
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
					className={cn(
						'line-clamp-3 leading-snug font-medium text-foreground/95 outline-none focus-visible:underline',
						closed && 'text-muted-foreground line-through'
					)}
				>
					{issue.title}
				</Link>
			</div>

			<div className="flex flex-wrap items-center gap-1">
				{show('priority') && (
					<Button
						variant="outline"
						size="xs"
						className={cn(chip, 'w-5 justify-center px-0')}
						aria-label={`Priority (p)`}
						onClick={pick('priority')}
					>
						<PriorityIcon priority={issue.priority} className="size-3.5" />
					</Button>
				)}
				{show('labels') &&
					issue.labels.slice(0, 3).map((l) => (
						<Badge key={l} variant="outline" className={chip}>
							<span className="size-1.5 rounded-full bg-muted-foreground/60" aria-hidden />
							{l}
						</Badge>
					))}
				{show('labels') && issue.labels.length > 3 && (
					<Badge variant="outline" className={chip}>
						+{issue.labels.length - 3}
					</Badge>
				)}
				{show('milestone') && issue.milestoneName && (
					<Badge variant="outline" className={cn(chip, 'max-w-32')}>
						<MilestoneIcon className="size-3" aria-hidden />
						<span className="truncate">{issue.milestoneName}</span>
					</Badge>
				)}
				{show('due') && issue.dueDate && (
					<Badge
						variant="outline"
						className={cn(chip, 'tabular-nums', overdue && 'border-red-500/40 text-red-600 dark:text-red-400')}
					>
						<CalendarIcon className="size-3" aria-hidden />
						{shortDate(issue.dueDate)}
					</Badge>
				)}
				{age?.aging && (
					<Badge
						variant="outline"
						className={cn(chip, 'tabular-nums border-red-500/40 text-red-600 dark:text-red-400')}
						title={`Open ${age.days} days, past the ${age.limit}-day limit for its priority`}
					>
						{shortAge(age.days)} old
					</Badge>
				)}
				{show('size') && issue.size && (
					<Badge variant="outline" className={cn(chip, 'uppercase')}>
						{issue.size}
					</Badge>
				)}
				{show('app') && issue.appId !== null && (
					<Badge variant="outline" className={cn(chip, 'max-w-32')}>
						<AppDot color={issue.appColor} className="size-1.5" />
						<span className="truncate">{issue.appName}</span>
					</Badge>
				)}
			</div>
		</IssueContextMenu>
	);
}

/**
 * Linear-style board: full-height columns that scroll on their own, a quiet horizontal scroll,
 * drag cards between columns to change the grouped field, hide columns into a side panel.
 */
export function IssueBoard({
	groups,
	groupBy,
	selected,
	cursorId,
	ctx,
	onAdd,
	onMove
}: {
	groups: Group[];
	/** what the columns are (status, priority, …); status icons on cards are hidden when grouped by status */
	groupBy: string;
	selected: Set<number>;
	cursorId: number | null;
	ctx: RowContext;
	onAdd: (group: Group) => void;
	onMove: (ids: number[], group: Group) => void;
}) {
	const [over, setOver] = useState<string | null>(null);
	const [dragging, setDragging] = useState<number[]>([]);
	const { hidden, toggle } = useHiddenColumns(groupBy);
	const { ref, height } = useFillHeight();
	const visible = groups.filter((g) => !hidden.has(g.key));
	const hiddenGroups = groups.filter((g) => hidden.has(g.key));

	const startDrag = (e: DragEvent, issue: Issue) => {
		const ids = selected.has(issue.id) ? [...selected] : [issue.id];
		e.dataTransfer.setData(MIME, JSON.stringify(ids));
		e.dataTransfer.setData('text/uri-list', `${location.origin}/issues/${issue.id}`);
		e.dataTransfer.effectAllowed = 'move';
		// let the browser snapshot the card before it fades
		requestAnimationFrame(() => setDragging(ids));
	};
	const endDrag = () => {
		setDragging([]);
		setOver(null);
	};
	const dropProps = (g: Group) => ({
		onDragOver: (e: DragEvent) => {
			if (!g.patch || !e.dataTransfer.types.includes(MIME)) return;
			e.preventDefault();
			e.dataTransfer.dropEffect = 'move';
			if (over !== g.key) setOver(g.key);
		},
		onDragLeave: (e: DragEvent) => {
			if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver((o) => (o === g.key ? null : o));
		},
		onDrop: (e: DragEvent) => {
			e.preventDefault();
			setOver(null);
			setDragging([]);
			try {
				const ids = JSON.parse(e.dataTransfer.getData(MIME)) as number[];
				const moving = ids.filter((id) => !g.issues.some((i) => i.id === id));
				if (moving.length) onMove(moving, g);
			} catch {
				// not one of our cards
			}
		}
	});
	const movingIn = (g: Group) => over === g.key && dragging.some((id) => !g.issues.some((i) => i.id === id));

	return (
		<div
			ref={ref}
			data-board
			style={{ height }}
			className={cn(
				'-mx-4 flex snap-x snap-mandatory gap-2 overflow-x-auto overflow-y-hidden px-4 pb-2 md:-mx-6 md:snap-none md:px-6',
				THIN_SCROLL
			)}
		>
			{visible.map((g) => (
				<section
					key={g.key}
					aria-label={`${g.label}, ${g.issues.length} issues`}
					{...dropProps(g)}
					className={cn(
						'group/col flex h-full shrink-0 snap-start flex-col rounded-xl bg-muted/35 transition-colors duration-150 dark:bg-white/[0.02]',
						COLUMN_W,
						movingIn(g) && 'bg-primary/[0.06] ring-1 ring-primary/30 ring-inset dark:bg-primary/10'
					)}
				>
					<header className="flex h-10 shrink-0 items-center gap-2 pr-1.5 pl-3 text-[13px]">
						{g.icon && <span className="flex shrink-0 [&_svg]:size-3.5">{g.icon}</span>}
						<span className="truncate font-medium">{g.label}</span>
						<span className="text-xs text-muted-foreground tabular-nums">{g.issues.length}</span>
						<div className="ml-auto flex items-center opacity-60 transition-opacity group-hover/col:opacity-100 focus-within:opacity-100">
							<DropdownMenu>
								<DropdownMenuTrigger
									render={
										<Button
											variant="ghost"
											size="icon-xs"
											className="text-muted-foreground"
											aria-label={`${g.label} column options`}
										/>
									}
								>
									<HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
								</DropdownMenuTrigger>
								<DropdownMenuContent align="end" className="w-44">
									<DropdownMenuItem onClick={() => onAdd(g)}>
										<PlusIcon />
										New issue here
									</DropdownMenuItem>
									<DropdownMenuItem onClick={() => toggle(g.key)}>
										<EyeClosedIcon />
										Hide column
									</DropdownMenuItem>
								</DropdownMenuContent>
							</DropdownMenu>
							<Tooltip>
								<TooltipTrigger
									render={
										<Button
											variant="ghost"
											size="icon-xs"
											className="text-muted-foreground"
											aria-label={`New issue in ${g.label}`}
											onClick={() => onAdd(g)}
										/>
									}
								>
									<HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} />
								</TooltipTrigger>
								<TooltipContent>New issue in {g.label}</TooltipContent>
							</Tooltip>
						</div>
					</header>
					<div className={cn('flex min-h-0 flex-1 flex-col gap-1.5 overflow-y-auto px-1.5 pb-1.5', THIN_SCROLL)}>
						{g.issues.map((issue) => (
							<BoardCard
								key={issue.id}
								issue={issue}
								selected={selected.has(issue.id)}
								cursor={cursorId === issue.id}
								dragging={dragging.includes(issue.id)}
								showStatus={groupBy !== 'status'}
								ctx={ctx}
								onDragStart={startDrag}
								onDragEnd={endDrag}
							/>
						))}
						{movingIn(g) && (
							<div className="h-16 shrink-0 rounded-lg border border-dashed border-primary/40 bg-primary/5" aria-hidden />
						)}
						{!g.issues.length && !movingIn(g) && (
							<Button
								variant="ghost"
								size="sm"
								className="justify-start text-muted-foreground opacity-0 transition-opacity group-hover/col:opacity-100 focus-visible:opacity-100"
								onClick={() => onAdd(g)}
							>
								<HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} data-icon="inline-start" />
								New issue
							</Button>
						)}
					</div>
				</section>
			))}

			{hiddenGroups.length > 0 && (
				<aside aria-label="Hidden columns" className="flex h-full w-56 shrink-0 snap-start flex-col gap-0.5 pt-1">
					<p className="flex h-8 items-center px-2 text-xs font-medium text-muted-foreground">Hidden columns</p>
					{hiddenGroups.map((g) => (
						<Tooltip key={g.key}>
							<TooltipTrigger
								render={
									<Button
										variant="ghost"
										size="sm"
										{...dropProps(g)}
										onClick={() => toggle(g.key)}
										className={cn(
											'justify-start gap-2 font-normal text-muted-foreground [&_svg]:size-3.5',
											movingIn(g) && 'bg-primary/10 text-foreground ring-1 ring-primary/30'
										)}
									/>
								}
							>
								{g.icon}
								<span className="truncate">{g.label}</span>
								<span className="ml-auto text-xs tabular-nums">{g.issues.length}</span>
							</TooltipTrigger>
							<TooltipContent side="left">Show column · or drop issues here</TooltipContent>
						</Tooltip>
					))}
				</aside>
			)}
			{/* keeps the last column clear of the edge while scrolling */}
			<div className="w-2 shrink-0" aria-hidden />
		</div>
	);
}
