import { lazy, Suspense, useState } from 'react';
import { CalendarIcon } from '@primer/octicons-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { cn } from '@/lib/utils';

// react-day-picker + date-fns are ~70 kB: keep them out of the startup bundle, fetch when the browser is idle
const loadCalendar = () => import('@/components/ui/calendar');
const Calendar = lazy(() => loadCalendar().then((m) => ({ default: m.Calendar })));
if (typeof window !== 'undefined') {
	const idle = window.requestIdleCallback ?? ((cb: () => void) => setTimeout(cb, 2000));
	idle(() => void loadCalendar());
}

/** 'YYYY-MM-DD' → local Date */
export function parseDay(day: string | null | undefined): Date | undefined {
	if (!day) return undefined;
	const [y, m, d] = day.split('-').map(Number);
	return new Date(y, m - 1, d);
}

/** local Date → 'YYYY-MM-DD' */
export function formatDay(date: Date): string {
	const p = (n: number) => String(n).padStart(2, '0');
	return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

function addDays(days: number) {
	const d = new Date();
	d.setHours(0, 0, 0, 0);
	d.setDate(d.getDate() + days);
	return d;
}

/** Monday of next week. */
function nextMonday() {
	const today = new Date().getDay();
	return addDays((8 - today) % 7 || 7);
}

export const DATE_PRESETS: { label: string; date: () => Date }[] = [
	{ label: 'Today', date: () => addDays(0) },
	{ label: 'Tomorrow', date: () => addDays(1) },
	{ label: 'Next week', date: nextMonday },
	{ label: 'In 2 weeks', date: () => addDays(14) }
];

/** "Mon", or "Dec 13" when it's more than a week away. */
function presetHint(date: Date) {
	const days = Math.round((date.getTime() - addDays(0).getTime()) / 86_400_000);
	return date.toLocaleDateString(
		undefined,
		days < 7 ? { weekday: 'short' } : { month: 'short', day: 'numeric' }
	);
}

/**
 * Popover body for every date choice: presets (with the weekday/date they land on) in a side column,
 * the calendar on the right, "Clear" under the presets when there is a value.
 */
export function DatePanel({
	value,
	onPick,
	min,
	max,
	presets = true,
	clearText = 'Clear date',
	canClear = !!value,
	header
}: {
	value: string | null;
	onPick: (value: string | null) => void;
	min?: string;
	max?: string;
	presets?: boolean;
	clearText?: string;
	canClear?: boolean;
	header?: React.ReactNode;
}) {
	const selected = parseDay(value);
	const bounds = [...(min ? [{ before: parseDay(min)! }] : []), ...(max ? [{ after: parseDay(max)! }] : [])];
	const inBounds = (d: Date) => (!min || formatDay(d) >= min) && (!max || formatDay(d) <= max);
	const side = presets || canClear;
	return (
		<div className="flex flex-col">
			{header}
			<div className="flex max-sm:flex-col">
				{side && (
					<div className="flex w-36 flex-col gap-0.5 p-1.5 max-sm:w-full max-sm:border-b sm:border-r">
						{presets &&
							DATE_PRESETS.filter((p) => inBounds(p.date())).map((p) => (
								<Button
									key={p.label}
									variant="ghost"
									size="sm"
									className="justify-between font-normal"
									onClick={() => onPick(formatDay(p.date()))}
								>
									{p.label}
									<span className="text-xs text-muted-foreground tabular-nums">{presetHint(p.date())}</span>
								</Button>
							))}
						{canClear && (
							<Button
								variant="ghost"
								size="sm"
								className="justify-start font-normal text-muted-foreground sm:mt-auto"
								onClick={() => onPick(null)}
							>
								{clearText}
							</Button>
						)}
					</div>
				)}
				<Suspense fallback={<div className="mx-auto h-[15.5rem] w-[13.25rem]" aria-busy />}>
					<Calendar
						mode="single"
						selected={selected}
						defaultMonth={selected}
						disabled={bounds}
						onSelect={(d) => onPick(d ? formatDay(d) : null)}
						className="mx-auto"
						autoFocus
					/>
				</Suspense>
			</div>
		</div>
	);
}

/**
 * The one date picker: a button that opens a calendar with quick presets.
 * value/onChange use 'YYYY-MM-DD'; null means no date.
 */
export function DatePicker({
	value,
	onChange,
	placeholder = 'Pick a date',
	label,
	min,
	max,
	presets = true,
	disabled,
	size = 'default',
	variant = 'outline',
	className,
	trigger,
	align = 'start',
	open: openProp,
	onOpenChange
}: {
	value: string | null;
	onChange: (value: string | null) => void;
	placeholder?: string;
	label?: string;
	min?: string;
	max?: string;
	presets?: boolean;
	disabled?: boolean;
	size?: 'default' | 'sm' | 'xs';
	variant?: 'outline' | 'ghost';
	className?: string;
	/** Custom trigger content; defaults to a calendar icon and the date. */
	trigger?: React.ReactNode;
	align?: 'start' | 'center' | 'end';
	/** Controlled open state (e.g. to open from a keyboard shortcut). */
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
}) {
	const [openState, setOpenState] = useState(false);
	const open = openProp ?? openState;
	const setOpen = (next: boolean) => {
		setOpenState(next);
		onOpenChange?.(next);
	};
	const pick = (next: string | null) => {
		onChange(next);
		setOpen(false);
	};
	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger
				render={
					<Button
						variant={variant}
						size={size}
						disabled={disabled}
						aria-label={label}
						className={cn(
							'justify-start font-normal tabular-nums',
							!value && 'text-muted-foreground',
							className
						)}
					/>
				}
			>
				{trigger ?? (
					<>
						<CalendarIcon data-icon="inline-start" />
						{value ?? placeholder}
					</>
				)}
			</PopoverTrigger>
			<PopoverContent className="w-auto gap-0 p-0" align={align}>
				<DatePanel value={value} onPick={pick} min={min} max={max} presets={presets} />
			</PopoverContent>
		</Popover>
	);
}
