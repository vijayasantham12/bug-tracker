import type { ReactNode } from 'react';
import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { HugeiconsIcon } from '@hugeicons/react';
import {
	BlockedIcon,
	BugIcon,
	CheckCircleIcon,
	MilestoneIcon,
	PlayIcon,
	RocketIcon,
	ZapIcon,
	type Icon
} from '@primer/octicons-react';
import { ArrowRight01Icon } from '@hugeicons/core-free-icons';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Card, CardAction, CardContent, CardHeader } from '@/components/ui/card';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Kbd } from '@/components/ui/kbd';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { AppDot, PriorityIcon, StatusIcon, TypeIcon } from '@/components/issue-icons';
import { IssueRef } from '@/components/issue-ref';
import { TodayToggle } from '@/components/today-toggle';
import { TodayList } from '@/components/dashboard/today-list';
import { TrendChart } from '@/components/dashboard/trend-chart';
import { useBootstrap } from '@/hooks/use-bootstrap';
import { getJSON } from '@/lib/api';
import { ago, fullDate, PRIORITY_CLASS, TYPE_CLASS } from '@/lib/format';
import { cn } from '@/lib/utils';
import { PRIORITIES, TYPE_LABEL, type DashboardData, type Issue, type Status } from '@/lib/types';

const DAY = 86_400_000;
function dueText(due: string | null) {
	if (!due) return '';
	const today = new Date(new Date().toDateString()).getTime();
	const days = Math.round((new Date(`${due}T00:00:00`).getTime() - today) / DAY);
	if (days === 0) return 'due today';
	return days > 0 ? `due in ${days} day${days === 1 ? '' : 's'}` : `${-days} days late`;
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function AllLink({ to, children = 'all' }: { to: string; children?: ReactNode }) {
	return (
		<Button variant="link" size="xs" className="h-auto p-0 text-muted-foreground" render={<Link to={to} />}>
			{children} <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} data-icon="inline-end" />
		</Button>
	);
}

function SectionHeader({ title, href, extra }: { title: ReactNode; href?: string; extra?: string }) {
	return (
		<CardHeader className="flex flex-wrap items-baseline gap-2">
			<h2 className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase tnum">{title}</h2>
			{extra && <span className="text-xs text-muted-foreground max-sm:hidden">{extra}</span>}
			{href && (
				<CardAction>
					<AllLink to={href} />
				</CardAction>
			)}
		</CardHeader>
	);
}

function Muted({ children }: { children: ReactNode }) {
	return <p className="flex items-center gap-1 py-2 text-muted-foreground">{children}</p>;
}

/** Compact empty state for a dashboard list. */
function SectionEmpty({
	icon: Glyph,
	title,
	children,
	action
}: {
	icon: Icon;
	title: string;
	children?: ReactNode;
	action?: ReactNode;
}) {
	return (
		<Empty className="gap-3 p-3 md:p-4">
			<EmptyHeader>
				<EmptyMedia variant="icon">
					<Glyph />
				</EmptyMedia>
				<EmptyTitle>{title}</EmptyTitle>
				{children && <EmptyDescription>{children}</EmptyDescription>}
			</EmptyHeader>
			{action && <EmptyContent>{action}</EmptyContent>}
		</Empty>
	);
}

function LinkButton({ to, children }: { to: string; children: ReactNode }) {
	return (
		<Button variant="outline" size="sm" nativeButton={false} render={<Link to={to} />}>
			{children}
		</Button>
	);
}

function IssueRow({
	issue: i,
	status: st,
	meta = 'priority',
	today
}: {
	issue: Issue;
	status: Status | undefined;
	meta?: 'status' | 'priority';
	today: boolean;
}) {
	return (
		<li className="-mx-2 flex h-9 items-center gap-2.5 rounded-md px-2 text-[13px] transition-colors duration-100 hover:bg-accent/60">
			<PriorityIcon priority={i.priority} className="size-3.5" />
			<IssueRef id={i.id} className="w-11 shrink-0 text-xs font-normal text-muted-foreground tnum" />
			<StatusIcon status={st} className="size-3.5" />
			<Link to={`/issues/${i.id}`} className="min-w-0 truncate font-medium hover:text-foreground">
				{i.title}
			</Link>
			<TodayToggle issueId={i.id} selected={today} compact />
			{i.isBlocked && (
				<Tooltip>
					<TooltipTrigger render={<span className="shrink-0 text-red-500" />}>
						<BlockedIcon className="size-3.5" aria-label="Blocked" />
					</TooltipTrigger>
					<TooltipContent>Blocked by an open issue</TooltipContent>
				</Tooltip>
			)}
			<span className="ml-auto flex shrink-0 items-center gap-2 text-xs">
				<span className="flex items-center gap-1 text-muted-foreground">
					<AppDot color={i.appColor} className="size-1.5" />
					{i.appName}
				</span>
				{i.size && <span className="w-5 text-muted-foreground uppercase">{i.size}</span>}
				{meta === 'status' ? (
					<span className="w-20 truncate text-right text-muted-foreground">{st?.name}</span>
				) : (
					<span className={cn('w-12 text-right text-muted-foreground', i.priority === 0 && PRIORITY_CLASS[0])}>
						{PRIORITIES[i.priority]?.label}
					</span>
				)}
			</span>
		</li>
	);
}

export default function DashboardPage() {
	const { statuses, todayIds } = useBootstrap();
	const { data, error } = useQuery({ queryKey: ['dashboard'], queryFn: () => getJSON<DashboardData>('/api/dashboard') });

	if (error)
		return (
			<Alert variant="destructive">
				<AlertDescription>Couldn’t load the dashboard: {error.message}</AlertDescription>
			</Alert>
		);
	if (!data)
		return (
			<div className="space-y-6">
				<title>Dashboard · Bugs</title>
				<Skeleton className="h-40" />
				<div className="grid gap-6 lg:grid-cols-[2fr_1fr]">
					<Skeleton className="h-64" />
					<Skeleton className="h-64" />
				</div>
			</div>
		);

	const statusById = new Map(statuses.map((s) => [s.id, s]));
	// same rule as the server: open, not default, not named Blocked
	const inProgressIds = statuses
		.filter((s) => !s.isClosed && !s.isDefault && s.name.toLowerCase() !== 'blocked')
		.map((s) => s.id);
	const defaultStatus = statuses.find((s) => s.isDefault);
	const f = data.fires;
	const next = data.milestones.find((m) => m.total > m.done) ?? data.milestones[0];
	const later = data.milestones.filter((m) => m !== next);
	const totals = data.trend.reduce((t, w) => ({ created: t.created + w.created, closed: t.closed + w.closed }), {
		created: 0,
		closed: 0
	});
	const net = totals.created - totals.closed;
	const fireRows = [
		{ label: 'production bugs (critical / major)', value: f.prodBugs, href: '/?type=bug&env=production&sev=critical,major' },
		{ label: 'overdue', value: f.overdue, href: '/?due=overdue' },
		{ label: 'due this week', value: f.dueWeek, href: '/?due=week' },
		{ label: 'blocked', value: f.blocked, href: '/?blocked=1' },
		{ label: 'aging bugs (past their priority’s limit)', value: f.aging, href: '/?aging=1' }
	];
	const calm = fireRows.every((r) => r.value === 0);
	const isToday = (id: number) => todayIds.includes(id);
	// a brand-new tracker: nothing open, nothing created or closed recently
	const firstRun = f.open === 0 && totals.created === 0 && totals.closed === 0 && !data.shipped.length;

	return (
		<div className="mx-auto max-w-6xl">
			<title>Dashboard · Bugs</title>
			{firstRun && (
				<Card className="mb-6">
					<CardContent>
						<Empty className="p-4">
							<EmptyHeader>
								<EmptyMedia variant="icon">
									<BugIcon />
								</EmptyMedia>
								<EmptyTitle>No open issues yet</EmptyTitle>
								<EmptyDescription>
									Press <Kbd>N</Kbd> anywhere to quick add an issue — e.g. <code>checkout crash @shop !high *fri</code>
									— or capture a whole meeting’s worth at once. This dashboard fills in as you go.
								</EmptyDescription>
							</EmptyHeader>
							<EmptyContent className="flex-row flex-wrap justify-center">
								<Button size="sm" nativeButton={false} render={<Link to="/" />}>
									Go to issues
								</Button>
								<LinkButton to="/capture">Meeting capture</LinkButton>
								<LinkButton to="/settings">Set up apps &amp; statuses</LinkButton>
							</EmptyContent>
						</Empty>
					</CardContent>
				</Card>
			)}
			<TodayList issues={data.today} statuses={statuses} />

			<div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
				{/* Now */}
				<Card size="sm">
					<SectionHeader
						title={`In progress · ${data.inProgress.length}`}
						href={inProgressIds.length ? `/?status=${inProgressIds.join(',')}` : undefined}
					/>
					<CardContent>
						{data.inProgress.length ? (
							<ul className="divide-y divide-border/60">
								{data.inProgress.map((i) => (
									<IssueRow key={i.id} issue={i} status={statusById.get(i.statusId)} meta="status" today={isToday(i.id)} />
								))}
							</ul>
						) : (
							<SectionEmpty icon={PlayIcon} title="Nothing in progress">
								Pick something from Up next and move it to an in-progress status.
							</SectionEmpty>
						)}
					</CardContent>
					<SectionHeader
						title="Up next"
						href={defaultStatus ? `/?status=${defaultStatus.id}&sort=priority&dir=asc` : undefined}
						extra="highest priority, not started, not blocked"
					/>
					<CardContent>
						{data.upNext.length ? (
							<ul className="divide-y divide-border/60">
								{data.upNext.map((i) => (
									<IssueRow key={i.id} issue={i} status={statusById.get(i.statusId)} today={isToday(i.id)} />
								))}
							</ul>
						) : (
							<SectionEmpty icon={CheckCircleIcon} title="Nothing waiting">
								Every open issue is started or blocked.
							</SectionEmpty>
						)}
					</CardContent>
				</Card>

				<div className="space-y-6">
					{/* Fires */}
					<Card size="sm" className={cn(!calm && 'ring-red-200 dark:ring-red-900/60')}>
						<SectionHeader title="Fires" />
						<CardContent>
							{calm ? (
								<Muted>
									<CheckCircleIcon className="size-4 shrink-0" /> Nothing
									urgent — no production bugs, overdue or blocked work.
								</Muted>
							) : (
								<ul className="space-y-1">
									{fireRows.map((r) => (
										<li key={r.label}>
											<Link to={r.href} className="flex items-baseline gap-2 hover:underline">
												<span
													className={cn(
														'w-8 text-right text-lg font-semibold tabular-nums',
														r.value ? 'text-red-600 dark:text-red-400' : 'text-muted-foreground/40'
													)}
												>
													{r.value}
												</span>
												<span className={r.value ? '' : 'text-muted-foreground'}>{r.label}</span>
											</Link>
										</li>
									))}
								</ul>
							)}
						</CardContent>
					</Card>

					{/* Quick wins */}
					<Card size="sm">
						<SectionHeader title="Quick wins" href="/?size=xs,s&sort=priority&dir=asc" extra="XS / S, not started" />
						<CardContent>
							{data.quickWins.length ? (
								<ul className="divide-y divide-border/60">
									{data.quickWins.map((i) => (
										<li
											key={i.id}
											className="-mx-2 flex h-9 items-center gap-2.5 rounded-md px-2 text-[13px] transition-colors duration-100 hover:bg-accent/60"
										>
											<IssueRef id={i.id} className="w-11 shrink-0 text-xs font-normal text-muted-foreground tnum" />
											<Link to={`/issues/${i.id}`} className="min-w-0 truncate font-medium">
												{i.title}
											</Link>
											<TodayToggle issueId={i.id} selected={isToday(i.id)} compact />
											<span className="ml-auto shrink-0 text-xs text-muted-foreground uppercase">{i.size}</span>
										</li>
									))}
								</ul>
							) : (
								<SectionEmpty icon={ZapIcon} title="No quick wins">
									Set Size to XS or S on small issues to see them here.
								</SectionEmpty>
							)}
						</CardContent>
					</Card>
				</div>
			</div>

			{/* Milestone */}
			<Card size="sm" className="mt-6">
				<CardContent>
					{next ? (
						<NextMilestone next={next} later={later} />
					) : (
						<SectionEmpty
							icon={MilestoneIcon}
							title="No open milestones"
							action={<LinkButton to="/milestones">Create a milestone</LinkButton>}
						>
							Group issues into a target release, or type <code>^v1.0</code> in quick add.
						</SectionEmpty>
					)}
				</CardContent>
			</Card>

			<div className="mt-6 grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
				{/* Trend */}
				<Card size="sm">
					<SectionHeader title="Last 8 weeks" />
					<CardContent>
						<TrendChart weeks={data.trend} />
						<p className="mt-1 text-xs text-muted-foreground">
							{totals.created} created · {totals.closed} closed ·{' '}
							<span className={net > 0 ? 'text-amber-600 dark:text-amber-400' : ''}>
								backlog {net > 0 ? `grew by ${net}` : net < 0 ? `shrank by ${-net}` : 'flat'}
							</span>
						</p>
					</CardContent>
				</Card>

				{/* Shipped */}
				<Card size="sm">
					<SectionHeader
						title={`Shipped this week · ${data.shipped.length}`}
						href="/?status=closed&sort=updated"
						extra="closed in the last 7 days"
					/>
					<CardContent>
						{data.shipped.length ? (
							<ul className="divide-y divide-border/60">
								{data.shipped.map((i) => (
									<li
										key={i.id}
										className="-mx-2 flex h-9 items-center gap-2.5 rounded-md px-2 text-[13px] transition-colors duration-100 hover:bg-accent/60"
									>
										<IssueRef id={i.id} className="w-11 shrink-0 text-xs font-normal text-muted-foreground tnum" />
										<span className={cn('flex w-16 shrink-0 items-center gap-1 text-xs', TYPE_CLASS[i.type])}>
											<TypeIcon type={i.type} className="size-3.5" />
											{TYPE_LABEL[i.type]}
										</span>
										<Link to={`/issues/${i.id}`} className="min-w-0 truncate font-medium">
											{i.title}
										</Link>
										<span className="ml-auto shrink-0 text-xs text-muted-foreground tnum">
											{i.appName}
											{i.closedAt && (
												<>
													{' · '}
													<Tooltip>
														<TooltipTrigger render={<span />}>{ago(i.closedAt)}</TooltipTrigger>
														<TooltipContent>{fullDate(i.closedAt)}</TooltipContent>
													</Tooltip>
												</>
											)}
										</span>
									</li>
								))}
							</ul>
						) : (
							<SectionEmpty
								icon={RocketIcon}
								title="Nothing shipped yet this week"
								action={<LinkButton to="/done">See past weeks</LinkButton>}
							>
								Issues closed in the last 7 days show up here.
							</SectionEmpty>
						)}
					</CardContent>
				</Card>
			</div>

			{/* Apps + stale */}
			<section className="mt-6 flex flex-wrap items-baseline gap-x-5 gap-y-1 text-sm">
				<h2 className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">Apps</h2>
				{data.perApp.length ? (
					data.perApp.map((a) => (
						<Link key={a.id} to={`/?app=${encodeURIComponent(a.name)}`} className="flex items-center gap-1.5 hover:underline">
							<AppDot color={a.color} />
							{a.name}
							<span className="text-muted-foreground tabular-nums">{a.open} open</span>
							{a.bugs > 0 && <span className="text-xs text-muted-foreground">· {a.bugs} bugs</span>}
							{a.urgent > 0 && <span className="text-xs text-red-500">· {a.urgent} urgent</span>}
						</Link>
					))
				) : (
					<span className="text-muted-foreground">
						No apps yet —{' '}
						<Link to="/settings#apps" className="underline underline-offset-2">
							add one
						</Link>{' '}
						or type <code>@name</code> in quick add.
					</span>
				)}
				{f.stale > 0 && (
					<span className="ml-auto">
						<AllLink to="/?sort=updated&dir=asc">
							{plural(f.stale, 'open issue')} untouched for 30+ days
						</AllLink>
					</span>
				)}
			</section>
		</div>
	);
}

function NextMilestone({
	next,
	later
}: {
	next: DashboardData['milestones'][number];
	later: DashboardData['milestones'];
}) {
	const pct = next.total ? (next.done / next.total) * 100 : 0;
	const left = next.total - next.done;
	const due = dueText(next.dueDate);
	const late = !!next.dueDate && due.endsWith('late') && left > 0;
	const breakdown = [
		next.openBugs && plural(next.openBugs, 'bug'),
		next.openFeatures && plural(next.openFeatures, 'feature'),
		next.openOther && `${next.openOther} other`
	]
		.filter(Boolean)
		.join(', ');
	return (
		<>
			<div className="mb-2 flex flex-wrap items-baseline gap-x-2">
				<h2 className="flex items-center gap-1 text-[11px] font-medium tracking-wider text-muted-foreground uppercase">
					<MilestoneIcon className="size-3.5" />
					Next milestone
				</h2>
				<Link to={`/milestones/${next.id}`} className="font-semibold hover:underline">
					<span className="font-normal text-muted-foreground">{next.appName} / </span>
					{next.name}
				</Link>
				<AllLink to={`/milestones/${next.id}`}>Hill Chart</AllLink>
				{next.dueDate && <span className={cn('text-xs', late ? 'text-red-500' : 'text-muted-foreground')}>{due}</span>}
				<span className="ml-auto">
					<AllLink to="/settings?tab=workspace#milestones">manage</AllLink>
				</span>
			</div>
			<div className="flex flex-wrap items-center gap-x-3 gap-y-1">
				<Progress
					value={pct}
					aria-label={`${next.name} progress`}
					className="min-w-40 flex-1 **:data-[slot=progress-indicator]:bg-green-500 **:data-[slot=progress-track]:h-1.5"
				/>
				<span className="shrink-0 text-sm tabular-nums">
					{next.done}/{next.total} done
					{left > 0 && (
						<>
							{' · '}
							<Link to={`/?ms=${next.id}`} className="hover:underline">
								{left} left
							</Link>{' '}
							<span className="text-xs text-muted-foreground">({breakdown})</span>
						</>
					)}
				</span>
			</div>
			{later.length > 0 && (
				<div className="mt-2 flex flex-wrap gap-x-4 text-xs text-muted-foreground">
					<span className="text-muted-foreground/70">later:</span>
					{later.map((m) => (
						<Link key={m.id} to={`/milestones/${m.id}`} className="hover:underline">
							{m.appName} / {m.name}{' '}
							<span className="tabular-nums">
								{m.done}/{m.total}
							</span>
						</Link>
					))}
				</div>
			)}
		</>
	);
}
