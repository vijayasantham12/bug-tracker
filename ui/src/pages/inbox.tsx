import { useState } from 'react';
import { useNavigate } from 'react-router';
import { BellIcon, CheckCircleIcon, ReadIcon } from '@primer/octicons-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { IssuePane } from '@/components/inbox/issue-pane';
import { NotificationRow } from '@/components/inbox/notification-row';
import { markRead, useNotifications } from '@/components/inbox/use-notifications';
import { useUnread } from '@/components/shell/unread';
import { useBootstrap } from '@/hooks/use-bootstrap';
import { popupOpen, useKeydown } from '@/hooks/use-hotkey';
import { useIsMobile } from '@/hooks/use-mobile';
import type { InboxNotification } from '@/lib/types';
import { cn } from '@/lib/utils';

type Filter = 'all' | 'unread';

/**
 * Notifications inbox: list on the left (All / Unread, j/k, Enter, e), the selected issue on the
 * right. Phones show the list only and open the issue page. Snooze has no backend API (yet).
 */
export default function InboxPage() {
	const navigate = useNavigate();
	const isMobile = useIsMobile();
	const unread = useUnread(useBootstrap().unreadCount);
	const { items, error, isPending, hasNextPage, fetchNextPage, isFetchingNextPage, refetch } = useNotifications();
	const [filter, setFilter] = useState<Filter>('all');
	// read while the Unread tab is shown: stays listed until the tab changes
	const [justRead, setJustRead] = useState<Set<number>>(new Set());
	const [cursorId, setCursorId] = useState<number | null>(null);
	const [selectedId, setSelectedId] = useState<number | null>(null);

	const visible = filter === 'unread' ? items.filter((i) => !i.readAt || justRead.has(i.id)) : items;
	const cursor = visible.findIndex((i) => i.id === cursorId);
	const selected = items.find((i) => i.id === selectedId) ?? null;

	function read(item: InboxNotification) {
		if (item.readAt) return;
		if (filter === 'unread') setJustRead((s) => new Set(s).add(item.id));
		void markRead({ id: item.id });
	}

	function open(item: InboxNotification) {
		setCursorId(item.id);
		read(item);
		if (isMobile) {
			if (/^\/(?!\/)/.test(item.url)) navigate(item.url);
			else window.location.assign(item.url);
		} else setSelectedId(item.id);
	}

	function move(to: number) {
		const item = visible[Math.max(0, Math.min(visible.length - 1, to))];
		if (!item) return;
		setCursorId(item.id);
		document.querySelector(`[data-row="${visible.indexOf(item)}"]`)?.scrollIntoView({ block: 'nearest' });
	}

	function changeFilter(next: Filter) {
		setFilter(next);
		setJustRead(new Set());
	}

	// capture phase: `e` / Enter here beat the embedded issue view's own keys (e = edit description)
	useKeydown(
		(e) => {
			if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented || popupOpen()) return;
			const inPane = (e.target as Element | null)?.closest?.('[data-inbox-pane]');
			const k = e.key;
			if (k === 'j' || (k === 'ArrowDown' && !inPane)) move(cursor + 1);
			else if (k === 'k' || (k === 'ArrowUp' && !inPane)) move(cursor < 0 ? 0 : cursor - 1);
			else if (k === 'Enter' && !inPane && visible[cursor]) open(visible[cursor]);
			else if (k === 'e' && visible[cursor]) {
				read(visible[cursor]);
				move(cursor + 1);
			} else return;
			e.preventDefault();
			e.stopImmediatePropagation();
		},
		{ capture: true }
	);

	const list = (
		<>
			{error ? (
				<Alert variant="destructive" className="m-3 w-auto">
					<AlertDescription className="flex items-center justify-between gap-2">
						{error.message}
						<Button variant="link" size="xs" onClick={() => void refetch()}>
							Retry
						</Button>
					</AlertDescription>
				</Alert>
			) : isPending ? (
				<div role="status" aria-label="Loading notifications">
					{Array.from({ length: 8 }, (_, i) => (
						<div key={i} className="flex gap-2.5 border-b border-border/60 py-3 pr-3 pl-4">
							<Skeleton className="mt-1.5 size-1.5 rounded-full" />
							<div className="flex-1 space-y-1.5">
								<Skeleton className="h-3.5 w-3/4" />
								<Skeleton className="h-3 w-1/2" />
							</div>
						</div>
					))}
				</div>
			) : !visible.length ? (
				<Empty className="py-16">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							{filter === 'unread' ? <CheckCircleIcon /> : <BellIcon />}
						</EmptyMedia>
						<EmptyTitle>{filter === 'unread' ? 'No unread notifications' : 'You’re all caught up'}</EmptyTitle>
						<EmptyDescription>Comments, status changes, reminders and alerts arrive here.</EmptyDescription>
					</EmptyHeader>
				</Empty>
			) : (
				<ul aria-label="Notifications">
					{visible.map((item, index) => (
						<NotificationRow
							key={item.id}
							item={item}
							index={index}
							cursor={index === cursor}
							selected={item.id === selectedId}
							onOpen={(e) => {
								if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) {
									read(item);
									return; // new tab
								}
								e.preventDefault();
								open(item);
							}}
						/>
					))}
				</ul>
			)}
			{hasNextPage && (
				<Button
					variant="ghost"
					size="sm"
					className="w-full rounded-none text-xs text-muted-foreground"
					disabled={isFetchingNextPage}
					onClick={() => void fetchNextPage()}
				>
					{isFetchingNextPage ? 'Loading…' : 'Load older notifications'}
				</Button>
			)}
		</>
	);

	return (
		<div className="flex h-[calc(100svh-2.75rem)] min-h-0">
			<title>{unread ? `Inbox (${unread}) · Bugs` : 'Inbox · Bugs'}</title>
			<section
				aria-label="Notification list"
				className={cn('flex min-h-0 w-full flex-col md:w-[22rem] md:shrink-0 md:border-r lg:w-[26rem]')}
			>
				<div className="flex h-10 shrink-0 items-center justify-between gap-2 border-b px-3">
					<Tabs value={filter} onValueChange={(v) => changeFilter(v as Filter)}>
						<TabsList variant="line" className="h-8">
							<TabsTrigger value="all" className="text-[13px]">
								All
							</TabsTrigger>
							<TabsTrigger value="unread" className="text-[13px]">
								Unread
								{unread > 0 && <span className="text-xs font-normal text-muted-foreground tnum">{unread}</span>}
							</TabsTrigger>
						</TabsList>
					</Tabs>
					<Tooltip>
						<TooltipTrigger
							render={
								<Button
									variant="ghost"
									size="xs"
									className="text-muted-foreground"
									disabled={!unread || !items.length}
									onClick={() => void markRead({ through: Math.max(...items.map((i) => i.id)) })}
								/>
							}
						>
							<ReadIcon data-icon="inline-start" />
							Mark all read
						</TooltipTrigger>
						<TooltipContent>Mark every loaded notification as read</TooltipContent>
					</Tooltip>
				</div>
				<ScrollArea className="min-h-0 flex-1">{list}</ScrollArea>
			</section>
			{!isMobile && (
				<section aria-label="Selected issue" data-inbox-pane className="min-h-0 min-w-0 flex-1 max-md:hidden">
					<IssuePane item={selected} onClose={() => setSelectedId(null)} />
				</section>
			)}
		</div>
	);
}
