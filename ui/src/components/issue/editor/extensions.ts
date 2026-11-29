import { Extension, type Editor, type Extensions, type Range } from '@tiptap/core';
import { PluginKey } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import TaskList from '@tiptap/extension-task-list';
import TaskItem from '@tiptap/extension-task-item';
import Image from '@tiptap/extension-image';
import { TableKit } from '@tiptap/extension-table';
import { Markdown } from '@tiptap/markdown';
import Suggestion, { type SuggestionOptions, type SuggestionProps } from '@tiptap/suggestion';
import {
	CodeIcon,
	Heading01Icon,
	Heading02Icon,
	Heading03Icon,
	Image01Icon,
	LeftToRightListBulletIcon,
	LeftToRightListNumberIcon,
	MinusSignIcon,
	QuoteDownIcon,
	TableIcon,
	TaskDone01Icon
} from '@hugeicons/core-free-icons';
import { searchIssues } from '../search';
import { IssueRefs } from './issue-refs';
import type { MenuItem, MenuStore } from './menu-store';

interface SlashItem extends MenuItem {
	run: (editor: Editor, range: Range) => void;
}

/** What the `/` menu offers; `keywords` widen the filter. */
function slashItems(pickImage: (() => void) | null): (SlashItem & { keywords: string })[] {
	const block = (editor: Editor, range: Range) => editor.chain().focus().deleteRange(range);
	const items: (SlashItem & { keywords: string })[] = [
		{
			id: 'h1',
			group: 'Text',
			label: 'Heading 1',
			hint: '#',
			icon: Heading01Icon,
			keywords: 'title big',
			run: (e, r) => block(e, r).setNode('heading', { level: 1 }).run()
		},
		{
			id: 'h2',
			group: 'Text',
			label: 'Heading 2',
			hint: '##',
			icon: Heading02Icon,
			keywords: 'subtitle',
			run: (e, r) => block(e, r).setNode('heading', { level: 2 }).run()
		},
		{
			id: 'h3',
			group: 'Text',
			label: 'Heading 3',
			hint: '###',
			icon: Heading03Icon,
			keywords: 'small',
			run: (e, r) => block(e, r).setNode('heading', { level: 3 }).run()
		},
		{
			id: 'ul',
			group: 'Lists',
			label: 'Bulleted list',
			hint: '-',
			icon: LeftToRightListBulletIcon,
			keywords: 'bullet unordered',
			run: (e, r) => block(e, r).toggleBulletList().run()
		},
		{
			id: 'ol',
			group: 'Lists',
			label: 'Numbered list',
			hint: '1.',
			icon: LeftToRightListNumberIcon,
			keywords: 'ordered',
			run: (e, r) => block(e, r).toggleOrderedList().run()
		},
		{
			id: 'task',
			group: 'Lists',
			label: 'Task list',
			hint: '[]',
			icon: TaskDone01Icon,
			keywords: 'todo checkbox check',
			run: (e, r) => block(e, r).toggleTaskList().run()
		},
		{
			id: 'code',
			group: 'Blocks',
			label: 'Code block',
			hint: '```',
			icon: CodeIcon,
			keywords: 'snippet pre',
			run: (e, r) => block(e, r).toggleCodeBlock().run()
		},
		{
			id: 'quote',
			group: 'Blocks',
			label: 'Quote',
			hint: '>',
			icon: QuoteDownIcon,
			keywords: 'blockquote',
			run: (e, r) => block(e, r).toggleBlockquote().run()
		},
		{
			id: 'hr',
			group: 'Blocks',
			label: 'Divider',
			hint: '---',
			icon: MinusSignIcon,
			keywords: 'rule line separator hr',
			run: (e, r) => block(e, r).setHorizontalRule().run()
		},
		{
			id: 'table',
			group: 'Blocks',
			label: 'Table',
			icon: TableIcon,
			keywords: 'grid',
			run: (e, r) => block(e, r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
		}
	];
	if (pickImage)
		items.push({
			id: 'image',
			group: 'Media',
			label: 'Image',
			hint: 'upload',
			icon: Image01Icon,
			keywords: 'picture screenshot upload file photo',
			run: (e, r) => {
				block(e, r).run();
				pickImage();
			}
		});
	return items;
}

/** Feeds a suggestion plugin's lifecycle into the editor's MenuStore. */
function toMenu<T extends MenuItem>(store: MenuStore, kind: 'slash' | 'issue'): SuggestionOptions<T>['render'] {
	return () => {
		let lastQuery: string | null = null;
		const update = (p: SuggestionProps<T>) => {
			// `# ` at the start of a line is a heading, not an issue mention: wait for a character
			const atLineStart = p.editor.state.doc.resolve(p.range.from).parentOffset === 0;
			const hidden = kind === 'issue' && (!p.items.length || (!p.query && atLineStart));
			const c = p.editor.view.coordsAtPos(p.range.from);
			store.set({
				open: !hidden,
				kind,
				items: p.items,
				index: p.query === lastQuery ? Math.min(store.state.index, Math.max(p.items.length - 1, 0)) : 0,
				anchor: { left: c.left, top: c.top, height: c.bottom - c.top },
				select: (item) => p.command(item as T)
			});
			lastQuery = p.query;
		};
		return {
			onStart: update,
			onUpdate: update,
			onExit: () => store.close(),
			onKeyDown: ({ event }) => {
				if (!store.state.open) return false;
				if (event.key === 'ArrowDown' || (event.key === 'n' && event.ctrlKey)) {
					store.move(1);
					return true;
				}
				if (event.key === 'ArrowUp' || (event.key === 'p' && event.ctrlKey)) {
					store.move(-1);
					return true;
				}
				if (event.key === 'Enter' || event.key === 'Tab') return store.pick();
				if (event.key === 'Escape') {
					store.close();
					return true;
				}
				return false;
			}
		};
	};
}

export interface EditorOptions {
	placeholder: string;
	store: MenuStore;
	/** offer "Image" in the `/` menu (runs `store.handlers.pickImage`) */
	images: boolean;
}

/** Everything the description and comment editors share. */
export function editorExtensions(o: EditorOptions): Extensions {
	const slash = slashItems(o.images ? () => o.store.handlers.pickImage?.() : null);
	const SlashCommand = Extension.create({
		name: 'slashCommand',
		addProseMirrorPlugins() {
			return [
				Suggestion<SlashItem>({
					editor: this.editor,
					pluginKey: new PluginKey('slashCommand'),
					char: '/',
					items: ({ query }) => {
						const q = query.toLowerCase();
						return slash.filter((i) => `${i.label} ${i.keywords}`.toLowerCase().includes(q));
					},
					command: ({ editor, range, props }) => props.run(editor, range),
					render: toMenu<SlashItem>(o.store, 'slash')
				})
			];
		}
	});

	const IssueMention = Extension.create({
		name: 'issueMention',
		addProseMirrorPlugins() {
			return [
				Suggestion<MenuItem>({
					editor: this.editor,
					pluginKey: new PluginKey('issueMention'),
					char: '#',
					items: async ({ query }) => {
						// `##` on the way to a heading
						if (query.startsWith('#')) return [];
						try {
							const issues = await searchIssues(query);
							return issues.map((i) => ({ id: String(i.id), label: i.title, hint: `#${i.id}`, group: i.statusName }));
						} catch {
							return [];
						}
					},
					// plain `#123` text: issue-refs.ts shows it as a link here, markdown.tsx when rendering
					command: ({ editor, range, props }) =>
						editor.chain().focus().insertContentAt(range, `#${props.id} `).run(),
					render: toMenu<MenuItem>(o.store, 'issue')
				})
			];
		}
	});

	const Keys = Extension.create({
		name: 'issueKeys',
		addKeyboardShortcuts() {
			return {
				'Mod-Enter': () => {
					// without a submit handler (the description) Mod+Enter just leaves the editor
					const submit = o.store.handlers.onSubmit;
					if (submit) submit();
					else this.editor.commands.blur();
					return true;
				},
				Escape: () => !o.store.state.open && this.editor.commands.blur()
			};
		}
	});

	return [
		StarterKit.configure({
			heading: { levels: [1, 2, 3] },
			link: { openOnClick: false, autolink: true, HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' } }
		}),
		Placeholder.configure({ placeholder: o.placeholder }),
		TaskList,
		TaskItem.configure({ nested: true }),
		Image.configure({ HTMLAttributes: { loading: 'lazy' } }),
		TableKit.configure({ table: { resizable: false } }),
		Markdown.configure({ markedOptions: { gfm: true } }),
		SlashCommand,
		IssueMention,
		IssueRefs.configure({ open: (id) => o.store.handlers.openIssue?.(id) }),
		Keys
	];
}
