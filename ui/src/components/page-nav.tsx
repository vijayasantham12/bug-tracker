import type { MouseEvent } from 'react';
import { useNavigate } from 'react-router';
import {
	Pagination,
	PaginationContent,
	PaginationEllipsis,
	PaginationItem,
	PaginationLink,
	PaginationNext,
	PaginationPrevious
} from '@/components/ui/pagination';
import { cn } from '@/lib/utils';

/** Page numbers to show: 1 … 4 5 6 … 20 (always first, last and the current page's neighbours). */
export function pageWindow(page: number, pages: number): (number | 'gap')[] {
	if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
	const near = [page - 1, page, page + 1].filter((n) => n > 1 && n < pages);
	if (page <= 3) near.push(2, 3, 4);
	if (page >= pages - 2) near.push(pages - 3, pages - 2, pages - 1);
	const middle = [...new Set(near)].filter((n) => n > 1 && n < pages).sort((a, b) => a - b);
	const out: (number | 'gap')[] = [1];
	for (const n of middle) {
		const prev = out.at(-1) as number;
		if (n - prev > 1) out.push(n - prev === 2 ? prev + 1 : 'gap');
		out.push(n);
	}
	if (pages - (out.at(-1) as number) > 1) out.push(pages - (out.at(-1) as number) === 2 ? pages - 1 : 'gap');
	out.push(pages);
	return out;
}

/**
 * shadcn Pagination wired to the router: Previous · 1 … 4 5 6 … 20 · Next. Links are real hrefs
 * (middle-click opens a new tab); a plain click navigates in-app and scrolls to the top.
 */
export function PageNav({
	page,
	pages,
	href,
	label = 'Pages',
	previousText,
	nextText,
	className
}: {
	page: number;
	pages: number;
	href: (n: number) => string;
	label?: string;
	previousText?: string;
	nextText?: string;
	className?: string;
}) {
	const navigate = useNavigate();
	if (pages <= 1) return null;
	const current = Math.min(page, pages);
	const go = (n: number) => (e: MouseEvent) => {
		if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
		e.preventDefault();
		navigate(href(n));
		window.scrollTo({ top: 0 });
	};
	const disabled = 'pointer-events-none opacity-40';

	return (
		<Pagination aria-label={label} className={cn('mx-0 w-auto', className)}>
			<PaginationContent>
				<PaginationItem>
					<PaginationPrevious
						text={previousText}
						href={current > 1 ? href(current - 1) : undefined}
						aria-disabled={current <= 1}
						className={cn(current <= 1 && disabled)}
						onClick={current > 1 ? go(current - 1) : undefined}
					/>
				</PaginationItem>
				{pageWindow(current, pages).map((n, i) =>
					n === 'gap' ? (
						<PaginationItem key={`gap-${i}`} className="max-sm:hidden">
							<PaginationEllipsis />
						</PaginationItem>
					) : (
						<PaginationItem key={n} className={cn(n !== current && 'max-sm:hidden')}>
							<PaginationLink
								href={href(n)}
								isActive={n === current}
								aria-label={`Page ${n}`}
								className="tabular-nums"
								onClick={go(n)}
							>
								{n}
							</PaginationLink>
						</PaginationItem>
					)
				)}
				{/* phones show only the current page number, so say how many there are */}
				<PaginationItem className="px-1 text-sm text-muted-foreground tabular-nums sm:hidden">of {pages}</PaginationItem>
				<PaginationItem>
					<PaginationNext
						text={nextText}
						href={current < pages ? href(current + 1) : undefined}
						aria-disabled={current >= pages}
						className={cn(current >= pages && disabled)}
						onClick={current < pages ? go(current + 1) : undefined}
					/>
				</PaginationItem>
			</PaginationContent>
		</Pagination>
	);
}
