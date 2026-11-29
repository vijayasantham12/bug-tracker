import {
	AlertIcon,
	ArrowBothIcon,
	CalendarIcon,
	CommentIcon,
	DotFillIcon,
	GitBranchIcon,
	GitMergeIcon,
	IssueOpenedIcon,
	IssueRelatesToIcon,
	IssueReopenedIcon,
	IssueTracksIcon,
	LinkIcon,
	MilestoneIcon,
	PackageIcon,
	PaperclipIcon,
	PencilIcon,
	ServerIcon,
	SyncIcon,
	TagIcon,
	TrashIcon,
	UndoIcon,
	type Icon as Octicon
} from '@primer/octicons-react';
import { cn } from '@/lib/utils';
import { PriorityIcon, StatusIcon, TypeIcon } from '@/components/issue-icons';
import { PRIORITIES, TYPES, type IssueEvent, type IssueType, type Status } from '@/lib/types';

const GRAY = 'text-muted-foreground';
const FIELD_ICONS: Record<string, Octicon> = {
	title: PencilIcon,
	description: PencilIcon,
	'where I stopped': PencilIcon,
	'next action': PencilIcon,
	app: PackageIcon,
	milestone: MilestoneIcon,
	labels: TagIcon,
	version: GitBranchIcon,
	'fixed in': GitMergeIcon,
	due: CalendarIcon,
	parent: IssueTracksIcon,
	size: ArrowBothIcon,
	severity: AlertIcon,
	environment: ServerIcon,
	repeat: SyncIcon,
	attachment: PaperclipIcon,
	link: LinkIcon,
	relation: IssueRelatesToIcon
};

function Icon({ icon: Glyph, className }: { icon: Octicon; className?: string }) {
	return <Glyph className={cn('size-3.5 shrink-0', className)} aria-hidden />;
}

/** `created` is the synthetic first entry; otherwise an event from the issue's history. */
export function EventIcon({
	ev,
	statuses
}: {
	ev: Pick<IssueEvent, 'kind' | 'field' | 'oldValue' | 'newValue'> | 'created';
	statuses: Status[];
}) {
	if (ev === 'created') return <Icon icon={IssueOpenedIcon} className="text-green-600 dark:text-green-400" />;
	if (ev.kind === 'comment') return <Icon icon={CommentIcon} className={GRAY} />;
	const byName = (name: string | null) => statuses.find((s) => s.name === name);
	if (ev.field === 'status') {
		const next = byName(ev.newValue);
		if (next && !next.isClosed && byName(ev.oldValue)?.isClosed)
			return <Icon icon={IssueReopenedIcon} className="text-green-600 dark:text-green-400" />;
		if (next) return <StatusIcon status={next} className="size-3.5" />;
	}
	if (ev.field === 'trash')
		return ev.newValue === 'Restored' ? (
			<Icon icon={UndoIcon} className={GRAY} />
		) : (
			<Icon icon={TrashIcon} className="text-red-500" />
		);
	if (ev.field === 'priority') {
		const p = PRIORITIES.findIndex((x) => x.label === ev.newValue);
		if (p >= 0) return <PriorityIcon priority={p} className="size-3.5" />;
	}
	if (ev.field === 'type' && TYPES.includes(ev.newValue as IssueType))
		return <TypeIcon type={ev.newValue as IssueType} className="size-3.5" />;
	const field = FIELD_ICONS[ev.field ?? ''];
	return <Icon icon={field ?? DotFillIcon} className={GRAY} />;
}
