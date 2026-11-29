import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { IssueRef } from '@/components/issue-ref';
import { cn } from '@/lib/utils';

/** The bits of the mdast tree the `#123` plugin touches. */
interface MdNode {
	type: string;
	value?: string;
	url?: string;
	children?: MdNode[];
}

/** `#123` not glued to a word, a path or another `#` */
const ISSUE_REF = /(?<![\w/#&])#(\d+)\b/g;
/** never look inside these: code, existing links and headings keep their text */
const SKIP = new Set(['code', 'inlineCode', 'link', 'linkReference', 'definition', 'heading', 'html']);
const ISSUE_HREF = /^\/issues\/(\d+)$/;

function splitRefs(text: string): MdNode[] | null {
	const out: MdNode[] = [];
	let last = 0;
	for (const m of text.matchAll(ISSUE_REF)) {
		if (m.index > last) out.push({ type: 'text', value: text.slice(last, m.index) });
		out.push({ type: 'link', url: `/issues/${m[1]}`, children: [{ type: 'text', value: m[0] }] });
		last = m.index + m[0].length;
	}
	if (!out.length) return null;
	if (last < text.length) out.push({ type: 'text', value: text.slice(last) });
	return out;
}

function linkRefs(node: MdNode) {
	if (!node.children || SKIP.has(node.type)) return;
	node.children = node.children.flatMap((child) => {
		if (child.type === 'text' && child.value) return splitRefs(child.value) ?? [child];
		linkRefs(child);
		return [child];
	});
}

/** remark plugin: plain-text `#123` becomes a link to /issues/123 (rendered as an IssueRef below). */
function remarkIssueRefs() {
	return (tree: unknown) => linkRefs(tree as MdNode);
}

/**
 * GitHub-flavoured Markdown for descriptions and comments. Raw HTML is shown as text
 * (react-markdown never renders it) and unsafe URLs are dropped by its default urlTransform.
 * Single newlines are kept as line breaks, like the old tracker. `#123` previews the issue on hover.
 */
export function Markdown({ source, className }: { source: string; className?: string }) {
	return (
		<div className={cn('markdown text-sm leading-relaxed', className)}>
			<ReactMarkdown
				remarkPlugins={[remarkGfm, remarkIssueRefs]}
				components={{
					a: ({ node: _node, href, children, ...props }) => {
						const issue = href?.match(ISSUE_HREF);
						if (issue) return <IssueRef id={Number(issue[1])}>{children}</IssueRef>;
						return (
							<a {...props} href={href} target="_blank" rel="noopener noreferrer">
								{children}
							</a>
						);
					},
					// pasted screenshots live at /attachments/<id>; load them as they scroll in
					img: ({ node: _node, alt, ...props }) => <img {...props} alt={alt ?? ''} loading="lazy" className="rounded-md" />
				}}
			>
				{source.replace(/([^\n])\n(?!\n)/g, '$1  \n')}
			</ReactMarkdown>
		</div>
	);
}
