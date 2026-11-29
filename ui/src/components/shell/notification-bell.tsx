import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { BellIcon } from '@primer/octicons-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Popover, PopoverContent, PopoverDescription, PopoverTitle, PopoverTrigger } from '@/components/ui/popover';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Separator } from '@/components/ui/separator';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { HeaderTip } from '@/components/shell/header-tooltip';
import { lowerUnread, setUnread, useUnread } from '@/components/shell/unread';
import { ago, fullDate } from '@/lib/format';
import type { InboxNotification } from '@/lib/types';
import { cn } from '@/lib/utils';

interface Page {
	items: InboxNotification[];
	nextCursor: number | null;
	unreadCount: number;
}

const MONTH = 30 * 24 * 60 * 60 * 1000;
const FAILED = 'Couldn’t update notifications. Try again.';

async function json<T>(res: Response): Promise<T> {
	if (!res.ok) throw new Error(FAILED);
	return (await res.json()) as T;
}

/** Header bell: unread badge, polled every 30 s while visible; popover inbox of the last 30 days. */
export function NotificationBell({ initialUnread }: { initialUnread: number }) {
	const navigate = useNavigate();
	const location = useLocation();
	const unread = useUnread(initialUnread);
	const [open, setOpen] = useState(false);
	const [items, setItems] = useState<InboxNotification[]>([]);
	const [nextCursor, setNextCursor] = useState<number | null>(null);
	const [loading, setLoading] = useState(false);
	const [saving, setSaving] = useState(false);
	const [loaded, setLoaded] = useState(false);
	const [message, setMessage] = useState('');

	// refs so the poll and the write queue always see current values
	const state = useRef({ open, items, loading, saving, revision: 0, pending: 0, disposed: false });
	useEffect(() => {
		state.current.open = open;
		state.current.items = items;
	}, [open, items]);
	const writes = useRef(Promise.resolve());

	// bootstrap refetches (after issue writes, on focus) carry the server's count too
	useEffect(() => {
		setUnread(initialUnread);
	}, [initialUnread]);
	useEffect(() => setOpen(false), [location.pathname, location.search]);

	const load = useCallback(async (before: number | null = null, countOnly = false) => {
		const s = state.current;
		if (s.saving || (s.loading && (before !== null || countOnly))) return;
		const request = ++s.revision;
		s.loading = true;
		setLoading(true);
		try {
			const query = countOnly ? '?count=1' : before ? `?before=${before}` : '';
			const data = await json<Page>(await fetch(`/api/notifications${query}`, { cache: 'no-store' }));
			if (s.disposed || request !== s.revision) return;
			setUnread(data.unreadCount);
			if (!countOnly) {
				const incoming = data.items;
				if (before) {
					const ids = new Set(s.items.map((i) => i.id));
					setItems([...s.items, ...incoming.filter((i) => !ids.has(i.id))]);
					setNextCursor(data.nextCursor);
				} else {
					// keep already loaded older pages while refreshing the newest entries
					const oldest = incoming.at(-1)?.id;
					const cutoff = Date.now() - MONTH;
					const older =
						oldest === undefined
							? []
							: s.items.filter((i) => i.id < oldest && new Date(i.createdAt).getTime() >= cutoff);
					setItems([...incoming, ...older]);
					if (!older.length) setNextCursor(data.nextCursor);
				}
				setLoaded(true);
				setMessage('');
			}
		} catch (err) {
			if (!s.disposed && request === s.revision && !countOnly) setMessage((err as Error).message);
		} finally {
			if (request === s.revision) {
				s.loading = false;
				setLoading(false);
			}
		}
	}, []);

	function markRead(body: { id: number } | { through: number }) {
		const s = state.current;
		++s.revision; // ignore an older poll that could restore a stale unread count
		s.loading = false;
		setLoading(false);
		s.pending++;
		s.saving = true;
		setSaving(true);
		// optimistic: read at once (and the badge drops); put back if the write fails
		const hit = (i: InboxNotification) => ('id' in body ? i.id === body.id : i.id <= body.through);
		const marked = new Set(s.items.filter((i) => hit(i) && !i.readAt).map((i) => i.id));
		const now = new Date().toISOString();
		setItems((list) => list.map((i) => (marked.has(i.id) ? { ...i, readAt: now } : i)));
		const unreadBefore = lowerUnread(marked.size);
		// serialize rapid clicks so their unread counts don't race
		writes.current = writes.current.then(async () => {
			setMessage('');
			try {
				const data = await json<{ unreadCount: number }>(
					await fetch('/api/notifications', {
						method: 'PATCH',
						headers: { 'content-type': 'application/json' },
						body: JSON.stringify(body),
						keepalive: true
					})
				);
				if (s.disposed) return;
				setUnread(data.unreadCount);
			} catch (err) {
				if (s.disposed) return;
				setItems((list) => list.map((i) => (marked.has(i.id) ? { ...i, readAt: null } : i)));
				if (unreadBefore !== undefined) setUnread(unreadBefore);
				setMessage((err as Error).message);
			} finally {
				s.pending--;
				s.saving = s.pending > 0;
				setSaving(s.saving);
			}
		});
	}

	useEffect(() => {
		const s = state.current;
		s.disposed = false;
		const refresh = () => {
			if (document.visibilityState === 'visible') void load(null, !s.open);
		};
		// the daily summary needs a local timezone even when push is off
		void fetch('/api/push/prefs', {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify({ timezone: Intl.DateTimeFormat().resolvedOptions().timeZone })
		}).catch(() => {});
		refresh();
		const timer = setInterval(refresh, 30_000);
		window.addEventListener('focus', refresh);
		document.addEventListener('visibilitychange', refresh);
		return () => {
			s.disposed = true;
			s.revision++;
			clearInterval(timer);
			window.removeEventListener('focus', refresh);
			document.removeEventListener('visibilitychange', refresh);
		};
	}, [load]);

	function onOpenChange(next: boolean) {
		setOpen(next);
		if (next) void load();
	}

	function openItem(e: React.MouseEvent, item: InboxNotification) {
		if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) {
			if (!item.readAt) markRead({ id: item.id });
			return; // let the browser open a new tab
		}
		e.preventDefault();
		if (!item.readAt) markRead({ id: item.id });
		setOpen(false);
		if (/^\/(?!\/)/.test(item.url)) navigate(item.url);
		else window.location.assign(item.url);
	}

	return (
		<Popover open={open} onOpenChange={onOpenChange}>
			<HeaderTip
				label="Notifications"
				render={
					<PopoverTrigger
						render={
							<Button
								variant="ghost"
								size="icon"
								className="relative"
								aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
							/>
						}
					/>
				}
			>
				<BellIcon />
				{unread > 0 && (
					<Badge
						variant="destructive"
						aria-hidden
						className="absolute -top-0.5 -right-0.5 h-4 min-w-4 bg-red-600 px-1 text-[10px] text-white dark:bg-red-600"
					>
						{unread > 99 ? '99+' : unread}
					</Badge>
				)}
			</HeaderTip>
			<PopoverContent align="end" className="w-96 max-w-[calc(100vw-1rem)] gap-0 p-0">
				<div className="flex items-center justify-between gap-2 px-4 py-3">
					<div>
						<PopoverTitle className="text-sm font-semibold">Notifications</PopoverTitle>
						<PopoverDescription className="mt-0.5 text-xs text-muted-foreground">
							Last 30 days · {unread} unread
						</PopoverDescription>
					</div>
					<Button
						variant="link"
						size="xs"
						disabled={!unread || !items.length || saving || loading}
						onClick={() => markRead({ through: items[0]!.id })}
					>
						Mark all as read
					</Button>
				</div>
				<Separator />
				{message && (
					<div role="alert" className="flex items-center justify-between gap-2 px-4 py-3 text-xs text-destructive">
						<span>{message}</span>
						<Button variant="link" size="xs" disabled={loading} onClick={() => load()}>
							Retry
						</Button>
					</div>
				)}
				<ScrollArea className="[&>[data-slot=scroll-area-viewport]]:max-h-[min(65vh,32rem)]" aria-busy={loading}>
					{!loaded && loading ? (
						<div role="status" aria-label="Loading notifications" className="divide-y">
							{Array.from({ length: 4 }, (_, i) => (
								<div key={i} className="flex gap-3 px-4 py-3">
									<Skeleton className="mt-1.5 size-1.5 shrink-0 rounded-full" />
									<div className="flex-1 space-y-2">
										<Skeleton className="h-4 w-3/4" />
										<Skeleton className="h-3 w-full" />
										<Skeleton className="h-3 w-16" />
									</div>
								</div>
							))}
						</div>
					) : loaded && !items.length ? (
						<Empty className="py-10">
							<EmptyHeader>
								<EmptyMedia variant="icon">
									<BellIcon />
								</EmptyMedia>
								<EmptyTitle>You’re all caught up</EmptyTitle>
								<EmptyDescription>Reminders and alerts will appear here, even with push turned off.</EmptyDescription>
							</EmptyHeader>
						</Empty>
					) : (
						<ul className="divide-y">
							{items.map((item) => (
								<li key={item.id}>
									<a
										href={item.url}
										onClick={(e) => openItem(e, item)}
										className={cn(
											'flex gap-3 px-4 py-3 outline-none hover:bg-muted focus-visible:bg-muted',
											!item.readAt && 'bg-blue-50/60 dark:bg-blue-950/20'
										)}
									>
										<span
											className={cn('mt-1.5 size-1.5 shrink-0 rounded-full', item.readAt ? 'bg-transparent' : 'bg-blue-500')}
											aria-label={item.readAt ? 'Read' : 'Unread'}
										/>
										<div className="min-w-0">
											<p className={cn('text-sm break-words', item.readAt ? 'text-muted-foreground' : 'font-medium')}>
												{item.title}
											</p>
											<p className="mt-1 text-xs break-words text-muted-foreground">{item.body}</p>
											<Tooltip>
												<TooltipTrigger
													render={
														<time
															className="mt-1 block w-fit text-[11px] text-muted-foreground/70"
															dateTime={item.createdAt}
														/>
													}
												>
													{ago(item.createdAt)}
												</TooltipTrigger>
												<TooltipContent>{fullDate(item.createdAt)}</TooltipContent>
											</Tooltip>
										</div>
									</a>
								</li>
							))}
						</ul>
					)}
					{nextCursor !== null && (
						<Button
							variant="ghost"
							className="w-full rounded-none text-xs"
							disabled={loading || saving}
							onClick={() => load(nextCursor)}
						>
							{loading ? 'Loading…' : 'Load older notifications'}
						</Button>
					)}
				</ScrollArea>
				<Separator />
				<Button
					variant="ghost"
					size="sm"
					className="w-full justify-center rounded-none rounded-b-lg text-xs text-muted-foreground"
					nativeButton={false}
					render={<Link to="/inbox" />}
				>
					Open inbox
					<Kbd className="ml-1">G</Kbd>
					<Kbd>I</Kbd>
				</Button>
			</PopoverContent>
		</Popover>
	);
}
