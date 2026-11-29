import { PageNav } from '@/components/page-nav';

/** "1–100 of 420" on the left, shadcn pagination on the right. */
export function ListPagination({
	page,
	pages,
	pageUrl,
	count
}: {
	page: number;
	pages: number;
	pageUrl: (n: number) => string;
	count: string;
}) {
	if (pages <= 1) return null;
	return (
		<div className="mt-3 flex items-center justify-between gap-2">
			<span className="text-xs text-muted-foreground tabular-nums max-sm:hidden">{count}</span>
			<PageNav page={page} pages={pages} href={pageUrl} label="Issue pages" className="max-sm:mx-auto" />
		</div>
	);
}
