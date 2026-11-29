import { useState } from 'react';
import { Link } from 'react-router';
import { HugeiconsIcon } from '@hugeicons/react';
import { CheckCircleIcon, GoalIcon, MilestoneIcon } from '@primer/octicons-react';
import { ArrowRight01Icon } from '@hugeicons/core-free-icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { AppDot, StatusIcon } from '@/components/issue-icons';
import { IssueRef } from '@/components/issue-ref';
import { Markdown } from '@/components/markdown';
import { useBootstrap } from '@/hooks/use-bootstrap';
import { api } from '@/lib/api';
import { hillPhase } from '@/lib/hill';
import { MILESTONE_WARN_DAYS, milestoneAge } from '@/lib/milestones';
import { useUnsavedGuard } from '@/lib/unsaved';
import { cn } from '@/lib/utils';
import type { Issue, Milestone, ScopeProgress } from '@/lib/types';
import { FinishMilestoneDialog } from './finish-dialog';

const refresh = (id: number) => [['milestone', id], ['bootstrap']];

/** Title, app, progress, age (flagged past 3 weeks), and Finish / Reopen. */
export function MilestoneHeader({ milestone }: { milestone: Milestone }) {
	const { apps } = useBootstrap();
	const app = apps.find((a) => a.id === milestone.appId);
	const [finishing, setFinishing] = useState(false);
	const closed = milestone.totalCount - milestone.openCount;
	const age = milestoneAge(milestone);

	return (
		<div className="mt-3 mb-5 flex flex-wrap items-start justify-between gap-3">
			<div className="min-w-0">
				{app && (
					<p className="mb-1 flex items-center gap-1.5 text-xs text-muted-foreground">
						<AppDot color={app.color} />
						{app.name}
					</p>
				)}
				<div className="flex flex-wrap items-center gap-2">
					<h1 className="flex items-center gap-1.5 text-xl font-semibold">
						<MilestoneIcon className="size-5 text-muted-foreground" />
						{milestone.name}
					</h1>
					{milestone.done && (
						<Badge variant="outline" className="text-green-600">
							Completed
						</Badge>
					)}
				</div>
				<p className="mt-1 text-sm text-muted-foreground">
					{closed}/{milestone.totalCount} issues closed
					{milestone.dueDate && ` · Due ${milestone.dueDate}`}
					{' · '}
					{age.overdue ? (
						<Tooltip>
							<TooltipTrigger
								render={<span className="font-medium text-amber-700 underline decoration-dotted dark:text-amber-400" />}
							>
								{age.text}
							</TooltipTrigger>
							<TooltipContent className="max-w-64">
								A module should finish in 1–3 weeks. Past {MILESTONE_WARN_DAYS} days it’s usually too big: finish
								what makes “done when” true and move the rest to a v2.
							</TooltipContent>
						</Tooltip>
					) : (
						age.text
					)}
				</p>
			</div>
			<div className="flex flex-wrap gap-2">
				{milestone.done ? (
					<Button
						variant="outline"
						onClick={() =>
							api('PATCH', `/api/milestones/${milestone.id}`, { done: false }, { invalidate: 'all' }).catch(() => {})
						}
					>
						Reopen
					</Button>
				) : (
					<Button variant="outline" onClick={() => setFinishing(true)}>
						<CheckCircleIcon data-icon="inline-start" />
						Finish milestone
					</Button>
				)}
				<Button variant="outline" render={<Link to={`/?ms=${milestone.id}&status=all`} />}>
					View issues <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} data-icon="inline-end" />
				</Button>
			</div>
			<FinishMilestoneDialog milestone={milestone} open={finishing} onOpenChange={setFinishing} />
		</div>
	);
}

/** The finish line: the description, whose first line is the one "done when" sentence. */
export function DoneWhenCard({ milestone }: { milestone: Milestone }) {
	const [draft, setDraft] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const editing = draft !== null;
	const dirty = editing && draft !== milestone.description;
	useUnsavedGuard(dirty && !saving, 'Your “done when” has unsaved changes. Leave anyway?');

	async function save() {
		if (draft === null || saving) return;
		setSaving(true);
		try {
			await api('PATCH', `/api/milestones/${milestone.id}`, { description: draft }, { invalidate: refresh(milestone.id) });
			setDraft(null);
		} catch {
			// api() toasted; keep the draft
		} finally {
			setSaving(false);
		}
	}

	return (
		<Card className="mb-6" aria-label="Done when">
			<CardHeader>
				<CardTitle className="flex items-center gap-1.5">
					<GoalIcon className="size-4 text-muted-foreground" />
					Done when
				</CardTitle>
				<CardDescription className="text-xs">
					One sentence on what “v1 done” means. Anything not needed for it goes to a later milestone.
				</CardDescription>
				{!editing && (
					<CardAction>
						<Button variant="ghost" size="sm" onClick={() => setDraft(milestone.description)}>
							{milestone.description.trim() ? 'Edit' : 'Write it'}
						</Button>
					</CardAction>
				)}
			</CardHeader>
			<CardContent>
				{editing ? (
					<form
						className="space-y-2"
						onSubmit={(e) => {
							e.preventDefault();
							void save();
						}}
					>
						<Textarea
							autoFocus
							rows={4}
							value={draft}
							maxLength={20000}
							disabled={saving}
							aria-label="Done when"
							placeholder={'I can push a repo, see it build live, and open a URL.\n\nNotes, links and “later” ideas below the first line.'}
							onChange={(e) => setDraft(e.target.value)}
							onKeyDown={(e) => {
								if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) void save();
								if (e.key === 'Escape') setDraft(null);
							}}
						/>
						<div className="flex gap-2">
							<Button type="submit" size="sm" disabled={saving || !dirty}>
								{saving ? 'Saving…' : 'Save'}
							</Button>
							<Button type="button" variant="ghost" size="sm" disabled={saving} onClick={() => setDraft(null)}>
								Cancel
							</Button>
						</div>
					</form>
				) : milestone.description.trim() ? (
					<Markdown source={milestone.description} />
				) : (
					<button
						type="button"
						className="w-full rounded-lg border border-dashed p-3 text-left text-sm text-muted-foreground hover:bg-muted/50"
						onClick={() => setDraft('')}
					>
						What has to be true for this milestone to be done? Write it in one sentence.
					</button>
				)}
			</CardContent>
		</Card>
	);
}

/** Each piece's closed/total and its issues; issues without a piece are listed last to sort. */
export function PiecesCard({ milestone, issues }: { milestone: Milestone; issues: Issue[] }) {
	const pieces = milestone.scopes;
	const unsorted = issues.filter((i) => i.scopeId === null || !pieces.some((p) => p.id === i.scopeId));
	return (
		<Card className="mb-6" aria-label="Pieces and issues">
			<CardHeader>
				<CardTitle>Pieces & issues</CardTitle>
				<CardDescription className="text-xs">
					{pieces.length
						? 'How much of each piece is done. The Hill Chart above is how well you understand it.'
						: 'Add pieces of work to the Hill Chart above, then sort issues into them.'}
				</CardDescription>
			</CardHeader>
			<CardContent className="space-y-5">
				{pieces.map((p) => (
					<PieceGroup
						key={p.id}
						piece={p}
						issues={issues.filter((i) => i.scopeId === p.id)}
						pieces={pieces}
						milestoneId={milestone.id}
					/>
				))}
				{(unsorted.length > 0 || !pieces.length) && (
					<section aria-label="Issues without a piece">
						<h3 className="mb-1.5 flex items-center gap-2 text-sm font-medium">
							{pieces.length ? 'Unsorted' : 'Issues'}
							<span className="text-xs font-normal text-muted-foreground">
								{unsorted.length}
								{pieces.length > 0 && unsorted.length > 0 && ' · pick a piece for each'}
							</span>
						</h3>
						{unsorted.length ? (
							<IssueLines issues={unsorted} pieces={pieces} milestoneId={milestone.id} />
						) : (
							<p className="text-sm text-muted-foreground">
								No issues yet. Use <code>^{milestone.name.replace(/\s+/g, '-')}</code> in quick add, or set the
								milestone on an issue.
							</p>
						)}
					</section>
				)}
			</CardContent>
		</Card>
	);
}

function PieceGroup({
	piece,
	issues,
	pieces,
	milestoneId
}: {
	piece: ScopeProgress;
	issues: Issue[];
	pieces: ScopeProgress[];
	milestoneId: number;
}) {
	const closed = piece.totalCount - piece.openCount;
	const complete = piece.totalCount > 0 && piece.openCount === 0;
	return (
		<section aria-label={piece.name}>
			<div className="mb-1.5 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2">
				<span className="size-2.5 rounded-full" style={{ background: piece.color }} />
				<h3 className="truncate text-sm font-medium">{piece.name}</h3>
				<span className="text-xs text-muted-foreground tabular-nums">
					{complete && '✓ '}
					{closed}/{piece.totalCount}
				</span>
				<Progress
					value={piece.totalCount ? (closed / piece.totalCount) * 100 : 0}
					aria-label={`${piece.name}: ${closed} of ${piece.totalCount} closed`}
					style={{ ['--piece-color' as string]: piece.color }}
					className="col-span-3 mt-1.5 **:data-[slot=progress-indicator]:bg-(--piece-color) **:data-[slot=progress-track]:h-1.5"
				/>
				<p className="col-span-3 mt-1 text-xs text-muted-foreground">
					{hillPhase(piece.position)}
					{piece.totalCount === 0 && ' · no issues yet'}
				</p>
			</div>
			{issues.length > 0 && <IssueLines issues={issues} pieces={pieces} milestoneId={milestoneId} />}
		</section>
	);
}

const NO_PIECE = 'none';

function IssueLines({ issues, pieces, milestoneId }: { issues: Issue[]; pieces: ScopeProgress[]; milestoneId: number }) {
	const { statuses } = useBootstrap();
	const items = [
		{ value: NO_PIECE, label: 'No piece', color: '' },
		...pieces.map((p) => ({ value: String(p.id), label: p.name, color: p.color }))
	];
	return (
		<ul className="divide-y rounded-lg border">
			{issues.map((issue) => {
				const status = statuses.find((s) => s.id === issue.statusId);
				const closed = !!status?.isClosed;
				const piece = pieces.find((p) => p.id === issue.scopeId);
				return (
					<li key={issue.id} className="flex items-center gap-2 px-2.5 py-1.5 text-sm">
						<StatusIcon status={status} className="size-3.5 shrink-0" />
						<IssueRef id={issue.id} className="shrink-0 text-xs text-muted-foreground tabular-nums" />
						<Link
							to={`/issues/${issue.id}`}
							className={cn('min-w-0 flex-1 truncate hover:underline', closed && 'text-muted-foreground line-through')}
						>
							{issue.title}
						</Link>
						{pieces.length > 0 && (
							<Select
								items={items}
								value={issue.scopeId === null ? NO_PIECE : String(issue.scopeId)}
								onValueChange={(v) =>
									api(
										'PATCH',
										`/api/issues/${issue.id}`,
										{ scopeId: !v || v === NO_PIECE ? null : Number(v) },
										{ invalidate: [...refresh(milestoneId), ['issue', issue.id]] }
									).catch(() => {})
								}
							>
								<SelectTrigger
									size="sm"
									className="h-7 w-40 max-w-[40%] shrink-0 gap-1.5 text-xs"
									aria-label={`Piece of #${issue.id}`}
									title={piece?.name}
								>
									{piece && <span className="size-2 shrink-0 rounded-full" style={{ background: piece.color }} />}
									{/* long piece names end in "…" instead of being cut off */}
									<SelectValue className="block! min-w-0 flex-1 truncate" />
								</SelectTrigger>
								{/* sized to the names, not the narrow trigger */}
								<SelectContent alignItemWithTrigger={false} align="end" className="w-auto max-w-80 min-w-48">
									{items.map((p) => (
										<SelectItem
											key={p.value}
											value={p.value}
											title={p.label}
											className="[&>:first-child]:min-w-0 [&>:first-child]:shrink"
										>
											<span
												className={cn('size-2 shrink-0 rounded-full', !p.color && 'invisible')}
												style={{ background: p.color || undefined }}
											/>
											<span className="min-w-0 truncate">{p.label}</span>
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						)}
					</li>
				);
			})}
		</ul>
	);
}
