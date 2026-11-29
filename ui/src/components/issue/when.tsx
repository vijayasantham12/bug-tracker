import type { ReactNode } from 'react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { ago, fullDate } from '@/lib/format';

/** A relative time ("3h ago"); the full date shows in a tooltip. */
export function When({ date, children, className }: { date: string; children?: ReactNode; className?: string }) {
	return (
		<Tooltip>
			<TooltipTrigger render={<time dateTime={date} className={className} />}>{children ?? ago(date)}</TooltipTrigger>
			<TooltipContent>{fullDate(date)}</TooltipContent>
		</Tooltip>
	);
}
