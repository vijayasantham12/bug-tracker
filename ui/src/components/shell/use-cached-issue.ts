import { useQuery } from '@tanstack/react-query';
import { useLocation } from 'react-router';
import { getJSON } from '@/lib/api';
import type { IssueDetail } from '@/lib/types';

/** Issue id of the current /issues/:id route, or null. */
export function useIssueRouteId() {
	const m = /^\/issues\/(\d+)\/?$/.exec(useLocation().pathname);
	return m ? Number(m[1]) : null;
}

/** The issue page's cached detail, without fetching it here (the page does). */
export function useCachedIssue(id: number | null) {
	const { data } = useQuery({
		queryKey: ['issue', id],
		queryFn: () => getJSON<IssueDetail>(`/api/issues/${id}`),
		enabled: false
	});
	return id === null ? undefined : data;
}
