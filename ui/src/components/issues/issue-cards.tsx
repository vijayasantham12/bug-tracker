import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import {
	BlockedIcon,
	CalendarIcon,
	InboxIcon,
	StarFillIcon,
	TasklistIcon,
	type Icon as Octicon
} from '@primer/octicons-react';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { AppDot, PriorityIcon, StatusIcon, TypeIcon } from '@/components/issue-icons';
import { ago, fullDate, SEVERITY_CLASS } from '@/lib/format';
import type { Issue, Status } from '@/lib/types';
import { cn } from '@/lib/utils';
import { IssueContextMenu } from './issue-context-menu';
import { patchIssues, prefetchIssue, toggleToday, type IssueActions } from './row-actions';
import { SwipeRow } from './swipe-row';

const Icon = ({ icon: Glyph }: { icon: Octicon }) => <Glyph className="size-3.5" aria-hidden="true" />;

async function setStatusWithUndo(id: number, from: number, to: number, verb: string) {
	if (!(await patchIssues([id], { statusId: to }))) return;
	toast(`${verb} #${id}`, { action: { label: 'Undo', onClick: () => void patchIssues([id], { statusId: from }) } });
}

/** Phones: cards; swipe right to close (or reopen), left to add to / remove from Today; long-press for more. */
export function IssueCards({
	issues,
	statuses,
	statusById,
	todayIds,
	today,
	fresh,
	actions,
	empty
}: {
	issues: Issue[];
	statuses: Status[];
	statusById: Map<number, Status>;
	todayIds: number[];
	today: string;
	fresh: number[];
	actions: IssueActions;
	empty: ReactNode;
}) {
	const closedStatus = statuses.filter((s) => s.isClosed).sort((a, b) => a.position - b.position)[0];
	const openStatus = statuses.find((s) => s.isDefault && !s.isClosed);

	return (
		<ul className="-mx-4 divide-y divide-border/60 border-b border-border/60 md:hidden">
			{issues.map((issue) => {
				const status = statusById.get(issue.statusId);
				const closed = !!status?.isClosed;
				const starred = todayIds.includes(issue.id);
				return (
					<SwipeRow
						key={issue.id}
						right={
							closed
								? openStatus && {
										label: 'Reopen',
										className: 'bg-blue-600',
										run: () => setStatusWithUndo(issue.id, issue.statusId, openStatus.id, 'Reopened')
									}
								: closedStatus && {
										label: `✓ ${closedStatus.name}`,
										className: 'bg-green-600',
										run: () => setStatusWithUndo(issue.id, issue.statusId, closedStatus.id, 'Closed')
									}
						}
						left={
							closed
								? undefined
								: {
										label: starred ? 'Remove from Today' : '★ Today',
										className: 'bg-amber-500',
										run: () => toggleToday(issue.id, starred)
									}
						}
					>
						<IssueContextMenu
							issue={issue}
							statuses={statuses}
							status={status}
							inToday={starred}
							actions={actions}
							render={<Link to={`/issues/${issue.id}`} onTouchStart={() => prefetchIssue(issue.id)} />}
							className={cn('block px-4 py-2.5', fresh.includes(issue.id) ? 'bg-amber-50 dark:bg-amber-950' : 'bg-background')}
						>
							<span className="flex items-start gap-2">
								<StatusIcon status={status} className="mt-[3px]" />
								<span
									className={cn(
										'min-w-0 flex-1 text-sm leading-snug font-medium break-words',
										closed && 'text-muted-foreground line-through decoration-muted-foreground/40'
									)}
								>
									{issue.title}
								</span>
								{starred && (
									<StarFillIcon aria-label="In Today" className="mt-[3px] size-4 shrink-0 text-amber-500" />
								)}
							</span>
							<span className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 pl-6 text-xs text-muted-foreground">
								<span className="tabular-nums">#{issue.id}</span>
								<TypeIcon type={issue.type} className="size-3.5 opacity-80" />
								{issue.appId === null ? (
									<span className="inline-flex items-center gap-0.5">
										<Icon icon={InboxIcon} />
										Inbox
									</span>
								) : (
									<span className="inline-flex items-center gap-1">
										<AppDot color={issue.appColor} />
										{issue.appName}
									</span>
								)}
								{issue.priority < 2 && <PriorityIcon priority={issue.priority} className="size-3.5" />}
								{issue.isBlocked && !closed && (
									<span className="inline-flex items-center gap-0.5 text-red-500">
										<Icon icon={BlockedIcon} /> blocked
									</span>
								)}
								{issue.type === 'bug' && issue.severity && <span className={SEVERITY_CLASS[issue.severity]}>{issue.severity}</span>}
								{issue.dueDate && (
									<span className={cn('inline-flex items-center gap-0.5', issue.dueDate < today && !closed && 'text-red-500')}>
										<Icon icon={CalendarIcon} /> {issue.dueDate}
									</span>
								)}
								{issue.subtaskCount > 0 && (
									<span
										className={cn(
											'inline-flex items-center gap-0.5',
											issue.subtaskDone === issue.subtaskCount && 'text-green-600 dark:text-green-400'
										)}
									>
										<Icon icon={TasklistIcon} /> {issue.subtaskDone}/{issue.subtaskCount}
									</span>
								)}
								{issue.labels.map((l) => (
									<span key={l} className="rounded border border-border/80 px-1 text-[11px]">
										{l}
									</span>
								))}
								<Tooltip>
									<TooltipTrigger render={<span className="ml-auto" />}>{ago(issue.updatedAt)}</TooltipTrigger>
									<TooltipContent>Updated {fullDate(issue.updatedAt)}</TooltipContent>
								</Tooltip>
							</span>
						</IssueContextMenu>
					</SwipeRow>
				);
			})}
			{!issues.length && <li className="px-4">{empty}</li>}
		</ul>
	);
}
