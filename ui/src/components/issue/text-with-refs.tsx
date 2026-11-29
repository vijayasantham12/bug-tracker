import { IssueRef } from '@/components/issue-ref';

/** Plain text where every `#123` becomes an IssueRef (hover preview + link). */
export function TextWithRefs({ text }: { text: string }) {
	const parts = text.split(/(?<![\w/#&])#(\d+)\b/);
	// split with a capture group: odd indexes are the issue numbers
	return parts.map((part, i) =>
		i % 2 ? <IssueRef key={i} id={Number(part)} className="text-foreground/80" /> : part
	);
}
