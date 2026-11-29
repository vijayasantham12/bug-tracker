import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { HugeiconsIcon, type IconSvgElement } from '@hugeicons/react';
import {
	ArrowDown01Icon,
	ArrowUp01Icon,
	Cancel01Icon,
	Search01Icon,
	SquareArrowUpRightIcon
} from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Kbd } from '@/components/ui/kbd';
import { Sheet, SheetClose, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { IssueView } from '@/components/issue/issue-view';
import { useKeydown } from '@/hooks/use-hotkey';
import { ApiError } from '@/lib/api';
import { issueQuery } from '@/lib/optimistic';

/** Neighbours of the shown issue in the list's on-screen order (null at either end or when it isn't listed). */
export interface PeekStep {
	prev: number | null;
	next: number | null;
	go: (id: number) => void;
}

/** The issue in a side panel over the list (`?peek=<id>`); the list keeps its scroll and filters. */
export function IssuePeek({ id, onClose, step }: { id: number | null; onClose: () => void; step?: PeekStep }) {
	// keep showing the last issue while the sheet animates out
	const [shown, setShown] = useState(id);
	if (id !== null && id !== shown) setShown(id);
	const navigate = useNavigate();
	// open with focus on the panel body (not the first button), so ↑/↓/PgDn scroll it and no focus ring shows
	const bodyRef = useRef<HTMLDivElement>(null);
	// ⇧Enter: swap the side panel for the full page (ignored while typing in a field or the editor)
	useKeydown((e) => {
		if (id === null || e.key !== 'Enter' || !e.shiftKey || e.metaKey || e.ctrlKey || e.altKey) return;
		if (document.querySelector('[role="menu"], [role="listbox"]')) return;
		e.preventDefault();
		navigate(`/issues/${id}`, { replace: true });
	});
	// j/k: step to the next/previous issue in the list without closing the panel (↑/↓ keep scrolling it).
	// Not while a picker, menu or another dialog over the panel has the keys.
	useKeydown((e) => {
		if (id === null || !step || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return;
		if (e.key !== 'j' && e.key !== 'k') return;
		if (document.querySelector('[role="menu"], [role="listbox"]')) return;
		if (document.querySelectorAll('[role="dialog"], [role="alertdialog"]').length > 1) return;
		const target = e.key === 'j' ? step.next : step.prev;
		e.preventDefault();
		if (target !== null) step.go(target);
	});

	return (
		<Sheet open={id !== null} onOpenChange={(open) => !open && onClose()}>
			<SheetContent
				side="right"
				showCloseButton={false}
				initialFocus={bodyRef}
				className="gap-0 duration-150 data-[side=right]:w-full data-[side=right]:sm:max-w-3xl"
			>
				{shown !== null && (
					<>
						<SheetHeader className="flex-row items-center gap-2 border-b py-2.5">
							<SheetTitle className="text-sm tabular-nums">#{shown}</SheetTitle>
							<SheetDescription className="sr-only">Issue #{shown} in a side panel</SheetDescription>
							{step && (
								<div className="flex items-center">
									<StepButton label="Previous issue" kbd="k" icon={ArrowUp01Icon} to={step.prev} go={step.go} />
									<StepButton label="Next issue" kbd="j" icon={ArrowDown01Icon} to={step.next} go={step.go} />
								</div>
							)}
							<Tooltip>
								<TooltipTrigger
									render={
										<Button
											variant="outline"
											size="sm"
											className="ml-auto"
											aria-keyshortcuts="Shift+Enter"
											render={<Link to={`/issues/${shown}`} replace />}
											nativeButton={false}
										/>
									}
								>
									<HugeiconsIcon icon={SquareArrowUpRightIcon} strokeWidth={2} data-icon="inline-start" />
									Open full page
								</TooltipTrigger>
								<TooltipContent>
									Open full page <Kbd>⇧</Kbd>
									<Kbd>Enter</Kbd>
								</TooltipContent>
							</Tooltip>
							<Tooltip>
								<TooltipTrigger
									render={<SheetClose render={<Button variant="ghost" size="icon-sm" aria-label="Close panel" aria-keyshortcuts="Escape" />} />}
								>
									<HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
								</TooltipTrigger>
								<TooltipContent>
									Close <Kbd>Esc</Kbd>
								</TooltipContent>
							</Tooltip>
						</SheetHeader>
						<div ref={bodyRef} tabIndex={-1} className="min-h-0 flex-1 overflow-y-auto outline-none">
							<PeekBody id={shown} onClose={onClose} />
						</div>
					</>
				)}
			</SheetContent>
		</Sheet>
	);
}

function StepButton({
	label,
	kbd,
	icon,
	to,
	go
}: {
	label: string;
	kbd: string;
	icon: IconSvgElement;
	to: number | null;
	go: (id: number) => void;
}) {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						variant="ghost"
						size="icon-sm"
						aria-label={label}
						aria-keyshortcuts={kbd.toUpperCase()}
						disabled={to === null}
						onClick={() => to !== null && go(to)}
					/>
				}
			>
				<HugeiconsIcon icon={icon} strokeWidth={2} />
			</TooltipTrigger>
			<TooltipContent>
				{label} <Kbd>{kbd}</Kbd>
			</TooltipContent>
		</Tooltip>
	);
}

function PeekBody({ id, onClose }: { id: number; onClose: () => void }) {
	// same cache entry as the issue page and the #id hover previews
	const { data, error } = useQuery({
		...issueQuery(id)
	});

	if (data) return <IssueView key={id} detail={data} onClose={onClose} />;

	if (error) {
		const missing = error instanceof ApiError && error.status === 404;
		return (
			<Empty className="mt-12">
				<EmptyHeader>
					<EmptyMedia variant="icon">
						<HugeiconsIcon icon={Search01Icon} strokeWidth={2} />
					</EmptyMedia>
					<EmptyTitle>{missing ? 'Issue not found' : 'Could not load the issue'}</EmptyTitle>
					<EmptyDescription>{missing ? `#${id} doesn’t exist or is in the Trash.` : error.message}</EmptyDescription>
				</EmptyHeader>
			</Empty>
		);
	}

	return (
		<div className="space-y-3 p-4 md:p-6">
			<Skeleton className="h-4 w-24" />
			<Skeleton className="h-7 w-3/4" />
			<Skeleton className="h-40 w-full" />
			<div className="space-y-2 pt-2">
				{Array.from({ length: 5 }, (_, i) => (
					<Skeleton key={i} className="h-6 w-full" />
				))}
			</div>
		</div>
	);
}
