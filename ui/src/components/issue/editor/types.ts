import type { ReactNode, Ref } from 'react';

/** Imperative access to a mounted editor (or, before it loads, to its fallback). */
export interface EditorHandle {
	focus: () => void;
	getMarkdown: () => string;
	/** replaces the content without reporting a change */
	setMarkdown: (markdown: string) => void;
	isEmpty: () => boolean;
}

export interface MarkdownEditorProps {
	/** markdown loaded when the editor mounts; later changes go through `setMarkdown` */
	initial: string;
	issueId: number;
	attachmentsEnabled: boolean;
	placeholder: string;
	ariaLabel: string;
	/** user edits, serialized to markdown */
	onChange?: (markdown: string) => void;
	onFocus?: () => void;
	onBlur?: () => void;
	/** Mod+Enter; without it Mod+Enter (and Esc) just leave the editor */
	onSubmit?: () => void;
	/** +n when n files start uploading, -n when they finish */
	onUploading?: (delta: number) => void;
	/** classes for the editable area, on top of the shared typography */
	className?: string;
	autoFocus?: boolean;
	ref?: Ref<EditorHandle>;
}

export interface LazyEditorProps extends MarkdownEditorProps {
	/** shown until the editor code has loaded */
	fallback: ReactNode;
}
