import { getJSON } from '@/lib/api';
import type { SearchIssue } from '@/lib/types';

/** `/api/search`: "#12"/"12" finds that issue, text searches titles, empty lists recently updated ones. */
export async function searchIssues(q: string): Promise<SearchIssue[]> {
	const { issues } = await getJSON<{ issues: SearchIssue[] }>(`/api/search?${new URLSearchParams({ q })}`);
	return issues;
}
