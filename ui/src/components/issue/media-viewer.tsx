import { HugeiconsIcon } from '@hugeicons/react';
import {
	ArrowLeft01Icon,
	ArrowRight01Icon,
	Cancel01Icon,
	Download01Icon,
	LinkSquare02Icon
} from '@hugeicons/core-free-icons';
import { Button, buttonVariants } from '@/components/ui/button';
import { Dialog, DialogClose, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Kbd } from '@/components/ui/kbd';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import type { Attachment } from '@/lib/types';

/** An icon control with a tooltip (and the key that does the same, if any). */
function Tip({ label, shortcut, control }: { label: string; shortcut?: string; control: React.ReactElement }) {
	return (
		<Tooltip>
			<TooltipTrigger render={control} />
			<TooltipContent>
				{label}
				{shortcut && <Kbd>{shortcut}</Kbd>}
			</TooltipContent>
		</Tooltip>
	);
}

const iconLink = cn(buttonVariants({ variant: 'ghost', size: 'icon-sm' }), 'text-zinc-300 hover:bg-white/10 hover:text-white');

/** Full-screen image/video viewer; ← → step through, Esc closes. `index` null = closed. */
export function MediaViewer({
	items,
	index,
	onIndexChange
}: {
	items: Attachment[];
	index: number | null;
	onIndexChange: (index: number | null) => void;
}) {
	const current = index === null ? undefined : items[index];
	const step = (delta: number) => {
		if (index !== null) onIndexChange((index + delta + items.length) % items.length);
	};

	return (
		<Dialog open={!!current} onOpenChange={(open) => !open && onIndexChange(null)}>
			<DialogContent
				showCloseButton={false}
				className="flex h-[calc(100svh-2rem)] max-w-[calc(100vw-2rem)] flex-col gap-0 bg-black/95 p-0 text-zinc-200 sm:max-w-[calc(100vw-2rem)]"
				onKeyDown={(e) => {
					if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
						e.preventDefault();
						e.stopPropagation();
						step(e.key === 'ArrowLeft' ? -1 : 1);
					}
				}}
			>
				{current && index !== null && (
					<>
						<div className="flex items-center gap-3 px-4 py-2 text-sm">
							<DialogTitle className="truncate text-sm font-normal">{current.filename}</DialogTitle>
							{items.length > 1 && (
								<span className="text-zinc-500">
									{index + 1} / {items.length}
								</span>
							)}
							<Tip
								label="Download"
								control={
									<a href={`/attachments/${current.id}?download`} className={cn(iconLink, 'ml-auto')} aria-label="Download">
										<HugeiconsIcon icon={Download01Icon} strokeWidth={2} />
									</a>
								}
							/>
							<Tip
								label="Open original"
								control={
									<a href={`/attachments/${current.id}`} target="_blank" rel="noopener" className={iconLink} aria-label="Open original">
										<HugeiconsIcon icon={LinkSquare02Icon} strokeWidth={2} />
									</a>
								}
							/>
							<Tip
								label="Close"
								shortcut="Esc"
								control={
									<DialogClose
										render={
											<Button
												variant="ghost"
												size="icon-sm"
												className="text-zinc-300 hover:bg-white/10 hover:text-white"
												aria-label="Close"
												aria-keyshortcuts="Escape"
											/>
										}
									>
										<HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
									</DialogClose>
								}
							/>
						</div>
						{/* clicking the empty area around the media closes the viewer */}
						<div
							className="relative flex min-h-0 flex-1 items-center justify-center p-4"
							onClick={(e) => e.target === e.currentTarget && onIndexChange(null)}
						>
							{current.mime.startsWith('video/') ? (
								<video key={current.id} src={`/attachments/${current.id}`} controls autoPlay className="max-h-full max-w-full" />
							) : (
								<img
									key={current.id}
									src={`/attachments/${current.id}`}
									alt={current.filename}
									className="max-h-full max-w-full object-contain"
								/>
							)}
							{items.length > 1 && (
								<>
									<Tip
										label="Previous"
										shortcut="←"
										control={
											<Button
												variant="ghost"
												size="icon-lg"
												className="absolute top-1/2 left-2 -translate-y-1/2 rounded-full bg-black/50 text-white hover:bg-black/80 hover:text-white"
												aria-label="Previous"
												aria-keyshortcuts="ArrowLeft"
												onClick={() => step(-1)}
											>
												<HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} className="size-6" />
											</Button>
										}
									/>
									<Tip
										label="Next"
										shortcut="→"
										control={
											<Button
												variant="ghost"
												size="icon-lg"
												className="absolute top-1/2 right-2 -translate-y-1/2 rounded-full bg-black/50 text-white hover:bg-black/80 hover:text-white"
												aria-label="Next"
												aria-keyshortcuts="ArrowRight"
												onClick={() => step(1)}
											>
												<HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} className="size-6" />
											</Button>
										}
									/>
								</>
							)}
						</div>
					</>
				)}
			</DialogContent>
		</Dialog>
	);
}
