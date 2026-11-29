import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { HugeiconsIcon } from '@hugeicons/react';
import { BlockedIcon, StarIcon } from '@primer/octicons-react';
import {
	ArrowDown01Icon,
	ArrowRight01Icon,
	ArrowUp01Icon,
	Cancel01Icon,
	DragDropVerticalIcon,
	Tick02Icon
} from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { AppDot, StatusIcon, TypeIcon } from '@/components/issue-icons';
import { IssueRef } from '@/components/issue-ref';
import { optimisticIssuePatch, reorderToday, setToday } from '@/lib/optimistic';
import { cn } from '@/lib/utils';
import type { Issue, Status } from '@/lib/types';

function IconTip({ tip, children }: { tip: string; children: React.ReactElement }) {
	return (
		<Tooltip>
			<TooltipTrigger render={children} />
			<TooltipContent>{tip}</TooltipContent>
		</Tooltip>
	);
}

/** Today focus list: reorder (drag or ↑/↓), ✓ finish, ✕ remove. */
export function TodayList({ issues, statuses }: { issues: Issue[]; statuses: Status[] }) {
	// optimistic order, reset whenever the server list changes
	const [ordered, setOrdered] = useState(issues);
	const [source, setSource] = useState(issues);
	if (source !== issues) {
		setSource(issues);
		setOrdered(issues);
	}
	const [dragging, setDragging] = useState<number | null>(null);
	const [dropTarget, setDropTarget] = useState<number | null>(null);
	const [announcement, setAnnouncement] = useState('');
	const statusById = useMemo(() => new Map(statuses.map((s) => [s.id, s])), [statuses]);
	const doneStatus =
		statuses.find((s) => s.isClosed && s.name.toLowerCase() === 'done') ?? statuses.find((s) => s.isClosed);

	// all optimistic: the dashboard cache changes at once and rolls back (with a toast) on failure
	function move(id: number, to: number) {
		if (to < 0 || to >= ordered.length) return;
		const from = ordered.findIndex((i) => i.id === id);
		if (from < 0 || from === to) return;
		const next = [...ordered];
		const [issue] = next.splice(from, 1);
		next.splice(to, 0, issue);
		setOrdered(next);
		setAnnouncement(`${issue.title} moved to position ${to + 1}`);
		// a 409 (another device changed the list) rolls back and refetches
		reorderToday(next.map((i) => i.id)).catch(() => setOrdered(issues));
	}

	function run(fn: () => Promise<unknown>, message: string) {
		setAnnouncement(message);
		fn().catch(() => {
			// api() already toasted the error; the caches are rolled back
		});
	}

	const finish = (issue: Issue) =>
		doneStatus &&
		run(() => optimisticIssuePatch([issue.id], { statusId: doneStatus.id }), `${issue.title} completed`);
	const remove = (issue: Issue) => run(() => setToday(issue.id, false), `${issue.title} removed from Today`);

	function endDrag() {
		setDragging(null);
		setDropTarget(null);
	}

	return (
		<Card
			id="today"
			className="mb-6 scroll-mt-16"
			aria-labelledby="today-heading"
		>
			<CardHeader>
				<h1 id="today-heading" className="flex items-center gap-1.5 text-[11px] font-medium tracking-wider text-muted-foreground uppercase tnum">
					Today · {ordered.length}
				</h1>
				<CardDescription className="text-xs">
					Pick 1–3 issues to focus on. Unfinished work stays here until you finish or remove it.
				</CardDescription>
				<CardAction>
					<Button variant="link" size="xs" className="text-muted-foreground" render={<Link to="/" />}>
						Choose issues <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} data-icon="inline-end" />
					</Button>
				</CardAction>
			</CardHeader>
			<CardContent>
				{ordered.length ? (
					<>
						<ol className="divide-y divide-border/60">
							{ordered.map((issue, index) => {
								const st = statusById.get(issue.statusId);
								const hint = issue.nextAction || issue.stopped;
								return (
									<li
										key={issue.id}
										className={cn(
											'flex flex-wrap items-center gap-2 rounded py-2',
											dropTarget === issue.id && 'bg-amber-100/70 dark:bg-amber-900/30',
											dragging === issue.id && 'opacity-50'
										)}
										onDragOver={(e) => {
											if (dragging === null || dragging === issue.id) return;
											e.preventDefault();
											e.dataTransfer.dropEffect = 'move';
											setDropTarget(issue.id);
										}}
										onDrop={(e) => {
											if (dragging === null) return;
											e.preventDefault();
											move(dragging, index);
											endDrag();
										}}
									>
										<IconTip tip="Drag to reorder, or use the up/down buttons">
											<Button
												variant="ghost"
												size="icon-xs"
												className="cursor-grab text-muted-foreground active:cursor-grabbing"
												draggable
												aria-label={`Drag to reorder #${issue.id}`}
												onDragStart={(e) => {
													setDragging(issue.id);
													e.dataTransfer.effectAllowed = 'move';
													e.dataTransfer.setData('text/plain', String(issue.id));
												}}
												onDragEnd={endDrag}
											>
												<HugeiconsIcon icon={DragDropVerticalIcon} strokeWidth={2} />
											</Button>
										</IconTip>
										<span className="w-4 text-xs text-muted-foreground tabular-nums" aria-hidden="true">
											{index + 1}
										</span>
										<IconTip
											tip={
												doneStatus
													? `Mark as ${doneStatus.name}`
													: 'Add a closed status in Settings to complete issues'
											}
										>
											<Button
												variant="outline"
												size="icon-xs"
												className="text-muted-foreground hover:border-green-500 hover:text-green-600"
												disabled={!doneStatus}
												aria-label={`Mark #${issue.id} as ${doneStatus?.name ?? 'done'}`}
												onClick={() => finish(issue)}
											>
												<HugeiconsIcon icon={Tick02Icon} strokeWidth={2} />
											</Button>
										</IconTip>
										<div className="min-w-0 flex-1 basis-36">
											<Link to={`/issues/${issue.id}`} className="break-words hover:underline">
												{issue.title}
											</Link>
											{hint && (
												<Tooltip>
													<TooltipTrigger
														render={<p className="mt-1 line-clamp-2 text-xs break-words text-muted-foreground" />}
													>
														<span className="font-medium">{issue.nextAction ? 'Next:' : 'Stopped:'}</span> {hint}
													</TooltipTrigger>
													<TooltipContent className="whitespace-pre-wrap" align="start">
														{hint}
													</TooltipContent>
												</Tooltip>
											)}
											<div className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
												<span className="inline-flex items-center gap-1">
													<TypeIcon type={issue.type} className="size-3.5" />
													<IssueRef id={issue.id} className="font-normal" />
												</span>
												<span className="inline-flex items-center gap-1">
													<AppDot color={issue.appColor} className="size-1.5" />
													{issue.appName}
												</span>
												<span className="inline-flex items-center gap-1" style={{ color: st?.color }}>
													<StatusIcon status={st} className="size-3.5" />
													{st?.name}
												</span>
												{issue.isBlocked && (
													<span className="inline-flex items-center gap-1 text-red-500">
														<BlockedIcon className="size-3.5" /> blocked
													</span>
												)}
											</div>
										</div>
										<div className="ml-auto flex items-center gap-1">
											<IconTip tip="Move up">
												<Button
													variant="ghost"
													size="icon-sm"
													aria-label={`Move #${issue.id} up`}
													disabled={index === 0}
													onClick={() => move(issue.id, index - 1)}
												>
													<HugeiconsIcon icon={ArrowUp01Icon} strokeWidth={2} />
												</Button>
											</IconTip>
											<IconTip tip="Move down">
												<Button
													variant="ghost"
													size="icon-sm"
													aria-label={`Move #${issue.id} down`}
													disabled={index === ordered.length - 1}
													onClick={() => move(issue.id, index + 1)}
												>
													<HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} />
												</Button>
											</IconTip>
											<IconTip tip="Remove from Today (keeps the issue)">
												<Button
													variant="ghost"
													size="icon-sm"
													className="text-muted-foreground"
													aria-label={`Remove #${issue.id} from Today`}
													onClick={() => remove(issue)}
												>
													<HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
												</Button>
											</IconTip>
										</div>
									</li>
								);
							})}
						</ol>
						<p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
							Drag the handle or use <HugeiconsIcon icon={ArrowUp01Icon} strokeWidth={2} className="size-3" /> /
							<HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} className="size-3" /> to set your order.
						</p>
					</>
				) : (
					<Empty className="gap-3 p-3 md:p-4">
						<EmptyHeader>
							<EmptyMedia variant="icon" className="bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400">
								<StarIcon />
							</EmptyMedia>
							<EmptyTitle>Nothing picked for today</EmptyTitle>
							<EmptyDescription>
								Star an issue in the list, or use the star beside one of the suggestions below.
							</EmptyDescription>
						</EmptyHeader>
					</Empty>
				)}
				<p className="sr-only" role="status">
					{announcement}
				</p>
			</CardContent>
		</Card>
	);
}
