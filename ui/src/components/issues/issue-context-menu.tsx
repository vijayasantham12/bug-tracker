import type { ReactElement, ReactNode } from 'react';
import {
	GraphBarVerticalIcon,
	LinkExternalIcon,
	LinkIcon,
	SidebarExpandIcon,
	StarFillIcon,
	StarIcon,
	TrashIcon,
	type Icon as Octicon
} from '@primer/octicons-react';
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle
} from '@/components/ui/alert-dialog';
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuGroup,
	ContextMenuItem,
	ContextMenuLabel,
	ContextMenuRadioGroup,
	ContextMenuRadioItem,
	ContextMenuSeparator,
	ContextMenuShortcut,
	ContextMenuSub,
	ContextMenuSubContent,
	ContextMenuSubTrigger,
	ContextMenuTrigger
} from '@/components/ui/context-menu';
import { StatusIcon } from '@/components/issue-icons';
import { modKey } from '@/components/shell/keys';
import type { Issue, Status } from '@/lib/types';
import { priorityOptions, statusOptions, toPatch } from './options';
import { copyIssueLink, toggleToday, trashIssues, type IssueActions } from './row-actions';

/** "Move #id to Trash?" for the row menus. */
export function TrashConfirm({ issue, onDone }: { issue: Issue | null; onDone: () => void }) {
	return (
		<AlertDialog open={!!issue} onOpenChange={(o) => !o && onDone()}>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>Move #{issue?.id} to Trash?</AlertDialogTitle>
					<AlertDialogDescription>
						“{issue?.title}”{issue?.subtaskCount ? ' and its active subtasks' : ''} can be restored from the Trash.
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>Cancel</AlertDialogCancel>
					<AlertDialogAction
						variant="destructive"
						onClick={() => {
							if (issue) void trashIssues([issue.id]);
							onDone();
						}}
					>
						Move to Trash
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}

/** "Move N issues to Trash?" for the keyboard and the selection bar. */
export function TrashManyConfirm({ ids, onDone }: { ids: number[] | null; onDone: (trashed: boolean) => void }) {
	const n = ids?.length ?? 0;
	return (
		<AlertDialog open={!!ids} onOpenChange={(o) => !o && onDone(false)}>
			<AlertDialogContent size="sm">
				<AlertDialogHeader>
					<AlertDialogTitle>
						Move {n === 1 ? `#${ids?.[0]}` : `${n} issues`} to Trash?
					</AlertDialogTitle>
					<AlertDialogDescription>Active subtasks go too. Everything can be restored from the Trash.</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>Cancel</AlertDialogCancel>
					<AlertDialogAction
						variant="destructive"
						onClick={() => {
							if (ids) void trashIssues(ids);
							onDone(true);
						}}
					>
						Move to Trash
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}

const Icon = ({ icon: Glyph }: { icon: Octicon }) => <Glyph aria-hidden="true" />;

/** Right-click (long-press on touch) menu for an issue row or card; `render` is the row element. */
export function IssueContextMenu({
	issue,
	statuses,
	status,
	inToday,
	actions,
	render,
	className,
	children
}: {
	issue: Issue;
	statuses: Status[];
	status: Status | undefined;
	inToday: boolean;
	actions: IssueActions;
	render: ReactElement;
	className?: string;
	children: ReactNode;
}) {
	const set = (field: 'status' | 'priority') => (key: string) => actions.patch(issue.id, toPatch(field, key));
	return (
		<ContextMenu>
			<ContextMenuTrigger render={render} className={className}>
				{children}
			</ContextMenuTrigger>
			<ContextMenuContent className="w-56">
				<ContextMenuGroup>
					<ContextMenuLabel className="truncate">
						#{issue.id} {issue.title}
					</ContextMenuLabel>
					<ContextMenuItem onClick={() => actions.open(issue.id)}>
						<Icon icon={LinkExternalIcon} />
						Open
						<ContextMenuShortcut>⇧↵ · ⌥click</ContextMenuShortcut>
					</ContextMenuItem>
					<ContextMenuItem onClick={() => actions.peek(issue.id)}>
						<Icon icon={SidebarExpandIcon} />
						Open in side panel
						<ContextMenuShortcut>↵</ContextMenuShortcut>
					</ContextMenuItem>
				</ContextMenuGroup>
				<ContextMenuSeparator />
				<ContextMenuSub>
					<ContextMenuSubTrigger>
						<StatusIcon status={status} />
						Status
					</ContextMenuSubTrigger>
					<ContextMenuSubContent>
						<ContextMenuRadioGroup value={String(issue.statusId)} onValueChange={set('status')}>
							{statusOptions(statuses).map((o) => (
								<ContextMenuRadioItem key={o.key} value={o.key}>
									{o.icon}
									{o.text}
								</ContextMenuRadioItem>
							))}
						</ContextMenuRadioGroup>
					</ContextMenuSubContent>
				</ContextMenuSub>
				<ContextMenuSub>
					<ContextMenuSubTrigger>
						<Icon icon={GraphBarVerticalIcon} />
						Priority
					</ContextMenuSubTrigger>
					<ContextMenuSubContent>
						<ContextMenuRadioGroup value={String(issue.priority)} onValueChange={set('priority')}>
							{priorityOptions().map((o) => (
								<ContextMenuRadioItem key={o.key} value={o.key}>
									{o.icon}
									{o.text}
								</ContextMenuRadioItem>
							))}
						</ContextMenuRadioGroup>
					</ContextMenuSubContent>
				</ContextMenuSub>
				<ContextMenuItem
					disabled={!inToday && !!status?.isClosed}
					onClick={() => void toggleToday(issue.id, inToday)}
				>
					<Icon icon={inToday ? StarFillIcon : StarIcon} />
					{inToday ? 'Remove from Today' : 'Add to Today'}
				</ContextMenuItem>
				<ContextMenuItem onClick={() => void copyIssueLink(issue.id)}>
					<Icon icon={LinkIcon} />
					Copy link
					<ContextMenuShortcut>{modKey}⇧C</ContextMenuShortcut>
				</ContextMenuItem>
				<ContextMenuSeparator />
				<ContextMenuItem variant="destructive" onClick={() => actions.trash(issue)}>
					<Icon icon={TrashIcon} />
					Move to Trash…
					<ContextMenuShortcut>#</ContextMenuShortcut>
				</ContextMenuItem>
			</ContextMenuContent>
		</ContextMenu>
	);
}
