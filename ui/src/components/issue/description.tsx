import { useEffect, useState, type RefObject } from 'react';
import { Markdown } from '@/components/markdown';
import type { Issue, IssuePatch } from '@/lib/types';
import { cn } from '@/lib/utils';
import { MarkdownEditor, type EditorHandle } from './editor/markdown-editor';
import { PROSE } from './editor/prose';
import { useReportDirty } from './hooks';

const AUTOSAVE_MS = 1500;
const PLACEHOLDER = 'Add a description… (type / for blocks, # to mention an issue)';

/**
 * The description as a borderless document: always editable (Tiptap, markdown in and out).
 * Saves a moment after you stop typing and on blur; `e` focuses it. While the editor code loads,
 * the rendered markdown stands in with the same typography.
 */
export function Description({
	issue,
	save,
	attachmentsEnabled,
	editorRef,
	onUploading
}: {
	issue: Issue;
	save: (patch: IssuePatch) => Promise<unknown>;
	attachmentsEnabled: boolean;
	editorRef: RefObject<EditorHandle | null>;
	onUploading: (delta: number) => void;
}) {
	// the editor's markdown after the last user edit; null = untouched since the server value
	const [draft, setDraft] = useState<string | null>(null);
	const [sent, setSent] = useState<string | null>(null);
	const [saving, setSaving] = useState(false);
	const [server, setServer] = useState(issue.description);
	const dirty = draft !== null && draft !== issue.description && draft !== sent;
	useReportDirty('description', dirty);

	// someone else changed it (or our save came back): take it unless we're mid-edit
	if (server !== issue.description) {
		setServer(issue.description);
		if (!dirty) setDraft(null);
	}
	useEffect(() => {
		const editor = editorRef.current;
		if (draft === null && editor && editor.getMarkdown() !== issue.description) editor.setMarkdown(issue.description);
	}, [issue.description, draft, editorRef]);

	function flush() {
		if (draft === null || draft === issue.description || draft === sent) return;
		setSent(draft);
		setSaving(true);
		save({ description: draft })
			.catch(() => setSent(null))
			.finally(() => setSaving(false));
	}

	useEffect(() => {
		if (!dirty) return;
		const t = setTimeout(flush, AUTOSAVE_MS);
		return () => clearTimeout(t);
	});

	const area = 'min-h-24 py-1 text-[14px]';
	return (
		<div className="group/desc relative">
			<MarkdownEditor
				ref={editorRef}
				initial={issue.description}
				issueId={issue.id}
				attachmentsEnabled={attachmentsEnabled}
				placeholder={PLACEHOLDER}
				ariaLabel="Description"
				className={area}
				onChange={setDraft}
				onBlur={flush}
				onUploading={onUploading}
				fallback={
					issue.description.trim() ? (
						<Markdown source={issue.description} className={cn(PROSE, area)} />
					) : (
						<p className={cn(area, 'text-muted-foreground/70')}>{PLACEHOLDER}</p>
					)
				}
			/>
			<p
				className={cn(
					'pointer-events-none absolute -bottom-5 left-0 text-[11px] text-muted-foreground opacity-0 transition-opacity duration-150',
					(dirty || saving) && 'opacity-100'
				)}
				role="status"
			>
				{saving ? 'Saving…' : dirty ? 'Unsaved changes' : ''}
			</p>
		</div>
	);
}
