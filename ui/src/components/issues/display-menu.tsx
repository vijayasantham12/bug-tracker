import { SlidersIcon, SortAscIcon, SortDescIcon } from '@primer/octicons-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Switch } from '@/components/ui/switch';
import { Toggle } from '@/components/ui/toggle';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import { SORTS, type Filters, type Sort } from '@/lib/filters';
import { DENSITIES, GROUPINGS, PROPERTIES, type Density, type Display, type Grouping } from './columns';
import { SORT_LABEL, type SetFilters } from './use-list-filters';

function Row({ label, children, htmlFor }: { label: string; children: React.ReactNode; htmlFor?: string }) {
	return (
		<div className="flex items-center justify-between gap-3">
			<Label htmlFor={htmlFor} className="text-xs font-normal text-muted-foreground">
				{label}
			</Label>
			{children}
		</div>
	);
}

/** Grouping, ordering, density, closed issues and which properties rows show. */
export function DisplayMenu({ display, filters, setFilters }: { display: Display; filters: Filters; setFilters: SetFilters }) {
	const showClosed = filters.status === 'all';
	return (
		<Popover>
			<PopoverTrigger render={<Button variant="ghost" size="sm" className="text-muted-foreground" />}>
				<SlidersIcon data-icon="inline-start" />
				<span className="max-sm:sr-only">Display</span>
			</PopoverTrigger>
			<PopoverContent align="end" className="w-80 gap-3 p-3">
				<Row label={display.view === 'board' ? 'Columns' : 'Grouping'}>
					<Select
						items={GROUPINGS.map((g) => ({ value: g.value, label: g.label }))}
						value={display.grouping}
						onValueChange={(v) => v && display.setGrouping(v as Grouping)}
					>
						<SelectTrigger size="sm" className="w-36" aria-label="Grouping">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{GROUPINGS.map((g) => (
								<SelectItem key={g.value} value={g.value}>
									{g.label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</Row>
				<Row label="Ordering">
					<div className="flex items-center gap-1">
						<Select
							items={SORTS.map((s) => ({ value: s, label: SORT_LABEL[s] }))}
							value={filters.sort}
							onValueChange={(v) => v && setFilters({ sort: v as Sort })}
						>
							<SelectTrigger size="sm" className="w-28" aria-label="Order by">
								<SelectValue />
							</SelectTrigger>
							<SelectContent>
								{SORTS.map((s) => (
									<SelectItem key={s} value={s}>
										{SORT_LABEL[s]}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
						<Button
							variant="outline"
							size="icon-sm"
							aria-label={`Direction: ${filters.dir === 'asc' ? 'ascending' : 'descending'}`}
							title={filters.dir === 'asc' ? 'Ascending' : 'Descending'}
							onClick={() => setFilters({ dir: filters.dir === 'asc' ? 'desc' : 'asc' })}
						>
							{filters.dir === 'asc' ? <SortAscIcon /> : <SortDescIcon />}
						</Button>
					</div>
				</Row>
				<Row label="Density">
					<ToggleGroup
						variant="outline"
						size="sm"
						spacing={0}
						aria-label="Density"
						value={[display.density]}
						onValueChange={(v) => v[0] && display.setDensity(v[0] as Density)}
					>
						{DENSITIES.map((d) => (
							<ToggleGroupItem key={d.value} value={d.value} className="text-xs">
								{d.label}
							</ToggleGroupItem>
						))}
					</ToggleGroup>
				</Row>
				{display.view === 'list' && (
					<Row label="Full width" htmlFor="display-full-width">
						<Switch
							id="display-full-width"
							size="sm"
							checked={display.fullWidth}
							onCheckedChange={(on) => display.setFullWidth(on)}
						/>
					</Row>
				)}
				<Row label="Show closed issues" htmlFor="display-closed">
					<Switch
						id="display-closed"
						size="sm"
						checked={showClosed}
						onCheckedChange={(on) => setFilters({ status: on ? 'all' : 'open' })}
					/>
				</Row>
				<Separator />
				<div className="flex flex-col gap-2">
					<span className="text-xs text-muted-foreground">Display properties</span>
					<div className="flex flex-wrap gap-1">
						{PROPERTIES.map((p) => (
							<Toggle
								key={p.key}
								variant="outline"
								size="sm"
								className="h-6 rounded-full px-2 text-xs font-normal text-muted-foreground aria-pressed:border-foreground/20 aria-pressed:text-foreground"
								pressed={display.show(p.key)}
								onPressedChange={() => display.toggleProp(p.key)}
							>
								{p.label}
							</Toggle>
						))}
					</div>
				</div>
			</PopoverContent>
		</Popover>
	);
}
