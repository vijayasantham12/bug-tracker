import { Fragment } from 'react';
import { Link, useLocation } from 'react-router';
import {
	Breadcrumb,
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
	BreadcrumbSeparator
} from '@/components/ui/breadcrumb';
import { NAV_LINKS, isActive } from '@/components/shell/nav-links';
import { useCachedIssue, useIssueRouteId } from '@/components/shell/use-cached-issue';
import { nav } from '@/lib/nav';
import type { Milestone } from '@/lib/types';

interface Crumb {
	label: React.ReactNode;
	to?: string;
}

/** Header trail: "Issues › #123 Title", "Milestones › Name", or the section name. Phones show the last crumb only. */
export function HeaderBreadcrumb({ milestones }: { milestones: Milestone[] }) {
	const { pathname, search } = useLocation();
	const issueId = useIssueRouteId();
	const issue = useCachedIssue(issueId)?.issue;
	const milestoneMatch = /^\/milestones\/(\d+)\/?$/.exec(pathname);

	let crumbs: Crumb[];
	if (issueId !== null) {
		crumbs = [
			{ label: 'Issues', to: nav.listUrl },
			{
				label: (
					<>
						<span className="text-muted-foreground tabular-nums">#{issueId}</span>
						{issue && <span className="truncate">{issue.title}</span>}
					</>
				)
			}
		];
	} else if (milestoneMatch) {
		const id = Number(milestoneMatch[1]);
		crumbs = [
			{ label: 'Milestones', to: '/milestones' },
			{ label: milestones.find((m) => m.id === id)?.name ?? `Milestone ${id}` }
		];
	} else if (pathname === '/share') {
		crumbs = [{ label: 'New issue' }];
	} else {
		const params = new URLSearchParams(search);
		crumbs = [{ label: NAV_LINKS.find((l) => isActive(l.href, pathname, params))?.label ?? 'Bugs' }];
	}

	return (
		<Breadcrumb className="min-w-0 flex-1">
			<BreadcrumbList className="flex-nowrap text-[13px]">
				{crumbs.map((c, i) => {
					const last = i === crumbs.length - 1;
					return (
						<Fragment key={i}>
							{last ? (
								<BreadcrumbItem className="min-w-0">
									<BreadcrumbPage className="flex min-w-0 items-center gap-1.5 font-medium">
										{typeof c.label === 'string' ? <span className="truncate">{c.label}</span> : c.label}
									</BreadcrumbPage>
								</BreadcrumbItem>
							) : (
								<>
									<BreadcrumbItem className="shrink-0 max-md:hidden">
										<BreadcrumbLink render={<Link to={c.to ?? '/'} />}>{c.label}</BreadcrumbLink>
									</BreadcrumbItem>
									<BreadcrumbSeparator className="max-md:hidden" />
								</>
							)}
						</Fragment>
					);
				})}
			</BreadcrumbList>
		</Breadcrumb>
	);
}
