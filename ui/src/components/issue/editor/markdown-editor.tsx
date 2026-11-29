import { lazy, Suspense, useImperativeHandle, useRef, useState } from 'react';
import { loadEditor } from './load';
import type { EditorHandle, LazyEditorProps } from './types';

const RichEditor = lazy(loadEditor);

/**
 * The markdown editor, code-split: Tiptap loads on first use and `fallback` shows meanwhile.
 * A `focus()` requested before it loads focuses it once it's there.
 */
export function MarkdownEditor({ fallback, ref, autoFocus, ...props }: LazyEditorProps) {
	const inner = useRef<EditorHandle>(null);
	const [focusOnLoad, setFocusOnLoad] = useState(false);
	useImperativeHandle(
		ref,
		() => ({
			focus: () => (inner.current ? inner.current.focus() : setFocusOnLoad(true)),
			getMarkdown: () => inner.current?.getMarkdown() ?? props.initial,
			setMarkdown: (markdown) => inner.current?.setMarkdown(markdown),
			isEmpty: () => inner.current?.isEmpty() ?? !props.initial.trim()
		}),
		[props.initial]
	);
	return (
		<Suspense fallback={fallback}>
			<RichEditor {...props} ref={inner} autoFocus={autoFocus || focusOnLoad} />
		</Suspense>
	);
}

export type { EditorHandle } from './types';
