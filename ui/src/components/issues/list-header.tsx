import { useEffect, useRef, useState, type Ref } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { CommandPaletteIcon, ListUnorderedIcon, ProjectIcon, SyncIcon } from '@primer/octicons-react';
import { SearchIcon } from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group';
import { Kbd } from '@/components/ui/kbd';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { parseFilters, type Filters } from '@/lib/filters';
import { cn } from '@/lib/utils';
import type { Display, ViewMode } from './columns';
import { DisplayMenu } from './display-menu';
import type { FilterContext } from './filter-defs';
import { FilterChips, FilterMenu } from './filter-menu';
import type { SetFilters } from './use-list-filters';

function IconTip({ label, keys, children }: { label: string; keys?: string; children: React.ReactElement }) {
	return (
		<Tooltip>
			<TooltipTrigger render={children} />
			<TooltipContent>
				{label} {keys && <Kbd>{keys}</Kbd>}
			</TooltipContent>
		</Tooltip>
	);
}

/** One quiet bar: Filter + active chips + search on the left; count, refresh, Display, List/Board on the right. */
export function ListHeader({
	filters,
	setFilters,
	isFiltered,
	ctx,
	count,
	refreshing,
	onRefresh,
	searchRef,
	filterOpen,
	setFilterOpen,
	display,
	onShortcuts
}: {
	filters: Filters;
	setFilters: SetFilters;
	isFiltered: boolean;
	ctx: FilterContext;
	count: string;
	refreshing: boolean;
	onRefresh: () => void;
	searchRef: Ref<HTMLInputElement>;
	filterOpen: boolean;
	setFilterOpen: (open: boolean) => void;
	display: Display;
	onShortcuts: () => void;
}) {
	const [q, setQ] = useState(filters.q);
	const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

	// follow outside changes (Clear, a saved view, back/forward) without fighting the typist
	const [seenQ, setSeenQ] = useState(filters.q);
	if (filters.q !== seenQ) {
		setSeenQ(filters.q);
		if (q.trim() !== filters.q) setQ(filters.q);
	}
	useEffect(() => () => clearTimeout(timer.current), []);

	function onSearch(value: string) {
		setQ(value);
		clearTimeout(timer.current);
		timer.current = setTimeout(() => setFilters({ q: value.trim() }), 200);
	}

	return (
		<div className="flex flex-wrap items-center gap-1.5 border-b border-border/60 pb-2 text-[13px]">
			<FilterMenu filters={filters} setFilters={setFilters} ctx={ctx} open={filterOpen} onOpenChange={setFilterOpen} />
			<FilterChips filters={filters} setFilters={setFilters} ctx={ctx} />
			<InputGroup
				className={cn(
					'h-7 w-36 border-transparent shadow-none transition-[width] duration-150 focus-within:w-64 hover:border-input max-md:flex-1 max-md:focus-within:w-auto dark:bg-transparent',
					q && 'w-56 border-input'
				)}
			>
				<InputGroupAddon>
					<HugeiconsIcon icon={SearchIcon} strokeWidth={2} />
				</InputGroupAddon>
				<InputGroupInput
					ref={searchRef}
					type="search"
					enterKeyHint="search"
					aria-label="Search issues"
					aria-keyshortcuts="/"
					placeholder="Search…"
					className="text-[13px]"
					value={q}
					onChange={(e) => onSearch(e.target.value)}
					onKeyDown={(e) => {
						if (e.key === 'Escape') e.currentTarget.blur();
						if (e.key === 'ArrowDown') {
							e.preventDefault();
							e.currentTarget.blur();
						}
					}}
				/>
				{!q && (
					<InputGroupAddon align="inline-end" className="max-md:hidden">
						<Kbd>/</Kbd>
					</InputGroupAddon>
				)}
			</InputGroup>
			{isFiltered && (
				<Button
					variant="ghost"
					size="xs"
					className="text-muted-foreground"
					onClick={() => {
						setQ('');
						clearTimeout(timer.current);
						setFilters({ ...parseFilters(new URLSearchParams()), sort: filters.sort, dir: filters.dir });
					}}
				>
					Clear
				</Button>
			)}

			<span className="ml-auto pl-2 text-xs whitespace-nowrap text-muted-foreground tabular-nums">{count}</span>
			<IconTip label="Refresh" keys="r">
				<Button variant="ghost" size="icon-sm" aria-label="Refresh" className="text-muted-foreground" disabled={refreshing} onClick={onRefresh}>
					<SyncIcon className={refreshing ? 'animate-spin' : undefined} />
				</Button>
			</IconTip>
			<IconTip label="Keyboard shortcuts" keys="?">
				<Button variant="ghost" size="icon-sm" aria-label="Keyboard shortcuts" className="text-muted-foreground max-md:hidden" onClick={onShortcuts}>
					<CommandPaletteIcon />
				</Button>
			</IconTip>
			<DisplayMenu display={display} filters={filters} setFilters={setFilters} />
			<ToggleGroup
				size="sm"
				spacing={0}
				variant="outline"
				aria-label="View"
				value={[display.view]}
				onValueChange={(v) => v[0] && display.setView(v[0] as ViewMode)}
			>
				<IconTip label="List">
					<ToggleGroupItem value="list" aria-label="List view" className="border-border/60 px-1.5">
						<ListUnorderedIcon />
					</ToggleGroupItem>
				</IconTip>
				<IconTip label="Board">
					<ToggleGroupItem value="board" aria-label="Board view" className="border-border/60 px-1.5">
						<ProjectIcon />
					</ToggleGroupItem>
				</IconTip>
			</ToggleGroup>
		</div>
	);
}
