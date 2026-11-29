import { useQuery } from '@tanstack/react-query';
import { Link, useParams } from 'react-router';
import { HugeiconsIcon } from '@hugeicons/react';
import { Search01Icon } from '@hugeicons/core-free-icons';
import { buttonVariants } from '@/components/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { IssueView } from '@/components/issue/issue-view';
import { ApiError } from '@/lib/api';
import { issueQuery } from '@/lib/optimistic';
import { nav } from '@/lib/nav';

export default function IssuePage() {
	const param = useParams().id ?? '';
	const id = Number(param);
	const valid = Number.isInteger(id) && id > 0;
	const { data, error, isPending } = useQuery({
		...issueQuery(id),
		enabled: valid
	});

	if (data) return <IssueView key={id} detail={data} />;

	if (valid && isPending)
		return (
			<div className="mx-auto w-full max-w-6xl px-4 pt-3 pb-16 md:px-8" aria-busy="true" aria-label="Loading issue">
				<Skeleton className="h-8 w-40" />
				{/* same layout as IssueView, so nothing jumps when it loads */}
				<div className="@container mt-6">
					<div className="grid gap-x-10 @3xl:grid-cols-[minmax(0,1fr)_15rem]">
						<div className="mx-auto w-full max-w-[780px] space-y-4">
							<Skeleton className="h-8 w-3/4" />
							<div className="flex gap-1.5 @3xl:hidden">
								{Array.from({ length: 5 }, (_, i) => (
									<Skeleton key={i} className="h-7 w-20 rounded-full" />
								))}
							</div>
							<Skeleton className="h-4 w-full" />
							<Skeleton className="h-4 w-5/6" />
							<Skeleton className="h-4 w-2/3" />
						</div>
						<div className="space-y-2 border-l border-border/60 pl-5 @max-3xl:hidden">
							{Array.from({ length: 10 }, (_, i) => (
								<Skeleton key={i} className="h-7 w-full" />
							))}
						</div>
					</div>
				</div>
			</div>
		);

	const missing = !valid || (error instanceof ApiError && error.status === 404);
	return (
		<Empty className="mt-12">
			<EmptyHeader>
				<EmptyMedia variant="icon">
					<HugeiconsIcon icon={Search01Icon} strokeWidth={2} />
				</EmptyMedia>
				<EmptyTitle>{missing ? 'Issue not found' : 'Could not load the issue'}</EmptyTitle>
				<EmptyDescription>
					{missing ? `#${param} doesn’t exist or is in the Trash.` : error?.message}
				</EmptyDescription>
			</EmptyHeader>
			<EmptyContent className="flex-row justify-center">
				<Link to={nav.listUrl} className={buttonVariants({ variant: 'outline' })}>
					Back to issues
				</Link>
				{missing && (
					<Link to="/trash" className={buttonVariants({ variant: 'ghost' })}>
						Open Trash
					</Link>
				)}
			</EmptyContent>
		</Empty>
	);
}
