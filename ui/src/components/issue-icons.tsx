import { useQuery } from '@tanstack/react-query';
import { BugIcon, ChecklistIcon, RocketIcon, ZapIcon, type Icon } from '@primer/octicons-react';
import { cn } from '@/lib/utils';
import { getJSON } from '@/lib/api';
import { PRIORITY_CLASS, TYPE_CLASS } from '@/lib/format';
import { statusKind, type StatusKind } from '@/lib/status';
import { PRIORITIES, TYPE_LABEL, type Bootstrap, type IssueType, type Status } from '@/lib/types';

type StatusLike = Pick<Status, 'name' | 'color' | 'isClosed' | 'isDefault'>;

/** Started statuses (in progress, review…) in board order; their position sets the pie fill. */
const STARTED: StatusKind[] = ['progress', 'review'];

/**
 * How far along a started status is: with several started statuses, 1/(n+1) … n/(n+1) by board
 * order (three → 25/50/75 %); otherwise half. Reads the cached bootstrap, never fetches.
 */
function useProgress(status: StatusLike | undefined) {
	const { data: started } = useQuery({
		queryKey: ['bootstrap'],
		queryFn: () => getJSON<Bootstrap>('/api/bootstrap'),
		enabled: false,
		select: (d) =>
			d.statuses
				.filter((s) => !s.isClosed && STARTED.includes(statusKind(s)))
				.sort((a, b) => a.position - b.position)
				.map((s) => s.name)
	});
	if (!status || !started || started.length < 2) return 0.5;
	const i = started.indexOf(status.name);
	return i < 0 ? 0.5 : (i + 1) / (started.length + 1);
}

/** Linear-style status glyph: dashed (backlog), ring (todo), pie (started), filled ✓ (done) / ✕ (canceled). */
export function StatusIcon({ status, className }: { status: StatusLike | undefined; className?: string }) {
	const kind: StatusKind = status ? statusKind(status) : 'open';
	const progress = useProgress(kind === 'progress' || kind === 'review' ? status : undefined);
	return (
		<svg
			viewBox="0 0 16 16"
			fill="none"
			className={cn('size-4 shrink-0', !status && 'text-muted-foreground', className)}
			style={status ? { color: status.color } : undefined}
			role="img"
			aria-label={status?.name ?? 'Unknown status'}
		>
			{kind === 'done' || kind === 'skipped' ? (
				<>
					<circle cx="8" cy="8" r="7" fill="currentColor" />
					<path
						d={kind === 'done' ? 'M5 8.25 7.1 10.3 11 6' : 'M5.75 5.75l4.5 4.5M10.25 5.75l-4.5 4.5'}
						stroke="var(--background)"
						strokeWidth="1.6"
						strokeLinecap="round"
						strokeLinejoin="round"
					/>
				</>
			) : (
				<>
					<circle
						cx="8"
						cy="8"
						r="6"
						stroke="currentColor"
						strokeWidth="1.5"
						{...(kind === 'draft' ? { pathLength: 16, strokeDasharray: '1.15 0.85' } : {})}
					/>
					{(kind === 'progress' || kind === 'review') && (
						<circle
							cx="8"
							cy="8"
							r="2"
							stroke="currentColor"
							strokeWidth="4"
							pathLength={100}
							strokeDasharray={`${Math.round(progress * 100)} 100`}
							transform="rotate(-90 8 8)"
						/>
					)}
					{kind === 'blocked' && <path d="M5.5 8h5" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />}
				</>
			)}
		</svg>
	);
}

const BAR_HEIGHTS = [4, 7, 10];

/** Linear-style priority: urgent = filled square with "!", high/normal/low = 3/2/1 signal bars, unknown = "···". */
export function PriorityIcon({ priority, className }: { priority: number; className?: string }) {
	const label = `${PRIORITIES[priority]?.label ?? 'No'} priority`;
	const filled = priority >= 1 && priority <= 3 ? 4 - priority : 0;
	return (
		<svg
			viewBox="0 0 16 16"
			className={cn(
				'size-4 shrink-0',
				priority === 0 ? PRIORITY_CLASS[0] : 'text-foreground/70 dark:text-foreground/75',
				className
			)}
			role="img"
			aria-label={label}
		>
			{priority === 0 ? (
				<>
					<rect x="1.5" y="1.5" width="13" height="13" rx="3.5" fill="currentColor" />
					<path d="M8 4.6v4.2" stroke="var(--background)" strokeWidth="1.8" strokeLinecap="round" />
					<circle cx="8" cy="11.3" r="1.05" fill="var(--background)" />
				</>
			) : filled ? (
				BAR_HEIGHTS.map((h, i) => (
					<rect
						key={h}
						x={2 + i * 4.5}
						y={13.5 - h}
						width="3"
						height={h}
						rx="1"
						fill="currentColor"
						opacity={i < filled ? 1 : 0.25}
					/>
				))
			) : (
				[3.5, 8, 12.5].map((cx) => <circle key={cx} cx={cx} cy="8" r="1.25" fill="currentColor" opacity={0.6} />)
			)}
		</svg>
	);
}

const TYPE_ICONS: Record<IssueType, Icon> = {
	bug: BugIcon,
	feature: RocketIcon,
	improvement: ZapIcon,
	task: ChecklistIcon
};

export function TypeIcon({ type, className }: { type: IssueType; className?: string }) {
	const Glyph = TYPE_ICONS[type] ?? ChecklistIcon;
	// labelled octicons render role="img" themselves
	return <Glyph className={cn('size-4 shrink-0', TYPE_CLASS[type], className)} aria-label={TYPE_LABEL[type]} />;
}

/** Small colored dot for an app (or Inbox). */
export function AppDot({ color, className }: { color: string; className?: string }) {
	return <span className={cn('inline-block size-2 shrink-0 rounded-full', className)} style={{ background: color }} />;
}
