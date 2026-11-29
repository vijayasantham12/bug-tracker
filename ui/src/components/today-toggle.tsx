import { StarFillIcon, StarIcon } from '@primer/octicons-react';
import { Kbd } from '@/components/ui/kbd';
import { Toggle } from '@/components/ui/toggle';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { setToday } from '@/lib/optimistic';
import { cn } from '@/lib/utils';

/** ☆ / ★ Add to Today. `selected` comes from Bootstrap.todayIds. */
export function TodayToggle({
	issueId,
	selected,
	compact = false,
	shortcut,
	className
}: {
	issueId: number;
	selected: boolean;
	compact?: boolean;
	shortcut?: string;
	className?: string;
}) {
	// optimistic: `selected` (bootstrap's todayIds) flips at once, and back if the server says no
	const toggle = () => void setToday(issueId, !selected).catch(() => {});

	const label = selected ? 'Remove from Today' : 'Add to Today';
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Toggle
						size="sm"
						pressed={selected}
						onPressedChange={toggle}
						aria-label={`${label} (#${issueId})`}
						aria-keyshortcuts={shortcut}
						className={cn(
							'h-6 min-w-6 gap-1 px-1.5 text-xs',
							selected && 'text-amber-600 dark:text-amber-400',
							!selected && 'text-muted-foreground',
							className
						)}
					/>
				}
			>
				{selected ? <StarFillIcon className="size-3.5" /> : <StarIcon className="size-3.5" />}
				{!compact && (selected ? 'Today' : 'Add to Today')}
			</TooltipTrigger>
			<TooltipContent>
				{label}
				{shortcut && <Kbd>{shortcut}</Kbd>}
			</TooltipContent>
		</Tooltip>
	);
}
