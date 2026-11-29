import { useLayoutEffect, useState, type RefObject } from 'react';
import { Textarea } from '@/components/ui/textarea';
import type { Issue, IssuePatch } from '@/lib/types';
import { useReportDirty, useServerDraft } from './hooks';

/**
 * The title, edited in place: a borderless textarea that reads as a heading (so focusing it moves
 * nothing). Enter or blur saves, Esc puts the saved title back.
 */
export function TitleRow({
	issue,
	save,
	titleRef
}: {
	issue: Issue;
	save: (patch: IssuePatch) => Promise<unknown>;
	titleRef: RefObject<HTMLTextAreaElement | null>;
}) {
	const [title, setTitle] = useServerDraft(issue.title);
	// handed to save() on blur; counts as saved before the refreshed issue arrives
	const [sent, setSent] = useState<string | null>(null);
	useReportDirty('title', !!title.trim() && title !== issue.title && title !== sent);

	// grow the textarea to fit its wrapped text
	useLayoutEffect(() => {
		const node = titleRef.current;
		if (!node) return;
		const fit = () => {
			node.style.height = 'auto';
			node.style.height = `${node.scrollHeight}px`;
		};
		fit();
		const ro = new ResizeObserver(fit);
		ro.observe(node);
		return () => ro.disconnect();
	}, [title, titleRef]);

	function saveTitle() {
		const next = title.trim();
		if (!next) {
			setTitle(issue.title);
			return;
		}
		setTitle(next);
		setSent(next);
		if (next !== issue.title) save({ title: next }).catch(() => {});
	}

	return (
		// textarea (not input) so long titles wrap; newlines are stripped
		<Textarea
			ref={titleRef}
			rows={1}
			aria-label="Title"
			aria-keyshortcuts="Shift+E"
			value={title}
			placeholder="Issue title"
			onChange={(e) => setTitle(e.currentTarget.value.replace(/[\r\n]+/g, ' '))}
			onBlur={saveTitle}
			onKeyDown={(e) => {
				if (e.key === 'Enter') {
					e.preventDefault();
					e.currentTarget.blur();
				} else if (e.key === 'Escape') {
					e.preventDefault();
					setTitle(issue.title);
					setSent(issue.title);
					requestAnimationFrame(() => titleRef.current?.blur());
				}
			}}
			className="-mx-1 min-h-0 resize-none overflow-hidden rounded-md border-0 bg-transparent px-1 py-0 text-2xl leading-tight font-semibold tracking-tight shadow-none transition-colors duration-150 placeholder:text-muted-foreground/50 focus-visible:ring-0 md:text-2xl dark:bg-transparent"
		/>
	);
}
