import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { Badge } from '@/components/ui/badge';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import { Skeleton } from '@/components/ui/skeleton';
import { AppDot, PriorityIcon, StatusIcon, TypeIcon } from '@/components/issue-icons';
import { useBootstrap } from '@/hooks/use-bootstrap';
import { issueQuery } from '@/lib/optimistic';
import { cn } from '@/lib/utils';

/** A `#123` link that previews the issue (status, title, app, priority, labels) on hover. */
export function IssueRef({
	id,
	className,
	children
}: {
	id: number;
	className?: string;
	/** Link text; defaults to `#id`. */
	children?: React.ReactNode;
}) {
	return (
		<HoverCard>
			<HoverCardTrigger
				delay={350}
				render={<Link to={`/issues/${id}`} className={cn('font-medium hover:underline', className)} />}
			>
				{children ?? `#${id}`}
			</HoverCardTrigger>
			<HoverCardContent className="w-80" align="start">
				<IssuePreview id={id} />
			</HoverCardContent>
		</HoverCard>
	);
}

function IssuePreview({ id }: { id: number }) {
	const { statuses } = useBootstrap();
	// same cache entry as the issue page, so opening it afterwards is instant
	const { data, error } = useQuery({
		...issueQuery(id),
		retry: false
	});
	if (error) return <p className="text-sm text-muted-foreground">#{id} is not available.</p>;
	if (!data)
		return (
			<div className="space-y-2">
				<Skeleton className="h-4 w-20" />
				<Skeleton className="h-5 w-full" />
				<Skeleton className="h-4 w-1/2" />
			</div>
		);
	const { issue } = data;
	const status = statuses.find((s) => s.id === issue.statusId);
	return (
		<div className="space-y-2 text-sm">
			<div className="flex items-center gap-2 text-xs text-muted-foreground">
				<TypeIcon type={issue.type} />
				<span className="tabular-nums">#{issue.id}</span>
				{issue.appName && (
					<span className="inline-flex items-center gap-1">
						<AppDot color={issue.appColor} />
						{issue.appName}
					</span>
				)}
			</div>
			<p className="font-medium leading-snug">{issue.title}</p>
			<div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
				<span className="inline-flex items-center gap-1">
					<StatusIcon status={status} />
					{status?.name}
				</span>
				<span className="inline-flex items-center gap-1">
					<PriorityIcon priority={issue.priority} />P{issue.priority}
				</span>
				{issue.milestoneName && <span>· {issue.milestoneName}</span>}
				{issue.dueDate && <span>· due {issue.dueDate}</span>}
			</div>
			{issue.labels.length > 0 && (
				<div className="flex flex-wrap gap-1">
					{issue.labels.map((l) => (
						<Badge key={l} variant="secondary">
							{l}
						</Badge>
					))}
				</div>
			)}
		</div>
	);
}
