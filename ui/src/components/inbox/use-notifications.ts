import { useInfiniteQuery, type InfiniteData } from '@tanstack/react-query';
import { toast } from 'sonner';
import { lowerUnread, setUnread } from '@/components/shell/unread';
import { queryClient } from '@/lib/query';
import type { InboxNotification } from '@/lib/types';

export interface NotificationPage {
	items: InboxNotification[];
	nextCursor: number | null;
	unreadCount: number;
}

export const LIST_KEY = ['notifications', 'list'] as const;

/** Notifications, newest first, paged with `?before=<id>`. */
export function useNotifications() {
	const query = useInfiniteQuery({
		queryKey: LIST_KEY,
		queryFn: async ({ pageParam }): Promise<NotificationPage> => {
			const res = await fetch(`/api/notifications${pageParam ? `?before=${pageParam}` : ''}`, { cache: 'no-store' });
			if (!res.ok) throw new Error('Couldn’t load notifications.');
			const page = (await res.json()) as NotificationPage;
			setUnread(page.unreadCount);
			return page;
		},
		initialPageParam: null as number | null,
		getNextPageParam: (last) => last.nextCursor,
		refetchInterval: 30_000,
		refetchIntervalInBackground: false
	});
	const items = query.data?.pages.flatMap((p) => p.items) ?? [];
	return { ...query, items };
}

/** The issue a notification points at (`/issues/123`), if any. */
export function issueIdOf(n: InboxNotification): number | null {
	const m = /^\/issues\/(\d+)(?:[/?#]|$)/.exec(n.url);
	return m ? Number(m[1]) : null;
}

/** Marks one notification (`{ id }`) or everything up to an id (`{ through }`) read; optimistic. */
export async function markRead(body: { id: number } | { through: number }) {
	const now = new Date().toISOString();
	const hit = (i: InboxNotification) => ('id' in body ? i.id === body.id : i.id <= body.through);
	const before = queryClient.getQueryData<InfiniteData<NotificationPage>>(LIST_KEY);
	const newlyRead =
		before?.pages.reduce((n, p) => n + p.items.filter((i) => hit(i) && !i.readAt).length, 0) ?? 0;
	const unreadBefore = lowerUnread(newlyRead);
	queryClient.setQueryData<InfiniteData<NotificationPage>>(LIST_KEY, (d) =>
		d && {
			...d,
			pages: d.pages.map((p) => ({ ...p, items: p.items.map((i) => (hit(i) && !i.readAt ? { ...i, readAt: now } : i)) }))
		}
	);
	try {
		const res = await fetch('/api/notifications', {
			method: 'PATCH',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(body),
			keepalive: true
		});
		if (!res.ok) throw new Error();
		setUnread(((await res.json()) as { unreadCount: number }).unreadCount);
	} catch {
		queryClient.setQueryData(LIST_KEY, before);
		if (unreadBefore !== undefined) setUnread(unreadBefore);
		toast.error('Couldn’t update notifications. Try again.');
	}
}
