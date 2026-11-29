import type { ReactNode } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowRight01Icon, PlusSignIcon } from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { cn } from '@/lib/utils';
import type { Display } from './columns';
import type { Group } from './grouping';
import { IssueRow, type RowContext } from './issue-row';
import { TableHeader, type TableSorting } from './table-header';

/** Desktop list: collapsible groups of single-line rows; no table header. */
export function IssueList({
	groups,
	display,
	selected,
	cursorId,
	fresh,
	ctx,
	onAdd,
	empty,
	sorting,
	onToggleAll
}: {
	groups: Group[];
	display: Display;
	selected: Set<number>;
	cursorId: number | null;
	fresh: number[];
	ctx: RowContext;
	/** `+` in a group header: quick add prefilled with the group's value */
	onAdd: (group: Group) => void;
	empty: ReactNode;
	/** ungrouped table: column header sorting */
	sorting: TableSorting;
	/** header checkbox: select / clear every row on the page */
	onToggleAll: () => void;
}) {
	const any = selected.size > 0;
	const rows = (g: Group) =>
		g.issues.map((issue) => (
			<IssueRow
				key={issue.id}
				issue={issue}
				selected={selected.has(issue.id)}
				cursor={cursorId === issue.id}
				showCheckbox={any}
				fresh={fresh.includes(issue.id)}
				ctx={ctx}
			/>
		));

	if (!groups.length) return <div className="max-md:hidden">{empty}</div>;
	if (display.grouping === 'none') {
		const pageIds = groups[0].issues.map((i) => i.id);
		const picked = pageIds.filter((id) => selected.has(id)).length;
		return (
			<div className="max-md:hidden" role="table" aria-label="Issues">
				<TableHeader
					show={ctx.show}
					sorting={sorting}
					allSelected={pageIds.length > 0 && picked === pageIds.length}
					someSelected={picked > 0}
					onToggleAll={onToggleAll}
				/>
				{rows(groups[0])}
			</div>
		);
	}

	return (
		<div className="max-md:hidden">
			{groups.map((g) => {
				const open = !display.isCollapsed(g.key);
				return (
					<Collapsible key={g.key} open={open} onOpenChange={() => display.toggleCollapsed(g.key)}>
						<div className="sticky top-11 z-10 bg-background">
							<div className="group/head flex h-9 items-center gap-1 border-b border-border/60 bg-muted/40 pr-2 pl-1 text-[13px]">
								<CollapsibleTrigger
									render={
										<button
											type="button"
											className="flex h-full min-w-0 flex-1 items-center gap-2 rounded-sm px-1.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
										/>
									}
								>
									<HugeiconsIcon
										icon={ArrowRight01Icon}
										strokeWidth={2}
										className={cn('size-3.5 text-muted-foreground transition-transform duration-150', open && 'rotate-90')}
									/>
									{g.icon && <span className="flex [&_svg]:size-3.5">{g.icon}</span>}
									<span className="truncate font-medium">{g.label}</span>
									<span className="text-xs text-muted-foreground tabular-nums">{g.issues.length}</span>
								</CollapsibleTrigger>
								<Button
									variant="ghost"
									size="icon-xs"
									className="text-muted-foreground opacity-60 group-hover/head:opacity-100"
									aria-label={`New issue in ${g.label}`}
									title={`New issue in ${g.label}`}
									onClick={() => onAdd(g)}
								>
									<HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} />
								</Button>
							</div>
						</div>
						<CollapsibleContent>{rows(g)}</CollapsibleContent>
					</Collapsible>
				);
			})}
		</div>
	);
}
