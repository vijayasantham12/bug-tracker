import { useEffect, useMemo } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { HugeiconsIcon } from '@hugeicons/react';
import { CheckCircleIcon } from '@primer/octicons-react';
import { ArrowRight01Icon, Copy01Icon } from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { IssueRef } from '@/components/issue-ref';
import { AppDot, StatusIcon, TypeIcon } from '@/components/issue-icons';
import { useBootstrap } from '@/hooks/use-bootstrap';
import { getJSON } from '@/lib/api';
import { dayLabel, groupDone, weekMarkdown, type DoneWeek } from '@/lib/done';
import { fullDate, TYPE_CLASS } from '@/lib/format';
import { isShipped } from '@/lib/status';
import { TYPE_LABEL, type DoneData, type DoneIssue } from '@/lib/types';
import { cn } from '@/lib/utils';

const ALL = '*';

export default function DonePage() {
	const boot = useBootstrap();
	const [params] = useSearchParams();
	const navigate = useNavigate();
	const weeksParam = params.get('weeks');
	const appParam = params.get('app');
	const query = new URLSearchParams();
	if (weeksParam) query.set('weeks', weeksParam);
	if (appParam) query.set('app', appParam);
	const qs = query.toString();
	const { data, isPending, isError, error, isFetching } = useQuery({
		queryKey: ['done', qs],
		queryFn: () => getJSON<DoneData>(`/api/done${qs ? `?${qs}` : ''}`),
		placeholderData: keepPreviousData
	});

	useEffect(() => {
		document.title = 'Done · Bugs';
	}, []);

	const statusById = useMemo(() => new Map(boot.statuses.map((s) => [s.id, s])), [boot.statuses]);
	// closed statuses like "Won't Fix" or "Duplicate" are shown but not counted as shipped
	const shipped = (statusId: number) => isShipped(statusById.get(statusId));

	if (isPending) return <DoneSkeleton />;
	if (isError) return <p className="py-10 text-center text-sm text-destructive">{error.message}</p>;

	const weeks = groupDone(data.issues, data.today);
	const shippedIssues = data.issues.filter((i) => shipped(i.statusId));
	const counts = (['bug', 'feature', 'improvement', 'task'] as const)
		.map((t) => [t, shippedIssues.filter((i) => i.type === t).length] as const)
		.filter(([, n]) => n);

	function href(p: { weeks?: number; app?: string | null }) {
		const w = p.weeks ?? data!.weeks;
		const app = p.app === undefined ? data!.app : p.app;
		const q = new URLSearchParams();
		if (w !== 4) q.set('weeks', String(w));
		if (app) q.set('app', app);
		const s = q.toString();
		return s ? `/done?${s}` : '/done';
	}

	function copyWeek(week: DoneWeek<DoneIssue>) {
		navigator.clipboard?.writeText(weekMarkdown(week, (i) => shipped(i.statusId))).then(
			() => toast.success(`Copied ${week.label.toLowerCase()} as Markdown`),
			() => toast.error('Couldn’t copy to the clipboard')
		);
	}

	const appItems = [{ value: ALL, label: 'All apps' }, ...boot.apps.map((a) => ({ value: a.name, label: a.name }))];

	return (
		<div>
			<div className="mb-4 flex flex-wrap items-end gap-3">
				<div className="min-w-0 flex-1">
					<h1 className="text-lg font-semibold">
						Done{' '}
						<span className="text-sm font-normal text-muted-foreground">
							· {shippedIssues.length} shipped in {data.weeks === 1 ? 'this week' : `${data.weeks} weeks`}
						</span>
						{isFetching && <Spinner className="ml-2 inline size-3.5 text-muted-foreground" />}
					</h1>
					{counts.length > 0 && (
						<p className="mt-1 flex flex-wrap gap-3 text-sm">
							{counts.map(([type, n]) => (
								<span key={type} className={TYPE_CLASS[type]}>
									{n} {TYPE_LABEL[type].toLowerCase()}
									{n === 1 ? '' : 's'}
								</span>
							))}
						</p>
					)}
				</div>
				<Select
					items={appItems}
					value={data.app ?? ALL}
					onValueChange={(v) => navigate(href({ app: !v || v === ALL ? null : (v as string) }))}
				>
					<SelectTrigger aria-label="App" className="min-w-36">
						<SelectValue />
					</SelectTrigger>
					<SelectContent>
						{appItems.map((a) => (
							<SelectItem key={a.value} value={a.value}>
								{a.label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			</div>

			{weeks.length ? (
				<div className="space-y-6">
					{weeks.map((week) => (
						<section key={week.start} aria-labelledby={`week-${week.start}`}>
							<div className="mb-2 flex items-baseline gap-2 border-b pb-1">
								<h2 id={`week-${week.start}`} className="font-medium">
									{week.label}
								</h2>
								<span className="text-xs text-muted-foreground">{week.count}</span>
								<Tooltip>
									<TooltipTrigger
										render={
											<Button
												variant="ghost"
												size="xs"
												className="ml-auto text-muted-foreground"
												onClick={() => copyWeek(week)}
											/>
										}
									>
										<HugeiconsIcon icon={Copy01Icon} strokeWidth={2} />
										Copy Markdown
									</TooltipTrigger>
									<TooltipContent>Copy this week as release notes</TooltipContent>
								</Tooltip>
							</div>
							{week.days.map((day) => (
								<div key={day.day}>
									<h3 className="mt-3 mb-1 text-xs font-medium text-muted-foreground">{dayLabel(day.day, data.today)}</h3>
									<ul>
										{day.issues.map((i) => {
											const st = statusById.get(i.statusId);
											const ok = shipped(i.statusId);
											return (
												<li key={i.id} className={cn('flex items-center gap-2 py-1', !ok && 'opacity-60')}>
													<StatusIcon status={st} />
													<IssueRef id={i.id} className="w-10 shrink-0 text-xs font-normal text-muted-foreground" />
													<Tooltip>
														<TooltipTrigger render={<span className="shrink-0" />}>
															<TypeIcon type={i.type} />
														</TooltipTrigger>
														<TooltipContent>{TYPE_LABEL[i.type]}</TooltipContent>
													</Tooltip>
													<Link
														to={`/issues/${i.id}`}
														className={cn('min-w-0 truncate hover:underline', !ok && 'line-through')}
													>
														{i.title}
													</Link>
													{i.closedAt && <span className="sr-only">closed {fullDate(i.closedAt)}</span>}
													<span className="ml-auto flex shrink-0 items-center gap-2 text-xs">
														{!ok && st && <span style={{ color: st.color }}>{st.name}</span>}
														{i.fixedIn && <span className="text-muted-foreground">{i.fixedIn}</span>}
														<span className="flex items-center gap-1 text-muted-foreground">
															<AppDot color={i.appColor} className="size-1.5" />
															{i.appName}
														</span>
													</span>
												</li>
											);
										})}
									</ul>
								</div>
							))}
						</section>
					))}
				</div>
			) : (
				<Empty className="border">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<CheckCircleIcon />
						</EmptyMedia>
						<EmptyTitle>
							Nothing closed {data.weeks === 1 ? 'this week' : `in the last ${data.weeks} weeks`}
							{data.app ? ` in ${data.app}` : ''}
						</EmptyTitle>
						<EmptyDescription>
							Issues land here when you move them to a closed status, grouped by week so you can copy release notes.
						</EmptyDescription>
					</EmptyHeader>
					<EmptyContent className="flex-row justify-center">
						{data.app && (
							<Button variant="outline" size="sm" nativeButton={false} render={<Link to={href({ app: null })} />}>
								All apps
							</Button>
						)}
						<Button size="sm" nativeButton={false} render={<Link to="/" />}>
							Open issues
						</Button>
					</EmptyContent>
				</Empty>
			)}

			{data.hasOlder && data.weeks < data.maxWeeks ? (
				<nav className="mt-6">
					<Button
						variant="link"
						className="px-0"
						nativeButton={false}
						render={<Link to={href({ weeks: Math.min(data.weeks + 4, data.maxWeeks) })} preventScrollReset />}
					>
						Show 4 more weeks
						<HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} data-icon="inline-end" />
					</Button>
				</nav>
			) : data.hasOlder ? (
				<p className="mt-6 text-sm text-muted-foreground">
					Older work:{' '}
					<Link className="hover:underline" to="/?status=closed">
						all closed issues
					</Link>
				</p>
			) : null}
		</div>
	);
}

function DoneSkeleton() {
	return (
		<div aria-busy="true" aria-label="Loading">
			<div className="mb-4 flex flex-wrap items-end gap-3">
				<div className="flex-1 space-y-2">
					<Skeleton className="h-6 w-56" />
					<Skeleton className="h-4 w-40" />
				</div>
				<Skeleton className="h-8 w-36" />
			</div>
			{[5, 3].map((rows, w) => (
				<div key={w} className="mb-6">
					<div className="mb-2 flex items-center gap-2 border-b pb-2">
						<Skeleton className="h-5 w-24" />
						<Skeleton className="ml-auto h-6 w-32" />
					</div>
					<Skeleton className="mt-3 mb-2 h-3 w-20" />
					{Array.from({ length: rows }, (_, i) => (
						<div key={i} className="flex items-center gap-2 py-1.5">
							<Skeleton className="size-4 rounded-full" />
							<Skeleton className="h-4 w-8" />
							<Skeleton className="size-4" />
							<Skeleton className="h-4 flex-1" style={{ maxWidth: `${55 + ((i * 17) % 35)}%` }} />
							<Skeleton className="ml-auto h-4 w-16" />
						</div>
					))}
				</div>
			))}
		</div>
	);
}
