import { useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Add01Icon } from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import { Command, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Progress } from '@/components/ui/progress';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { IssueRef as IssueRefLink } from '@/components/issue-ref';
import { StatusIcon } from '@/components/issue-icons';
import { cn } from '@/lib/utils';
import type { Issue, IssueRef, Status } from '@/lib/types';
import { useReportDirty } from './hooks';
import { createSubIssue, patchIssue } from './mutations';

/** Status glyph that opens a status picker for that sub-issue. */
function SubStatus({ sub, statuses }: { sub: IssueRef; statuses: Status[] }) {
	const [open, setOpen] = useState(false);
	const status = statuses.find((s) => s.id === sub.statusId);
	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger
				render={
					<Button variant="ghost" size="icon-xs" className="shrink-0" aria-label={`Status of #${sub.id}: ${status?.name ?? ''}`} />
				}
			>
				<StatusIcon status={status} className="size-3.5" />
			</PopoverTrigger>
			<PopoverContent align="start" className="w-52 p-0">
				<Command loop>
					<CommandInput placeholder="Status…" aria-label="Status" />
					<CommandList>
						<CommandGroup>
							{statuses.map((s) => (
								<CommandItem
									key={s.id}
									value={s.name}
									data-checked={s.id === sub.statusId}
									className="text-[13px]"
									onSelect={() => {
										setOpen(false);
										if (s.id !== sub.statusId) patchIssue(sub.id, { statusId: s.id }).catch(() => {});
									}}
								>
									<StatusIcon status={s} className="size-3.5" />
									{s.name}
								</CommandItem>
							))}
						</CommandGroup>
					</CommandList>
				</Command>
			</PopoverContent>
		</Popover>
	);
}

/** Sub-issues: progress, one row each (status changeable in place) and an inline "add" input. */
export function Subtasks({
	issue,
	subtasks,
	statuses,
	adding,
	setAdding
}: {
	issue: Issue;
	subtasks: IssueRef[];
	statuses: Status[];
	adding: boolean;
	setAdding: (adding: boolean) => void;
}) {
	const [title, setTitle] = useState('');
	useReportDirty('subtask', !!title.trim());
	// a sub-issue can't have sub-issues of its own
	if (issue.parentId || (!subtasks.length && !adding)) return null;
	const done = subtasks.filter((t) => t.isClosed).length;

	async function add() {
		const next = title.trim();
		if (!next) return;
		// clear right away so you can keep adding; put it back if the post fails
		setTitle('');
		await createSubIssue(issue, next).catch(() => setTitle((cur) => (cur.trim() ? cur : next)));
	}

	return (
		<section aria-label="Sub-issues">
			<div className="mb-1.5 flex items-center gap-2.5">
				<h2 className="text-sm font-medium">Sub-issues</h2>
				{subtasks.length > 0 && (
					<Tooltip>
						<TooltipTrigger
							render={
								<span className="flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
									<Progress
										value={(done / subtasks.length) * 100}
										className="w-14 gap-0 [&_[data-slot=progress-indicator]]:bg-green-500 [&_[data-slot=progress-track]]:h-1"
										aria-label="Sub-issues done"
									/>
									{done}/{subtasks.length}
								</span>
							}
						/>
						<TooltipContent>
							{done} of {subtasks.length} done
						</TooltipContent>
					</Tooltip>
				)}
			</div>
			<ul className="-mx-1.5">
				{subtasks.map((t) => (
					<li
						key={t.id}
						className="flex h-8 items-center gap-1.5 rounded-md px-1.5 text-[13px] transition-colors duration-150 hover:bg-muted/60"
					>
						<SubStatus sub={t} statuses={statuses} />
						<IssueRefLink
							id={t.id}
							className={cn(
								'flex min-w-0 flex-1 items-baseline gap-2 font-normal hover:no-underline',
								t.isClosed && 'text-muted-foreground'
							)}
						>
							<span className="shrink-0 text-xs text-muted-foreground tabular-nums">#{t.id}</span>
							<span className={cn('truncate', t.isClosed && 'line-through decoration-muted-foreground/40')}>{t.title}</span>
						</IssueRefLink>
					</li>
				))}
			</ul>
			{adding ? (
				<form
					className="mt-1 flex items-center gap-2"
					onSubmit={(e) => {
						e.preventDefault();
						void add();
					}}
				>
					<Input
						autoFocus
						value={title}
						onChange={(e) => setTitle(e.currentTarget.value)}
						onKeyDown={(e) => {
							if (e.key === 'Escape') {
								e.stopPropagation();
								setAdding(false);
							}
						}}
						onBlur={() => !title.trim() && setAdding(false)}
						placeholder="Sub-issue title — Enter adds, Esc closes"
						aria-label="New sub-issue title"
						className="h-8 min-w-0 flex-1 text-[13px]"
					/>
					<Button type="submit" size="sm" disabled={!title.trim()}>
						Add
					</Button>
				</form>
			) : (
				<Button
					variant="ghost"
					size="sm"
					className="-ml-2 mt-0.5 font-normal text-muted-foreground"
					onClick={() => setAdding(true)}
				>
					<HugeiconsIcon icon={Add01Icon} strokeWidth={2} /> Add sub-issue
				</Button>
			)}
		</section>
	);
}
