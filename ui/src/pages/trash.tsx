import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { HugeiconsIcon } from '@hugeicons/react';
import { TrashIcon } from '@primer/octicons-react';
import { ArrowRight01Icon } from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { PageNav } from '@/components/page-nav';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Markdown } from '@/components/markdown';
import { getJSON } from '@/lib/api';
import { restoreIssues } from '@/lib/optimistic';
import { ago, fullDate } from '@/lib/format';
import type { TrashData, TrashedIssue } from '@/lib/types';

export default function TrashPage() {
	const [params] = useSearchParams();
	const navigate = useNavigate();
	const page = Math.max(1, Number.parseInt(params.get('page') ?? '1') || 1);
	const { data, isPending, isError, error } = useQuery({
		queryKey: ['trash', page],
		queryFn: () => getJSON<TrashData>(`/api/trash?page=${page}`),
		placeholderData: keepPreviousData
	});
	const [busy, setBusy] = useState(false);

	useEffect(() => {
		document.title = 'Trash · Bugs';
	}, []);

	async function restore(id: number) {
		if (busy) return;
		setBusy(true);
		try {
			const { ids } = await restoreIssues([id]);
			toast.success(ids.length > 1 ? `Restored #${id} and ${ids.length - 1} subtask(s)` : `Restored #${id}`, {
				action: { label: 'Open', onClick: () => navigate(`/issues/${id}`) }
			});
		} catch {
			// api() showed the error; the issue stays available to retry
		} finally {
			setBusy(false);
		}
	}

	if (isPending) return <TrashSkeleton />;
	if (isError) return <p className="py-10 text-center text-sm text-destructive">{error.message}</p>;

	const pageHref = (p: number) => (p > 1 ? `/trash?page=${p}` : '/trash');

	return (
		<div>
			<div className="mb-4">
				<h1 className="flex items-center gap-1.5 text-lg font-semibold">
					<TrashIcon className="size-5 text-muted-foreground" />
					Trash
					<span className="text-sm font-normal text-muted-foreground">· {data.total}</span>
				</h1>
				<p className="mt-1 text-sm text-muted-foreground">
					Restore issues within {data.retentionDays} days, including their history, attachments, links, and resume
					notes. After that, they are permanently deleted. Restoring a parent also restores subtasks moved with it.
				</p>
			</div>

			{data.issues.length ? (
				<ul className="divide-y rounded-lg border" aria-busy={busy}>
					{data.issues.map((issue) => (
						<TrashRow key={issue.id} issue={issue} busy={busy} onRestore={restore} />
					))}
				</ul>
			) : (
				<Empty className="border">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<TrashIcon />
						</EmptyMedia>
						<EmptyTitle>{data.total ? 'No issues on this page' : 'Trash is empty'}</EmptyTitle>
						<EmptyDescription>
							{data.total
								? 'This page is past the end of the list.'
								: `Issues you move to Trash stay recoverable here for ${data.retentionDays} days.`}
						</EmptyDescription>
					</EmptyHeader>
					<EmptyContent>
						{data.total > 0 ? (
							<Button variant="outline" size="sm" render={<Link to="/trash" />} nativeButton={false}>
								Back to the first page
							</Button>
						) : (
							<Button variant="outline" size="sm" render={<Link to="/" />} nativeButton={false}>
								Back to issues
							</Button>
						)}
					</EmptyContent>
				</Empty>
			)}

			<PageNav
				page={data.page}
				pages={Math.max(data.page, Math.ceil(data.total / data.pageSize))}
				href={pageHref}
				label="Trash pages"
				previousText="Newer"
				nextText="Older"
				className="mt-4 justify-start"
			/>
		</div>
	);
}

function TrashRow({
	issue,
	busy,
	onRestore
}: {
	issue: TrashedIssue;
	busy: boolean;
	onRestore: (id: number) => void;
}) {
	return (
		<li id={`issue-${issue.id}`} className="scroll-mt-4 p-3">
			<div className="flex flex-wrap items-center gap-2">
				<span className="text-xs text-muted-foreground">#{issue.id}</span>
				<span className="min-w-0 flex-1 font-medium break-words">{issue.title}</span>
				<Button
					variant="outline"
					size="sm"
					disabled={busy || issue.trashedParentId !== null}
					onClick={() => onRestore(issue.id)}
				>
					Restore
				</Button>
			</div>
			<p className="mt-1 text-xs text-muted-foreground">
				{issue.appName} · Deleted{' '}
				<Tooltip>
					<TooltipTrigger render={<span />}>{ago(issue.deletedAt)}</TooltipTrigger>
					<TooltipContent>{fullDate(issue.deletedAt)}</TooltipContent>
				</Tooltip>{' '}
				· Recover before {fullDate(issue.expiresAt)}
			</p>
			{issue.trashedParentId !== null && (
				<p className="mt-1 text-xs text-amber-700 dark:text-amber-400">
					<Button
						variant="link"
						size="xs"
						className="h-auto p-0 text-xs text-inherit underline"
						disabled={busy}
						onClick={() => onRestore(issue.trashedParentId!)}
					>
						Restore parent #{issue.trashedParentId}
					</Button>{' '}
					first.{' '}
					{issue.deletedWithParent === issue.trashedParentId
						? 'This subtask will return with it.'
						: 'Then you can restore this subtask.'}
				</p>
			)}
			{(issue.description || issue.stopped || issue.nextAction) && (
				<Collapsible className="mt-2 text-sm">
					<CollapsibleTrigger
						render={
							<Button variant="link" size="xs" className="h-auto gap-1 p-0 text-xs text-muted-foreground" />
						}
					>
						<HugeiconsIcon
							icon={ArrowRight01Icon}
							strokeWidth={2}
							className="transition-transform [[data-panel-open]>&]:rotate-90"
						/>
						Preview notes
					</CollapsibleTrigger>
					<CollapsibleContent>
						<div className="mt-2 space-y-3 rounded-md bg-muted/50 p-3">
							{issue.stopped && (
								<div>
									<p className="mb-1 text-xs font-medium text-muted-foreground">Where I stopped</p>
									<p className="break-words whitespace-pre-wrap">{issue.stopped}</p>
								</div>
							)}
							{issue.nextAction && (
								<div>
									<p className="mb-1 text-xs font-medium text-muted-foreground">Next action</p>
									<p className="break-words whitespace-pre-wrap">{issue.nextAction}</p>
								</div>
							)}
							{issue.description && <Markdown source={issue.description} />}
						</div>
					</CollapsibleContent>
				</Collapsible>
			)}
		</li>
	);
}

function TrashSkeleton() {
	return (
		<div aria-busy="true" aria-label="Loading">
			<div className="mb-4 space-y-2">
				<Skeleton className="h-6 w-32" />
				<Skeleton className="h-4 w-full max-w-2xl" />
				<Skeleton className="h-4 w-2/3 max-w-xl" />
			</div>
			<div className="divide-y rounded-lg border">
				{Array.from({ length: 5 }, (_, i) => (
					<div key={i} className="space-y-2 p-3">
						<div className="flex items-center gap-2">
							<Skeleton className="h-4 w-8" />
							<Skeleton className="h-4 flex-1" style={{ maxWidth: `${45 + ((i * 13) % 30)}%` }} />
							<Skeleton className="ml-auto h-7 w-18" />
						</div>
						<Skeleton className="h-3 w-64 max-w-full" />
					</div>
				))}
			</div>
		</div>
	);
}
