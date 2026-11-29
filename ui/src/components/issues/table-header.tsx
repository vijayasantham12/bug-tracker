import type { ReactNode } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowDown01Icon, ArrowUp01Icon } from '@hugeicons/core-free-icons';
import { PriorityIcon, StatusIcon, TypeIcon } from '@/components/issue-icons';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { Sort } from '@/lib/filters';
import { cn } from '@/lib/utils';
import type { Property } from './columns';
import { COL } from './columns';

export interface TableSorting {
	sort: Sort;
	dir: 'asc' | 'desc';
	onSort: (sort: Sort) => void;
}

/** A column header: click to sort, click again to flip; the active one shows its direction. */
function SortHead({
	sort,
	label,
	icon,
	sorting,
	className,
	align = 'start'
}: {
	sort?: Sort;
	label: string;
	/** icon-only header (priority/status/type columns), drawn with the same glyphs as the rows */
	icon?: ReactNode;
	sorting: TableSorting;
	className?: string;
	align?: 'start' | 'end';
}) {
	const active = !!sort && sorting.sort === sort;
	const arrow = active && (
		<HugeiconsIcon icon={sorting.dir === 'asc' ? ArrowUp01Icon : ArrowDown01Icon} strokeWidth={2} className="size-3" aria-hidden />
	);
	const content: ReactNode = icon ? (
		<span className="flex opacity-70 grayscale" aria-hidden>
			{icon}
		</span>
	) : (
		<>
			{align === 'end' && arrow}
			<span className="truncate">{label}</span>
			{align === 'start' && arrow}
		</>
	);
	if (!sort) return <span className={cn('flex items-center px-1.5 text-xs text-muted-foreground', className)}>{label}</span>;
	const button = (
		<Button
			variant="ghost"
			size={icon ? 'icon-xs' : 'xs'}
			aria-label={`Sort by ${label}${active ? (sorting.dir === 'asc' ? ', ascending' : ', descending') : ''}`}
			aria-pressed={active}
			onClick={() => sorting.onSort(sort)}
			className={cn(
				'font-normal text-muted-foreground hover:text-foreground',
				!icon && 'px-1.5',
				align === 'end' && 'justify-end',
				active && 'text-foreground',
				className
			)}
		>
			{content}
		</Button>
	);
	if (!icon) return button;
	return (
		<Tooltip>
			<TooltipTrigger render={button} />
			<TooltipContent>
				Sort by {label.toLowerCase()}
				{active && ` (${sorting.dir === 'asc' ? 'ascending' : 'descending'})`}
			</TooltipContent>
		</Tooltip>
	);
}

/**
 * Sticky header for the ungrouped table: same column widths as IssueRow, click a column to sort,
 * and a checkbox that selects every row on the page.
 */
export function TableHeader({
	show,
	sorting,
	allSelected,
	someSelected,
	onToggleAll
}: {
	show: (p: Property) => boolean;
	sorting: TableSorting;
	allSelected: boolean;
	someSelected: boolean;
	onToggleAll: () => void;
}) {
	return (
		<div
			role="row"
			className="sticky top-11 z-10 flex h-8 items-center gap-1.5 border-b border-border/60 bg-background/95 pr-3 pl-1 backdrop-blur supports-backdrop-filter:bg-background/80"
		>
			<span className={cn(COL.check, 'flex justify-center')}>
				<Checkbox
					checked={allSelected}
					indeterminate={someSelected && !allSelected}
					aria-label={allSelected ? 'Clear selection' : 'Select all on this page'}
					onCheckedChange={onToggleAll}
				/>
			</span>
			{show('priority') && (
				<SortHead sort="priority" label="Priority" icon={<PriorityIcon priority={1} className="size-3.5" />} sorting={sorting} />
			)}
			{show('id') && <SortHead sort="id" label="ID" sorting={sorting} className={cn(COL.id, 'justify-start px-0')} />}
			{show('status') && (
				<SortHead
					sort="status"
					label="Status"
					icon={<StatusIcon status={{ name: 'Status', color: 'currentColor', isClosed: false, isDefault: false }} className="size-3.5" />}
					sorting={sorting}
				/>
			)}
			{show('type') && <SortHead sort="type" label="Type" icon={<TypeIcon type="task" className="size-3.5" />} sorting={sorting} />}
			<SortHead sort="title" label="Title" sorting={sorting} className="mr-auto px-0" />
			<span className="min-w-0 flex-1" />
			{/* Today star column */}
			<span className={COL.icon} />
			{show('milestone') && <SortHead sort="milestone" label="Milestone" sorting={sorting} className={COL.milestone} />}
			{show('size') && <SortHead sort="size" label="Size" sorting={sorting} className={COL.size} />}
			{show('due') && <SortHead label="Due" sorting={sorting} className={COL.due} />}
			{show('app') && <SortHead sort="app" label="App" sorting={sorting} className={COL.app} />}
			{show('updated') && (
				<SortHead sort="updated" label="Updated" sorting={sorting} className={cn(COL.updated, 'px-0')} align="end" />
			)}
		</div>
	);
}
