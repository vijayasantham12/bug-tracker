import { useState, type ReactNode } from 'react';
import type { Icon } from '@primer/octicons-react';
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
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { NONE, pillClass, type PropLayout } from './constants';
import { useServerDraft } from './hooks';

export type { PropLayout };

/** Controlled open state, so single-key shortcuts can open a property's popover. */
export interface PopupState {
	open: boolean;
	onOpenChange: (open: boolean) => void;
}

export function PropIcon({ icon: Glyph, className }: { icon: Icon; className?: string }) {
	return <Glyph className={cn('size-3.5 shrink-0', className)} aria-hidden />;
}

/**
 * A property's button: icon + value, ghost in rows and a quiet outlined chip in a wrap. An empty
 * chip shows only its icon (the label is in the tooltip). Must sit inside a Popover.
 */
export function PillTrigger({
	layout,
	label,
	icon,
	empty,
	shortcut,
	disabled,
	hint,
	className,
	children
}: {
	layout: PropLayout;
	label: string;
	icon: ReactNode;
	empty: boolean;
	shortcut?: string;
	disabled?: boolean;
	/** tooltip text instead of the label */
	hint?: string;
	className?: string;
	/** the value; for an empty row, defaults to a muted "Set …" */
	children?: ReactNode;
}) {
	// empty: a muted "Set milestone" row, or a dashed "Milestone" chip so it isn't a bare icon
	const emptyText = layout === 'chips' ? label : `Set ${label.toLowerCase()}`;
	return (
		<Tooltip>
			<TooltipTrigger
				delay={500}
				render={
					<PopoverTrigger
						disabled={disabled}
						render={
							<Button
								variant={layout === 'chips' && !empty ? 'outline' : 'ghost'}
								size="sm"
								aria-keyshortcuts={shortcut}
								className={cn(pillClass(layout, empty), className)}
							/>
						}
					/>
				}
			>
				{icon}
				<span className="truncate">{(empty ? null : children) || (empty ? emptyText : null)}</span>
			</TooltipTrigger>
			<TooltipContent side={layout === 'rows' ? 'left' : 'bottom'} className="max-w-60">
				{hint ?? label}
				{shortcut && <Kbd>{shortcut}</Kbd>}
			</TooltipContent>
		</Tooltip>
	);
}

/** One line of the rows layout: muted label, then the pill. */
export function PropRow({ label, children }: { label: string; children: ReactNode }) {
	return (
		<div className="grid grid-cols-[5.5rem_minmax(0,1fr)] items-center gap-1">
			<span className="truncate text-xs text-muted-foreground">{label}</span>
			<div className="min-w-0">{children}</div>
		</div>
	);
}

export interface ComboOption {
	value: string;
	text: string;
	icon?: ReactNode;
	className?: string;
	style?: React.CSSProperties;
}

/** Searchable single-choice property: pill → Popover → Command. */
export function ComboProperty({
	layout,
	label,
	icon,
	value,
	options,
	onChange,
	shortcut,
	hint,
	extra,
	popup
}: {
	layout: PropLayout;
	label: string;
	/** icon shown when there's no value or the option has none */
	icon: ReactNode;
	/** null = no value */
	value: string | null;
	options: ComboOption[];
	onChange: (value: string) => void;
	shortcut?: string;
	hint?: string;
	/** extra rows after the options, e.g. "New milestone…"; gets a close function */
	extra?: (close: () => void) => ReactNode;
	popup: PopupState;
}) {
	const current = options.find((o) => o.value === value);
	const empty = !current || value === null;
	const close = () => popup.onOpenChange(false);
	return (
		<Popover {...popup}>
			<PillTrigger
				layout={layout}
				label={label}
				icon={(!empty && current?.icon) || icon}
				empty={empty}
				shortcut={shortcut}
				hint={hint}
				className={cn(!empty && current?.className)}
			>
				{!empty && <span style={current?.style}>{current?.text}</span>}
			</PillTrigger>
			<PopoverContent align="start" className="w-60 p-0">
				<Command loop defaultValue={value ?? NONE}>
					<CommandInput placeholder={`${label}…`} aria-label={label} />
					<CommandList>
						<CommandEmpty className="py-4 text-xs text-muted-foreground">No match</CommandEmpty>
						<CommandGroup>
							{options.map((o) => (
								<CommandItem
									key={o.value}
									value={o.value}
									keywords={[o.text]}
									data-checked={o.value === value}
									onSelect={() => {
										close();
										if (o.value !== value) onChange(o.value);
									}}
									className={cn('text-[13px]', o.className)}
								>
									{o.icon}
									<span style={o.style}>{o.text}</span>
								</CommandItem>
							))}
						</CommandGroup>
						{extra && (
							<>
								<CommandSeparator />
								<CommandGroup>{extra(close)}</CommandGroup>
							</>
						)}
					</CommandList>
				</Command>
			</PopoverContent>
		</Popover>
	);
}

/** Free-text property (versions): pill → Popover with an input; Enter saves, Esc cancels. */
export function TextProperty({
	layout,
	label,
	icon,
	value,
	commit,
	placeholder,
	popup
}: {
	layout: PropLayout;
	label: string;
	icon: ReactNode;
	value: string;
	commit: (value: string) => void;
	placeholder?: string;
	popup?: PopupState;
}) {
	const [local, setLocal] = useState(false);
	const state = popup ?? { open: local, onOpenChange: setLocal };
	const [draft, setDraft] = useServerDraft(value);
	return (
		<Popover
			open={state.open}
			onOpenChange={(open) => {
				if (open) setDraft(value);
				state.onOpenChange(open);
			}}
		>
			<PillTrigger layout={layout} label={label} icon={icon} empty={!value}>
				{value || null}
			</PillTrigger>
			<PopoverContent align="start" className="w-60 p-1.5">
				<form
					onSubmit={(e) => {
						e.preventDefault();
						state.onOpenChange(false);
						if (draft.trim() !== value) commit(draft.trim());
					}}
				>
					<Input
						autoFocus
						aria-label={label}
						value={draft}
						placeholder={placeholder ?? label}
						onChange={(e) => setDraft(e.currentTarget.value)}
						className="h-8 text-[13px]"
					/>
				</form>
				<p className="px-1 text-[11px] text-muted-foreground">Enter saves · empty clears · Esc cancels</p>
			</PopoverContent>
		</Popover>
	);
}
