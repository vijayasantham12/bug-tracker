import { useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { FilterIcon } from '@primer/octicons-react';
import { ArrowLeft01Icon, Cancel01Icon } from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import { ButtonGroup } from '@/components/ui/button-group';
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Kbd } from '@/components/ui/kbd';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { DatePicker } from '@/components/date-picker';
import { DATE_FIELDS, type DateField, type Filters } from '@/lib/filters';
import { chipValue, chipVerb, FILTER_PROPS, filterProp, type FilterContext, type FilterKey, type FilterProp } from './filter-defs';
import { OptionCommand } from './option-command';
import type { SetFilters } from './use-list-filters';

function DateRangePanel({ filters, setFilters, onBack }: { filters: Filters; setFilters: SetFilters; onBack?: () => void }) {
	return (
		<div className="flex flex-col gap-2 p-2">
			<div className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
				{onBack && (
					<Button variant="ghost" size="icon-xs" aria-label="Back" onClick={onBack}>
						<HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} />
					</Button>
				)}
				Date range
			</div>
			<ToggleGroup
				variant="outline"
				size="sm"
				spacing={0}
				aria-label="Date field"
				value={[filters.dateField]}
				onValueChange={(v) => v[0] && setFilters({ dateField: v[0] as DateField })}
			>
				{DATE_FIELDS.map((f) => (
					<ToggleGroupItem key={f.value} value={f.value} className="text-xs">
						{f.label}
					</ToggleGroupItem>
				))}
			</ToggleGroup>
			<div className="flex items-center gap-1.5">
				<DatePicker
					label="From date"
					placeholder="From"
					size="sm"
					className="flex-1"
					value={filters.dateFrom || null}
					max={filters.dateTo || undefined}
					onChange={(dateFrom) => setFilters({ dateFrom: dateFrom ?? '' })}
				/>
				<span className="text-muted-foreground">–</span>
				<DatePicker
					label="To date"
					placeholder="To"
					size="sm"
					className="flex-1"
					value={filters.dateTo || null}
					min={filters.dateFrom || undefined}
					onChange={(dateTo) => setFilters({ dateTo: dateTo ?? '' })}
				/>
			</div>
		</div>
	);
}

/** The values of one property (or the date panel). */
function PropertyPanel({
	prop,
	filters,
	setFilters,
	ctx,
	onBack,
	onDone
}: {
	prop: FilterProp;
	filters: Filters;
	setFilters: SetFilters;
	ctx: FilterContext;
	onBack?: () => void;
	onDone: () => void;
}) {
	if (prop.key === 'date') return <DateRangePanel filters={filters} setFilters={setFilters} onBack={onBack} />;
	const list = (
		<OptionCommand
			placeholder={`${prop.label}…`}
			options={prop.options(ctx)}
			selected={prop.selected(filters)}
			onBack={onBack}
			onSelect={(key) => {
				setFilters(prop.toggle(filters, key));
				if (!prop.multi) onDone();
			}}
		/>
	);
	if (!onBack) return list;
	// inside the Filter menu: a visible way back to the property list (Backspace in an empty search works too)
	return (
		<>
			<div className="flex items-center gap-1 border-b px-1.5 py-1">
				<Button variant="ghost" size="xs" className="gap-1 text-muted-foreground" onClick={onBack}>
					<HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} data-icon="inline-start" />
					Filters
				</Button>
				<span className="flex items-center gap-1.5 text-xs font-medium">
					<prop.icon className="size-3.5 text-muted-foreground" />
					{prop.label}
				</span>
			</div>
			{list}
		</>
	);
}

/** `Filter` button: pick a property, then its values (multi-select with checkmarks). `f` opens it. */
export function FilterMenu({
	filters,
	setFilters,
	ctx,
	open,
	onOpenChange
}: {
	filters: Filters;
	setFilters: SetFilters;
	ctx: FilterContext;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const [page, setPage] = useState<FilterKey | null>(null);
	// every time the menu opens it starts at the property list, however it was closed (pick, Esc, `f`)
	const [wasOpen, setWasOpen] = useState(open);
	if (wasOpen !== open) {
		setWasOpen(open);
		if (open) setPage(null);
	}
	const props = FILTER_PROPS.filter((p) => p.key !== 'label' || ctx.labels.length).filter(
		(p) => p.key !== 'milestone' || ctx.milestones.length
	);
	return (
		<Popover
			open={open}
			onOpenChange={(o) => {
				onOpenChange(o);
				if (!o) setPage(null);
			}}
		>
			<Tooltip>
				<TooltipTrigger
					render={
						<PopoverTrigger
							render={<Button variant="ghost" size="sm" className="text-muted-foreground" aria-keyshortcuts="f" />}
						/>
					}
				>
					<FilterIcon data-icon="inline-start" />
					Filter
				</TooltipTrigger>
				<TooltipContent>
					Filter <Kbd>f</Kbd>
				</TooltipContent>
			</Tooltip>
			<PopoverContent align="start" className="w-64 gap-0 p-0">
				{page ? (
					<PropertyPanel
						prop={filterProp(page)}
						filters={filters}
						setFilters={setFilters}
						ctx={ctx}
						onBack={() => setPage(null)}
						// picking a single-choice value goes back to the property list, ready for the next filter
						onDone={() => setPage(null)}
					/>
				) : (
					<Command className="rounded-lg! bg-transparent" loop>
						<CommandInput autoFocus placeholder="Filter by…" />
						<CommandList>
							<CommandGroup>
								{props.map((p) => (
									<CommandItem key={p.key} value={p.label} className="text-[13px]" onSelect={() => setPage(p.key)}>
										<p.icon className="text-muted-foreground" />
										{p.label}
										{p.active(filters) && <span className="ml-auto size-1.5 rounded-full bg-primary" aria-label="active" />}
									</CommandItem>
								))}
							</CommandGroup>
						</CommandList>
					</Command>
				)}
			</PopoverContent>
		</Popover>
	);
}

/** One active filter: "Status is Open ×"; clicking the value edits it. */
function FilterChip({
	prop,
	filters,
	setFilters,
	ctx
}: {
	prop: FilterProp;
	filters: Filters;
	setFilters: SetFilters;
	ctx: FilterContext;
}) {
	const [open, setOpen] = useState(false);
	const verb = chipVerb(prop, filters);
	return (
		<ButtonGroup className="h-6 text-xs">
			<span className="flex items-center gap-1 rounded-l-md border border-border/60 px-1.5 text-muted-foreground" data-slot="chip-label">
				<prop.icon className="size-3" />
				{prop.label}
				{verb && <span className="text-muted-foreground/70">{verb}</span>}
			</span>
			<Popover open={open} onOpenChange={setOpen}>
				<PopoverTrigger
					render={<Button variant="outline" size="xs" className="max-w-48 rounded-none border-border/60 font-normal" />}
				>
					<span className="truncate">{chipValue(prop, filters, ctx)}</span>
				</PopoverTrigger>
				<PopoverContent align="start" className="w-64 gap-0 p-0">
					<PropertyPanel prop={prop} filters={filters} setFilters={setFilters} ctx={ctx} onDone={() => setOpen(false)} />
				</PopoverContent>
			</Popover>
			<Button
				variant="outline"
				size="icon-xs"
				className="border-border/60 text-muted-foreground"
				aria-label={`Remove ${prop.label} filter`}
				onClick={() => setFilters(prop.clear)}
			>
				<HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
			</Button>
		</ButtonGroup>
	);
}

/** Removable chips for the active filters (plus "Subtasks of #N", which only rows set). */
export function FilterChips({ filters, setFilters, ctx }: { filters: Filters; setFilters: SetFilters; ctx: FilterContext }) {
	return (
		<>
			{FILTER_PROPS.filter((p) => p.active(filters)).map((p) => (
				<FilterChip key={p.key} prop={p} filters={filters} setFilters={setFilters} ctx={ctx} />
			))}
			{filters.parent && (
				<Button
					variant="outline"
					size="xs"
					className="border-border/60 font-normal"
					aria-label="Show all issues, not only subtasks"
					onClick={() => setFilters({ parent: null })}
				>
					Subtasks of #{filters.parent}
					<HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} data-icon="inline-end" />
				</Button>
			)}
		</>
	);
}
