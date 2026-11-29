import { useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { PaperclipIcon } from '@primer/octicons-react';
import { Cancel01Icon, Download01Icon, PlayIcon } from '@hugeicons/core-free-icons';
import { Button, buttonVariants } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { deleteAttachment } from '@/lib/optimistic';
import { fileSize } from '@/lib/format';
import { cn } from '@/lib/utils';
import type { Attachment } from '@/lib/types';
import { ConfirmAction } from './confirm-action';
import { MediaViewer } from './media-viewer';

const isMedia = (mime: string) => mime.startsWith('image/') || mime.startsWith('video/');

export function Attachments({ issueId, attachments }: { issueId: number; attachments: Attachment[] }) {
	const [viewing, setViewing] = useState<number | null>(null);
	const media = attachments.filter((f) => isMedia(f.mime));
	if (!attachments.length) return null;

	return (
		<div className="mt-4">
			<h2 className="mb-1.5 flex items-center gap-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
				<PaperclipIcon className="size-3.5" aria-hidden />
				Attachments · {attachments.length}
			</h2>
			<ul className="flex flex-wrap gap-2">
				{attachments.map((f) => (
					<li key={f.id} className="group relative w-36 overflow-hidden rounded-lg border">
						{isMedia(f.mime) ? (
							<Button
								variant="ghost"
								className="h-auto w-full flex-col items-stretch gap-0 rounded-none p-0 text-left font-normal hover:bg-transparent dark:hover:bg-transparent"
								aria-label={`View ${f.filename}`}
								onClick={() => setViewing(media.findIndex((m) => m.id === f.id))}
							>
								{f.mime.startsWith('video/') ? (
									<div className="relative">
										<video
											src={`/attachments/${f.id}#t=0.1`}
											preload="metadata"
											muted
											className="pointer-events-none h-24 w-full bg-zinc-900 object-cover"
										/>
										<span className="absolute inset-0 flex items-center justify-center text-white/90 drop-shadow">
											<HugeiconsIcon icon={PlayIcon} strokeWidth={2} className="size-10" aria-hidden />
										</span>
									</div>
								) : (
									<img src={`/attachments/${f.id}`} alt={f.filename} loading="lazy" className="h-24 w-full bg-muted object-cover" />
								)}
								<div className="truncate px-1.5 pt-1 text-xs">{f.filename}</div>
							</Button>
						) : (
							<a href={`/attachments/${f.id}`} target="_blank" rel="noopener" className="block">
								<div className="flex h-24 items-center justify-center bg-muted text-xs text-muted-foreground uppercase">
									{f.filename.split('.').pop()?.slice(0, 6) || 'file'}
								</div>
								<div className="truncate px-1.5 pt-1 text-xs">{f.filename}</div>
							</a>
						)}
						<div className="flex items-center px-1.5 pb-1 text-xs text-muted-foreground">
							{fileSize(f.size)}
							<Tooltip>
								<TooltipTrigger
									render={
										<a
											href={`/attachments/${f.id}?download`}
											className={cn(buttonVariants({ variant: 'ghost', size: 'icon-xs' }), 'ml-auto text-muted-foreground')}
											aria-label={`Download ${f.filename}`}
										/>
									}
								>
									<HugeiconsIcon icon={Download01Icon} strokeWidth={2} />
								</TooltipTrigger>
								<TooltipContent>Download</TooltipContent>
							</Tooltip>
							<Tooltip>
								<ConfirmAction
									trigger={
										<TooltipTrigger
											render={
												<Button
													variant="ghost"
													size="icon-xs"
													className="text-muted-foreground opacity-0 group-hover:opacity-100 hover:text-destructive focus-visible:opacity-100"
													aria-label={`Remove ${f.filename}`}
												/>
											}
										/>
									}
									title={`Delete ${f.filename}?`}
									onConfirm={() => deleteAttachment(issueId, f.id).catch(() => {})}
								>
									<HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
								</ConfirmAction>
								<TooltipContent>Remove</TooltipContent>
							</Tooltip>
						</div>
					</li>
				))}
			</ul>
			<MediaViewer items={media} index={viewing} onIndexChange={setViewing} />
		</div>
	);
}
