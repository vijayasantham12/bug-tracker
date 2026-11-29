import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { ago, fullDate } from '@/lib/format';
import type { InboxNotification } from '@/lib/types';
import { cn } from '@/lib/utils';

/** One inbox row: unread dot, title, body preview, relative time. */
export function NotificationRow({
	item,
	index,
	cursor,
	selected,
	onOpen
}: {
	item: InboxNotification;
	index: number;
	cursor: boolean;
	selected: boolean;
	onOpen: (e: React.MouseEvent) => void;
}) {
	const unread = !item.readAt;
	return (
		<li data-row={index}>
			<a
				href={item.url}
				onClick={onOpen}
				aria-current={selected ? 'true' : undefined}
				className={cn(
					'group/row relative flex gap-2.5 border-b border-border/60 py-2.5 pr-3 pl-4 text-[13px] outline-none transition-colors duration-100 hover:bg-accent/60 focus-visible:bg-accent',
					cursor && 'bg-accent/60',
					selected && 'bg-accent'
				)}
			>
				{cursor && <span aria-hidden className="absolute inset-y-0 left-0 w-0.5 bg-primary" />}
				<span
					className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', unread ? 'bg-primary' : 'bg-transparent')}
					aria-label={unread ? 'Unread' : undefined}
				/>
				<span className="min-w-0 flex-1">
					<span className="flex items-baseline gap-2">
						<span className={cn('min-w-0 flex-1 truncate', unread ? 'font-medium text-foreground' : 'text-muted-foreground')}>
							{item.title}
						</span>
						<Tooltip>
							<TooltipTrigger
								render={<time className="shrink-0 text-xs text-muted-foreground tnum" dateTime={item.createdAt} />}
							>
								{ago(item.createdAt)}
							</TooltipTrigger>
							<TooltipContent>{fullDate(item.createdAt)}</TooltipContent>
						</Tooltip>
					</span>
					{item.body && <span className="mt-0.5 block truncate text-xs text-muted-foreground">{item.body}</span>}
				</span>
			</a>
		</li>
	);
}
