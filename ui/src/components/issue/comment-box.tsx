import { useRef, useState, type RefObject } from 'react';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { addComment } from '@/lib/optimistic';
import { cn } from '@/lib/utils';
import { preloadEditor } from './editor/load';
import { MarkdownEditor, type EditorHandle } from './editor/markdown-editor';
import { MOD_KEY } from './constants';
import { useReportDirty } from './hooks';

const PLACEHOLDER = 'Leave a comment…';

/**
 * Comment composer: a one-line box that grows into the rich editor on focus. Ctrl/⌘+Enter
 * sends; the box clears right away and gets the text back if the post fails.
 */
export function CommentBox({
	issueId,
	attachmentsEnabled,
	inputRef,
	onUploading
}: {
	issueId: number;
	attachmentsEnabled: boolean;
	inputRef: RefObject<EditorHandle | null>;
	onUploading: (delta: number) => void;
}) {
	const [comment, setComment] = useState('');
	const [focused, setFocused] = useState(false);
	const [sending, setSending] = useState(false);
	const box = useRef<HTMLDivElement>(null);
	useReportDirty('comment', !!comment.trim());
	const expanded = focused || !!comment.trim();

	async function send() {
		const body = inputRef.current?.getMarkdown() ?? comment;
		if (!body.trim() || sending) return;
		inputRef.current?.setMarkdown('');
		setComment('');
		setSending(true);
		try {
			await addComment(issueId, body);
		} catch {
			// put it back, ahead of anything typed since
			const cur = inputRef.current?.getMarkdown() ?? '';
			const restored = cur.trim() ? `${body}\n\n${cur}` : body;
			inputRef.current?.setMarkdown(restored);
			setComment(restored);
		} finally {
			setSending(false);
		}
	}

	return (
		<div
			ref={box}
			onPointerEnter={preloadEditor}
			className={cn(
				'cursor-text rounded-lg border bg-card px-3 shadow-xs transition-[box-shadow,border-color] duration-150',
				expanded ? 'border-ring/40 py-2.5 ring-3 ring-ring/10' : 'py-2'
			)}
			onClick={(e) => {
				if (e.target === box.current) inputRef.current?.focus();
			}}
		>
			<MarkdownEditor
				ref={inputRef}
				initial=""
				issueId={issueId}
				attachmentsEnabled={attachmentsEnabled}
				placeholder={PLACEHOLDER}
				ariaLabel="Comment"
				className={cn('text-[13.5px] transition-[min-height] duration-150', expanded ? 'min-h-16' : 'min-h-5')}
				onChange={setComment}
				onFocus={() => setFocused(true)}
				onBlur={() => setFocused(false)}
				onSubmit={() => void send()}
				onUploading={onUploading}
				fallback={
					<Button
						variant="ghost"
						className="h-auto min-h-5 w-full justify-start rounded-none p-0 text-[13.5px] leading-relaxed font-normal text-muted-foreground/70 hover:bg-transparent dark:hover:bg-transparent"
						onClick={() => inputRef.current?.focus()}
					>
						{PLACEHOLDER}
					</Button>
				}
			/>
			{expanded && (
				<div className="mt-2 flex items-center justify-end gap-2">
					<span className="mr-auto text-[11px] text-muted-foreground max-sm:hidden">
						Markdown · <Kbd>/</Kbd> blocks · <Kbd>#</Kbd> issues
					</span>
					<Button
						size="sm"
						disabled={!comment.trim() || sending}
						// keep the editor focused (and expanded) while clicking
						onMouseDown={(e) => e.preventDefault()}
						onClick={() => void send()}
					>
						Comment <Kbd className="bg-primary-foreground/15 text-primary-foreground">{MOD_KEY}↵</Kbd>
					</Button>
				</div>
			)}
		</div>
	);
}
