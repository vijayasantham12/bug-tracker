import { useEffect, useImperativeHandle, useRef, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import { useNavigate } from 'react-router';
import type { JSONContent } from '@tiptap/core';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { filesFrom } from '@/lib/api';
import { cn } from '@/lib/utils';
import { editorExtensions } from './extensions';
import { MenuStore } from './menu-store';
import { PROSE } from './prose';
import { SuggestionMenu } from './suggestion-menu';
import type { MarkdownEditorProps } from './types';
import { attachmentMarkdown, uploadInline } from './upload';

/**
 * Tiptap editing markdown: loads `initial` as markdown and reports edits serialized back to
 * markdown. `/` opens block commands, `#` searches issues, pasted or dropped files upload as
 * attachments and land inline. Loaded lazily (see markdown-editor.tsx).
 */
export default function RichEditor(props: MarkdownEditorProps) {
	const { initial, placeholder, ariaLabel, className, autoFocus, ref } = props;
	// handlers change every render; the editor is built once and reads the latest through this ref
	const latest = useRef(props);
	const [store] = useState(() => new MenuStore());
	const picker = useRef<HTMLInputElement>(null);
	const navigate = useNavigate();
	useEffect(() => {
		latest.current = props;
		store.setHandlers({
			onSubmit: props.onSubmit,
			pickImage: () => picker.current?.click(),
			openIssue: (id) => void navigate(`/issues/${id}`)
		});
	});

	// built once: the editor keeps its first extensions anyway
	const [extensions] = useState(() => editorExtensions({ placeholder, store, images: props.attachmentsEnabled }));

	const editor = useEditor({
		extensions,
		content: initial,
		contentType: 'markdown',
		autofocus: autoFocus ? 'end' : false,
		shouldRerenderOnTransaction: false,
		editorProps: {
			attributes: { class: cn(PROSE, className), 'aria-label': ariaLabel, role: 'textbox', 'aria-multiline': 'true' },
			handlePaste: (view, event) => {
				const files = filesFrom(event.clipboardData);
				if (!files.length) return false;
				void insertFiles(files, view.state.selection.to);
				return true;
			},
			handleDrop: (view, event, _slice, moved) => {
				if (moved || !event.dataTransfer?.files.length) return false;
				event.preventDefault();
				const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
				void insertFiles(filesFrom(event.dataTransfer), pos ?? view.state.selection.to);
				return true;
			},
			// links aren't followed while editing; Cmd/Ctrl+click opens them
			handleClick: (_view, _pos, event) => {
				const a = (event.target as HTMLElement).closest('a');
				if (!a || !(event.metaKey || event.ctrlKey)) return false;
				window.open(a.href, '_blank', 'noopener');
				return true;
			}
		},
		onUpdate: ({ editor }) => latest.current.onChange?.(editor.getMarkdown()),
		onFocus: () => latest.current.onFocus?.(),
		onBlur: () => latest.current.onBlur?.()
	});

	async function insertFiles(files: File[], pos: number) {
		const { issueId, attachmentsEnabled, onUploading } = latest.current;
		if (!files.length || !editor) return;
		if (!attachmentsEnabled) {
			toast.error('Attachments need S3 — see README');
			return;
		}
		onUploading?.(files.length);
		try {
			const uploaded = await uploadInline(issueId, files);
			if (editor.isDestroyed || !uploaded.length) return;
			const nodes = uploaded.flatMap<JSONContent>((a) =>
				a.mime.startsWith('image/')
					? [{ type: 'image', attrs: { src: `/attachments/${a.id}`, alt: a.filename } }]
					: [
							{ type: 'text', text: a.filename, marks: [{ type: 'link', attrs: { href: `/attachments/${a.id}` } }] },
							{ type: 'text', text: ' ' }
						]
			);
			const at = Math.min(pos, editor.state.doc.content.size);
			if (!editor.chain().focus().insertContentAt(at, nodes).run())
				editor.chain().focus().insertContent(uploaded.map(attachmentMarkdown).join('\n'), { contentType: 'markdown' }).run();
		} catch {
			// upload() toasted
		} finally {
			onUploading?.(-files.length);
		}
	}

	useImperativeHandle(
		ref,
		() => ({
			focus: () => editor?.commands.focus('end'),
			getMarkdown: () => editor?.getMarkdown() ?? initial,
			setMarkdown: (markdown) => editor?.commands.setContent(markdown, { contentType: 'markdown', emitUpdate: false }),
			isEmpty: () => editor?.isEmpty ?? !initial.trim()
		}),
		[editor, initial]
	);

	return (
		<>
			<EditorContent editor={editor} />
			<SuggestionMenu store={store} />
			{props.attachmentsEnabled && (
				<Input
					ref={picker}
					type="file"
					accept="image/*"
					multiple
					hidden
					onChange={(e) => {
						const files = [...(e.currentTarget.files ?? [])];
						e.currentTarget.value = '';
						if (editor) void insertFiles(files, editor.state.selection.to);
					}}
				/>
			)}
		</>
	);
}
