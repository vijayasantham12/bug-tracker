import {
	BlockedIcon,
	DuplicateIcon,
	IssueRelatesToIcon,
	LinkExternalIcon,
	StopIcon,
	type Icon
} from '@primer/octicons-react';
import { cn } from '@/lib/utils';
import type { RelationKind } from '@/lib/types';

const ICONS: Record<RelationKind | 'link', Icon> = {
	relates: IssueRelatesToIcon,
	blocks: StopIcon,
	blocked_by: BlockedIcon,
	duplicates: DuplicateIcon,
	duplicated_by: DuplicateIcon,
	link: LinkExternalIcon
};

export function RelationIcon({ kind, className }: { kind: RelationKind | 'link'; className?: string }) {
	const Glyph = ICONS[kind];
	return <Glyph className={cn('size-3.5 shrink-0', className)} aria-hidden />;
}
