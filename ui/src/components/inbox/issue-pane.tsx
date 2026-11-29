import { useQuery } from '@tanstack/react-query';
import { HugeiconsIcon } from '@hugeicons/react';
import { BellIcon, SearchIcon } from '@primer/octicons-react';
import { ArrowUpRight01Icon } from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Kbd } from '@/components/ui/kbd';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Skeleton } from '@/components/ui/skeleton';
import { IssueView } from '@/components/issue/issue-view';
import { ApiError } from '@/lib/api';
import { issueQuery } from '@/lib/optimistic';
import type { InboxNotification } from '@/lib/types';
import { issueIdOf } from './use-notifications';

/** Right pane: the selected notification's issue, or an empty state. */
export function IssuePane({ item, onClose }: { item: InboxNotification | null; onClose: () => void }) {
	if (!item)
		return (
			<Empty className="h-full">
				<EmptyHeader>
					<EmptyMedia variant="icon">
						<BellIcon />
					</EmptyMedia>
					<EmptyTitle>No notification selected</EmptyTitle>
					<EmptyDescription>
						Move with <Kbd>J</Kbd> <Kbd>K</Kbd>, open with <Kbd>↵</Kbd>, mark read with <Kbd>E</Kbd>.
					</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	const id = issueIdOf(item);
	if (id === null)
		return (
			<Empty className="h-full">
				<EmptyHeader>
					<EmptyTitle>{item.title}</EmptyTitle>
					{item.body && <EmptyDescription>{item.body}</EmptyDescription>}
				</EmptyHeader>
				<EmptyContent>
					<Button variant="outline" size="sm" nativeButton={false} render={<a href={item.url} />}>
						Open <HugeiconsIcon icon={ArrowUpRight01Icon} strokeWidth={2} data-icon="inline-end" />
					</Button>
				</EmptyContent>
			</Empty>
		);
	return <IssueDetailPane key={id} id={id} onClose={onClose} />;
}

function IssueDetailPane({ id, onClose }: { id: number; onClose: () => void }) {
	const { data, error } = useQuery({
		...issueQuery(id),
		retry: false
	});
	if (error) {
		const missing = error instanceof ApiError && error.status === 404;
		return (
			<Empty className="h-full">
				<EmptyHeader>
					<EmptyMedia variant="icon">
						<SearchIcon />
					</EmptyMedia>
					<EmptyTitle>{missing ? 'Issue not found' : 'Could not load the issue'}</EmptyTitle>
					<EmptyDescription>{missing ? `#${id} doesn’t exist or is in the Trash.` : error.message}</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	}
	if (!data)
		return (
			<div className="space-y-3 p-6" aria-busy="true" aria-label="Loading issue">
				<Skeleton className="h-4 w-20" />
				<Skeleton className="h-7 w-3/4" />
				<Skeleton className="h-40 w-full" />
			</div>
		);
	return (
		<ScrollArea className="h-full">
			<IssueView detail={data} onClose={onClose} />
		</ScrollArea>
	);
}
