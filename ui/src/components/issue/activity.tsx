import { useMemo, useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { CopyIcon, TrashIcon } from '@primer/octicons-react';
import { ArrowDown01Icon, ArrowRight01Icon, MoreHorizontalIcon } from '@hugeicons/core-free-icons';
import { toast } from 'sonner';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Markdown } from '@/components/markdown';
import { deleteComment } from '@/lib/optimistic';
import type { Issue, IssueEvent, Status, User } from '@/lib/types';
import { ConfirmAction } from './confirm-action';
import { EventIcon } from './event-icon';
import { TextWithRefs } from './text-with-refs';
import { When } from './when';

// a run of field changes by one person within 10 minutes folds into one line
const GROUP_MS = 10 * 60_000;
type ActivityItem = { kind: 'comment'; ev: IssueEvent } | { kind: 'changes'; key: number; events: IssueEvent[] };

function group(events: IssueEvent[]) {
	const out: ActivityItem[] = [];
	for (const ev of events) {
		const last = out.at(-1);
		if (ev.kind === 'comment') out.push({ kind: 'comment', ev });
		else if (
			last?.kind === 'changes' &&
			last.events[0].userId === ev.userId &&
			new Date(ev.createdAt).getTime() - new Date(last.events.at(-1)!.createdAt).getTime() < GROUP_MS
		)
			last.events.push(ev);
		else out.push({ kind: 'changes', key: ev.id, events: [ev] });
	}
	return out;
}

const FIELD_SUMMARY: Record<string, string> = {
	attachment: 'attachments',
	link: 'links',
	relation: 'related issues'
};
const changedFields = (events: IssueEvent[]) =>
	[...new Set(events.map((e) => FIELD_SUMMARY[e.field ?? ''] ?? e.field))].join(', ');

const initials = (name: string | null) =>
	(name ?? '?')
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((w) => w[0]?.toUpperCase())
		.join('') || '?';

function Value({ text }: { text: string }) {
	return (
		<span className="font-medium text-foreground/80">
			<TextWithRefs text={text} />
		</span>
	);
}

/** "changed status Todo → Done", "set due to …", "attached x.png". */
function ChangeLine({ ev }: { ev: IssueEvent }) {
	switch (ev.field) {
		case 'description':
			return <>edited the description</>;
		case 'attachment':
			return ev.newValue ? (
				<>
					attached <Value text={ev.newValue} />
				</>
			) : (
				<>
					removed attachment <Value text={ev.oldValue ?? ''} />
				</>
			);
		case 'link':
			return ev.newValue ? (
				<>
					added link <Value text={ev.newValue} />
				</>
			) : (
				<>
					removed link <Value text={ev.oldValue ?? ''} />
				</>
			);
		case 'relation':
			return ev.newValue ? (
				<>
					marked as <Value text={ev.newValue} />
				</>
			) : (
				<>
					removed “<TextWithRefs text={ev.oldValue ?? ''} />”
				</>
			);
		case 'trash':
			return ev.newValue === 'Restored' ? <>restored the issue</> : <>moved the issue to Trash</>;
	}
	if (!ev.oldValue)
		return (
			<>
				set {ev.field} to <Value text={ev.newValue ?? '—'} />
			</>
		);
	if (!ev.newValue)
		return (
			<>
				cleared {ev.field}{' '}
				<span className="line-through opacity-70">
					<TextWithRefs text={ev.oldValue} />
				</span>
			</>
		);
	return (
		<>
			changed {ev.field} <TextWithRefs text={ev.oldValue} /> → <Value text={ev.newValue} />
		</>
	);
}

/** Small round slot on the left of each system line. */
function Dot({ children }: { children: React.ReactNode }) {
	return (
		<span className="relative z-10 flex size-5 shrink-0 items-center justify-center rounded-full bg-background">
			{children}
		</span>
	);
}

function Who({ name }: { name: string | null }) {
	return name ? <span className="font-medium text-foreground/80">{name} </span> : null;
}

type Filter = 'all' | 'comments' | 'history';

/** History merged with comments, oldest first; tabs narrow it to comments or field changes. */
export function Activity({
	issue,
	events,
	statuses,
	user,
	composer
}: {
	issue: Issue;
	events: IssueEvent[];
	statuses: Status[];
	user: User;
	/** the comment box, under the timeline; outside the tab panels so switching tabs keeps a draft */
	composer: React.ReactNode;
}) {
	const [filter, setFilter] = useState<Filter>('all');
	const comments = events.filter((e) => e.kind === 'comment').length;

	return (
		<div className="space-y-4">
			<Tabs value={filter} onValueChange={(v) => setFilter(v as Filter)} className="gap-4">
				<div className="flex items-center gap-2">
					<h2 className="text-sm font-medium">Activity</h2>
					<TabsList variant="line" className="ml-auto h-7">
						<TabsTrigger value="all" className="flex-none text-xs">
							All
						</TabsTrigger>
						<TabsTrigger value="comments" className="flex-none text-xs">
							Comments
							{comments > 0 && <span className="text-muted-foreground tabular-nums">{comments}</span>}
						</TabsTrigger>
						<TabsTrigger value="history" className="flex-none text-xs">
							History
						</TabsTrigger>
					</TabsList>
				</div>
				{(['all', 'comments', 'history'] as const).map((f) => (
					<TabsContent key={f} value={f}>
						<ActivityList filter={f} issue={issue} events={events} statuses={statuses} user={user} />
					</TabsContent>
				))}
			</Tabs>
			{composer}
		</div>
	);
}

function ActivityList({
	filter,
	issue,
	events,
	statuses,
	user
}: {
	filter: Filter;
	issue: Issue;
	events: IssueEvent[];
	statuses: Status[];
	user: User;
}) {
	const activity = useMemo(() => group(events), [events]);
	const [expanded, setExpanded] = useState<Set<number>>(() => new Set());
	const toggle = (key: number) =>
		setExpanded((s) => {
			const next = new Set(s);
			if (!next.delete(key)) next.add(key);
			return next;
		});
	const showComments = filter !== 'history';
	const showChanges = filter !== 'comments';

	if (filter === 'comments' && !events.some((e) => e.kind === 'comment'))
		return <p className="text-[13px] text-muted-foreground">No comments yet. Press c to write one.</p>;

	return (
		// the hairline behind the icons ties the timeline together
		<ol className="relative space-y-3 before:absolute before:top-2 before:bottom-2 before:left-2.5 before:w-px before:bg-border/70">
			{showChanges && (
				<li className="flex items-center gap-2.5 text-[13px] text-muted-foreground">
					<Dot>
						<EventIcon ev="created" statuses={statuses} />
					</Dot>
					<span className="min-w-0">
						<Who name={issue.createdByName} />
						created the issue · <When date={issue.createdAt} />
					</span>
				</li>
			)}
			{activity.map((item) => {
				if (item.kind === 'comment')
					return showComments ? <CommentCard key={`c${item.ev.id}`} ev={item.ev} issueId={issue.id} user={user} /> : null;
				if (!showChanges) return null;
				const first = item.events[0];
				const last = item.events.at(-1)!;
				if (item.events.length === 1)
					return (
						<li key={`g${item.key}`} className="flex items-start gap-2.5 text-[13px] text-muted-foreground">
							<Dot>
								<EventIcon ev={first} statuses={statuses} />
							</Dot>
							<span className="min-w-0 pt-0.5 leading-snug">
								<Who name={first.userName} />
								<ChangeLine ev={first} /> · <When date={first.createdAt} />
							</span>
						</li>
					);
				const open = expanded.has(item.key);
				// a folded run shows its most telling change
				const telling =
					item.events.find((e) => e.field === 'status') ?? item.events.find((e) => e.field === 'trash') ?? first;
				return (
					<li key={`g${item.key}`} className="flex items-start gap-2.5 text-[13px] text-muted-foreground">
						<Dot>
							<EventIcon ev={telling} statuses={statuses} />
						</Dot>
						<div className="min-w-0 pt-0.5 leading-snug">
							<Button
								variant="ghost"
								size="xs"
								className="h-auto justify-start gap-1 px-0 py-0 text-left text-[13px] font-normal whitespace-normal text-muted-foreground hover:bg-transparent hover:text-foreground dark:hover:bg-transparent"
								aria-expanded={open}
								onClick={() => toggle(item.key)}
							>
								<span>
									<Who name={first.userName} />
									changed {changedFields(item.events)}
								</span>
								<HugeiconsIcon icon={open ? ArrowDown01Icon : ArrowRight01Icon} strokeWidth={2} className="size-3" aria-hidden />
							</Button>{' '}
							· <When date={last.createdAt} />
							{open && (
								<ul className="mt-1.5 space-y-1">
									{item.events.map((ev) => (
										<li key={ev.id} className="flex items-center gap-1.5">
											<EventIcon ev={ev} statuses={statuses} />
											<span>
												<ChangeLine ev={ev} /> · <When date={ev.createdAt} className="opacity-70" />
											</span>
										</li>
									))}
								</ul>
							)}
						</div>
					</li>
				);
			})}
		</ol>
	);
}

/** A comment: avatar, name, time, markdown body; ⋯ menu to copy or (own/admin) delete. */
function CommentCard({ ev, issueId, user }: { ev: IssueEvent; issueId: number; user: User }) {
	const [confirm, setConfirm] = useState(false);
	// a pending comment (negative id) can't be deleted until the server has it
	const canDelete = ev.id > 0 && (user.role === 'admin' || ev.userId === user.id);
	const copy = () =>
		navigator.clipboard?.writeText(ev.body ?? '').then(
			() => toast.success('Comment copied'),
			() => toast.error('Could not copy')
		);
	return (
		<li className="group relative z-10 rounded-lg border bg-card shadow-xs">
			<div className="flex items-center gap-2 px-3 pt-2.5">
				<Avatar size="sm" className="size-5">
					<AvatarFallback className="text-[10px] font-medium">{initials(ev.userName)}</AvatarFallback>
				</Avatar>
				<span className="text-[13px] font-medium">{ev.userName ?? 'Someone'}</span>
				<When date={ev.createdAt} className="text-xs text-muted-foreground" />
				<DropdownMenu>
					<DropdownMenuTrigger
						render={
							<Button
								variant="ghost"
								size="icon-xs"
								className="ml-auto text-muted-foreground opacity-0 transition-opacity duration-150 group-hover:opacity-100 focus-visible:opacity-100 aria-expanded:opacity-100"
								aria-label="Comment actions"
							/>
						}
					>
						<HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
					</DropdownMenuTrigger>
					<DropdownMenuContent align="end" className="w-40">
						<DropdownMenuItem onClick={() => void copy()}>
							<CopyIcon /> Copy text
						</DropdownMenuItem>
						{canDelete && (
							<>
								<DropdownMenuSeparator />
								<DropdownMenuItem variant="destructive" onClick={() => setConfirm(true)}>
									<TrashIcon /> Delete…
								</DropdownMenuItem>
							</>
						)}
					</DropdownMenuContent>
				</DropdownMenu>
			</div>
			<div className="px-3 pt-1 pb-3 pl-10">
				<Markdown source={ev.body ?? ''} className="text-[13.5px]" />
			</div>
			<ConfirmAction
				open={confirm}
				onOpenChange={setConfirm}
				title="Delete comment?"
				onConfirm={() => deleteComment(issueId, ev.id).catch(() => {})}
			/>
		</li>
	);
}
