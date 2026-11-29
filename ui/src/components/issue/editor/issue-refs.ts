import { Extension } from '@tiptap/core';
import type { Node as PMNode } from '@tiptap/pm/model';
import { Plugin, PluginKey } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';

/** `#123` not glued to a word, a path or another `#` (same rule as markdown.tsx) */
const ISSUE_REF = /(?<![\w/#&])#(\d+)\b/g;
/** code, links and headings keep their text, like the read-only renderer */
const SKIP_NODES = new Set(['codeBlock', 'heading']);
const SKIP_MARKS = new Set(['code', 'link']);

function decorate(doc: PMNode): DecorationSet {
	const decorations: Decoration[] = [];
	doc.descendants((node, pos) => {
		if (SKIP_NODES.has(node.type.name)) return false;
		if (!node.isText || !node.text || node.marks.some((m) => SKIP_MARKS.has(m.type.name))) return true;
		for (const m of node.text.matchAll(ISSUE_REF)) {
			const from = pos + m.index;
			decorations.push(
				Decoration.inline(from, from + m[0].length, {
					nodeName: 'a',
					href: `/issues/${m[1]}`,
					'data-issue-ref': m[1],
					// same look as IssueRef in the read-only view
					class: 'font-medium hover:underline'
				})
			);
		}
		return false;
	});
	return DecorationSet.create(doc, decorations);
}

export interface IssueRefsOptions {
	/** in-app navigation to an issue; read at click time */
	open: (id: number) => void;
}

/**
 * Shows plain-text `#123` as a link while editing, without changing the markdown. Clicking one
 * opens the issue when the editor wasn't being edited; while typing, a click just places the
 * cursor and Cmd/Ctrl+click opens it (rich-editor.tsx), like other links.
 */
export const IssueRefs = Extension.create<IssueRefsOptions>({
	name: 'issueRefs',
	addOptions: () => ({ open: () => {} }),
	addProseMirrorPlugins() {
		const open = (id: number) => this.options.open(id);
		let focusedAtPress = false;
		return [
			new Plugin<DecorationSet>({
				key: new PluginKey('issueRefs'),
				state: {
					init: (_, state) => decorate(state.doc),
					apply: (tr, old) => (tr.docChanged ? decorate(tr.doc) : old)
				},
				props: {
					decorations(state) {
						return this.getState(state);
					},
					handleDOMEvents: {
						mousedown: (view) => {
							focusedAtPress = view.hasFocus();
							return false;
						}
					},
					handleClick: (view, _pos, event) => {
						const ref = (event.target as HTMLElement).closest<HTMLElement>('[data-issue-ref]');
						if (!ref || focusedAtPress || event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0)
							return false;
						view.dom.blur();
						open(Number(ref.dataset.issueRef));
						return true;
					}
				}
			})
		];
	}
});
