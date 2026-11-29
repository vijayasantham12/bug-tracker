/**
 * Typography for editor content: the app's `.markdown` rules (index.css) plus what Tiptap's own
 * markup needs — task lists, placeholder, selected images, tables. Kept free of Tiptap imports so the
 * read-only fallback can share it without pulling the editor into the main chunk.
 */
export const PROSE = [
	'markdown text-sm leading-relaxed outline-none break-words',
	'[&_ul[data-type=taskList]]:list-none [&_ul[data-type=taskList]]:pl-0',
	'[&_ul[data-type=taskList]_li]:flex [&_ul[data-type=taskList]_li]:items-start [&_ul[data-type=taskList]_li]:gap-2',
	'[&_ul[data-type=taskList]_li>label]:mt-[0.2em] [&_ul[data-type=taskList]_li>label]:select-none',
	'[&_ul[data-type=taskList]_li>div]:min-w-0 [&_ul[data-type=taskList]_li>div]:flex-1',
	'[&_ul[data-type=taskList]_li[data-checked=true]>div]:text-muted-foreground [&_ul[data-type=taskList]_li[data-checked=true]>div]:line-through',
	'[&_li>p]:m-0',
	'[&_img]:rounded-md [&_img.ProseMirror-selectednode]:ring-2 [&_img.ProseMirror-selectednode]:ring-ring',
	'[&_th]:bg-muted/50 [&_th]:text-left [&_th]:font-medium [&_.selectedCell]:bg-primary/10',
	'[&_.is-editor-empty:first-child]:before:pointer-events-none [&_.is-editor-empty:first-child]:before:float-left',
	'[&_.is-editor-empty:first-child]:before:h-0 [&_.is-editor-empty:first-child]:before:text-muted-foreground/70',
	'[&_.is-editor-empty:first-child]:before:content-[attr(data-placeholder)]'
].join(' ');
