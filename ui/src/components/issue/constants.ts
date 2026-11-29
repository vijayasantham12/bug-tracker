import { cn } from '@/lib/utils';

/** Option value standing for "no value". */
export const NONE = '__none__';

const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
/** label of the Ctrl/⌘ key */
export const MOD_KEY = isMac ? '⌘' : 'Ctrl';
export const COPY_LINK_KEYS = isMac ? '⌘⇧C' : 'Ctrl+Shift+C';

/** `rows`: label + pill per line (sidebar, drawer); `chips`: a wrap of compact pills (narrow layouts). */
export type PropLayout = 'rows' | 'chips';

/** Classes for a property pill; shared with triggers rendered by other components (the DatePicker). */
export function pillClass(layout: PropLayout, empty: boolean) {
	return cn(
		'min-w-0 gap-1.5 font-normal transition-colors duration-150 [&_svg:not([class*=size-])]:size-3.5',
		layout === 'rows'
			? 'h-7 w-full justify-start px-2 text-[13px]'
			: 'h-7 rounded-full border-border/70 px-2.5 text-xs dark:border-border/70',
		empty && 'text-muted-foreground',
		layout === 'chips' && empty && 'border border-dashed'
	);
}
