import { Link } from 'react-router';
import { HugeiconsIcon } from '@hugeicons/react';
import { CommandPaletteIcon, CopyIcon, LinkIcon, TrashIcon } from '@primer/octicons-react';
import { ArrowLeft02Icon, Copy01Icon, MoreHorizontalIcon, Tick02Icon } from '@hugeicons/core-free-icons';
import {
	Breadcrumb,
	BreadcrumbItem,
	BreadcrumbLink,
	BreadcrumbList,
	BreadcrumbPage,
	BreadcrumbSeparator
} from '@/components/ui/breadcrumb';
import { Button } from '@/components/ui/button';
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuShortcut,
	DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { Kbd } from '@/components/ui/kbd';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { AppDot } from '@/components/issue-icons';
import { IssueRef as IssueRefLink } from '@/components/issue-ref';
import { TodayToggle } from '@/components/today-toggle';
import { nav } from '@/lib/nav';
import type { Issue, IssueRef } from '@/lib/types';
import { COPY_LINK_KEYS } from './constants';


/** "App › #12 › #123" on the left; Today, copy link and the ⋯ menu on the right. */
export function TopBar({
	issue,
	parent,
	embedded,
	closed,
	inToday,
	idCopied,
	onCopyId,
	onCopyLink,
	onShortcuts,
	onTrash
}: {
	issue: Issue;
	parent: IssueRef | null;
	/** in the list's side panel: its header has close / open full page, so no back link */
	embedded: boolean;
	closed: boolean;
	inToday: boolean;
	idCopied: boolean;
	onCopyId: () => void;
	onCopyLink: () => void;
	onShortcuts: () => void;
	onTrash: () => void;
}) {
	return (
		<div className="flex h-8 items-center gap-2 text-[13px]">
			{!embedded && (
				<Tooltip>
					<TooltipTrigger
						render={
							<Link
								to={nav.listUrl}
								aria-label="Back to issues"
								className="-ml-1.5 inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors duration-150 hover:bg-muted hover:text-foreground"
							/>
						}
					>
						<HugeiconsIcon icon={ArrowLeft02Icon} strokeWidth={2} className="size-4" />
					</TooltipTrigger>
					<TooltipContent>
						Back to issues <Kbd>Esc</Kbd>
					</TooltipContent>
				</Tooltip>
			)}
			<Breadcrumb className="min-w-0">
				<BreadcrumbList className="flex-nowrap gap-1 text-[13px] sm:gap-1.5">
					<BreadcrumbItem className="min-w-0">
						<BreadcrumbLink
							render={<Link to={nav.listUrl} />}
							className="inline-flex min-w-0 items-center gap-1.5 text-muted-foreground"
						>
							{issue.appId !== null && <AppDot color={issue.appColor} />}
							<span className="truncate">{issue.appId === null ? 'Inbox' : issue.appName}</span>
						</BreadcrumbLink>
					</BreadcrumbItem>
					{parent && (
						<>
							<BreadcrumbSeparator />
							<BreadcrumbItem className="min-w-0">
								<IssueRefLink id={parent.id} className="max-w-48 truncate font-normal text-muted-foreground hover:text-foreground">
									#{parent.id} <span className="max-sm:hidden">{parent.title}</span>
								</IssueRefLink>
							</BreadcrumbItem>
						</>
					)}
					<BreadcrumbSeparator />
					<BreadcrumbItem>
						<BreadcrumbPage>
							<Tooltip>
								<TooltipTrigger
									render={
										<Button
											variant="ghost"
											size="xs"
											className="group/id -mx-1 gap-1 px-1 text-[13px] font-medium tabular-nums"
											aria-label={`Copy issue ID #${issue.id}`}
											aria-keyshortcuts="i"
											onClick={onCopyId}
										/>
									}
								>
									#{issue.id}
									<HugeiconsIcon
										icon={idCopied ? Tick02Icon : Copy01Icon}
										strokeWidth={2}
										className={
											idCopied
												? 'text-green-600 dark:text-green-400'
												: 'opacity-0 transition-opacity duration-150 group-hover/id:opacity-60'
										}
									/>
								</TooltipTrigger>
								<TooltipContent>
									Copy ID <Kbd>i</Kbd>
								</TooltipContent>
							</Tooltip>
						</BreadcrumbPage>
					</BreadcrumbItem>
				</BreadcrumbList>
			</Breadcrumb>

			<div className="ml-auto flex shrink-0 items-center gap-0.5">
				{!closed && <TodayToggle issueId={issue.id} selected={inToday} shortcut="*" compact className="size-7 min-w-7 px-0" />}
				<Tooltip>
					<TooltipTrigger
						render={
							<Button
								variant="ghost"
								size="icon-sm"
								className="text-muted-foreground"
								aria-label="Copy link"
								aria-keyshortcuts="y Control+Shift+C Meta+Shift+C"
								onClick={onCopyLink}
							/>
						}
					>
						<LinkIcon />
					</TooltipTrigger>
					<TooltipContent>
						Copy link <Kbd>{COPY_LINK_KEYS}</Kbd>
					</TooltipContent>
				</Tooltip>
				<DropdownMenu>
					<Tooltip>
						<DropdownMenuTrigger
							render={
								<TooltipTrigger
									render={
										<Button variant="ghost" size="icon-sm" className="text-muted-foreground" aria-label="More actions" />
									}
								/>
							}
						>
							<HugeiconsIcon icon={MoreHorizontalIcon} strokeWidth={2} />
						</DropdownMenuTrigger>
						<TooltipContent>More actions</TooltipContent>
					</Tooltip>
					<DropdownMenuContent align="end" className="w-52">
						<DropdownMenuItem onClick={onCopyId}>
							<CopyIcon />
							Copy ID <DropdownMenuShortcut>i</DropdownMenuShortcut>
						</DropdownMenuItem>
						<DropdownMenuItem onClick={onCopyLink}>
							<LinkIcon />
							Copy link <DropdownMenuShortcut>{COPY_LINK_KEYS}</DropdownMenuShortcut>
						</DropdownMenuItem>
						<DropdownMenuItem onClick={onShortcuts}>
							<CommandPaletteIcon />
							Keyboard shortcuts <DropdownMenuShortcut>?</DropdownMenuShortcut>
						</DropdownMenuItem>
						<DropdownMenuSeparator />
						<DropdownMenuItem variant="destructive" onClick={onTrash}>
							<TrashIcon />
							Move to Trash…
						</DropdownMenuItem>
					</DropdownMenuContent>
				</DropdownMenu>
			</div>
		</div>
	);
}
