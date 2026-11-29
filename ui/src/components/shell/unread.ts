import { useQuery } from '@tanstack/react-query';
import { queryClient } from '@/lib/query';

export const UNREAD_KEY = ['notifications', 'unread'] as const;

/**
 * Unread notification count shared by the bell, the sidebar and the Inbox page. Seeded from
 * bootstrap; the bell's 30 s poll and every mark-read write it with `setUnread`.
 */
export function useUnread(initial: number) {
	const { data } = useQuery({
		queryKey: UNREAD_KEY,
		queryFn: async () => {
			const res = await fetch('/api/notifications?count=1', { cache: 'no-store' });
			if (!res.ok) throw new Error('Couldn’t load notifications');
			return ((await res.json()) as { unreadCount: number }).unreadCount;
		},
		initialData: initial,
		staleTime: Infinity
	});
	return data;
}

export const setUnread = (n: number) => queryClient.setQueryData(UNREAD_KEY, n);

/** Optimistic mark-read: lowers the count now and returns the previous count (to restore on failure). */
export function lowerUnread(by: number) {
	const before = queryClient.getQueryData<number>(UNREAD_KEY);
	if (before !== undefined && by > 0) setUnread(Math.max(0, before - by));
	return before;
}
