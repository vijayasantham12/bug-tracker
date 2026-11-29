import { toast } from 'sonner';
import { getJSON, invalidate, upload } from '@/lib/api';
import { issueKey } from '@/lib/optimistic';
import { queryClient } from '@/lib/query';
import type { Attachment, IssueDetail } from '@/lib/types';

/**
 * Uploads files as attachments of the issue and returns the stored attachments, in file order.
 * The upload endpoint only answers `{ ok }`, so the new rows are found by comparing the issue's
 * attachments before and after (newest attachment with the same file name).
 */
export async function uploadInline(issueId: number, files: File[]): Promise<Attachment[]> {
	const key = ['issue', issueId];
	const cached = queryClient.getQueryData<IssueDetail>(key);
	const before = new Set(
		(cached ?? (await getJSON<IssueDetail>(`/api/issues/${issueId}`))).attachments.map((a) => a.id)
	);
	await upload(issueId, files);
	const fresh = await getJSON<IssueDetail>(`/api/issues/${issueId}`);
	queryClient.setQueryData<IssueDetail>(issueKey(issueId), fresh);
	void invalidate([['issues']]);
	const added = fresh.attachments.filter((a) => !before.has(a.id)).sort((a, b) => b.id - a.id);
	const out: Attachment[] = [];
	for (const f of files) {
		const i = added.findIndex((a) => a.filename === f.name);
		if (i >= 0) out.push(...added.splice(i, 1));
	}
	if (out.length < files.length) toast.warning('Uploaded, but could not place every file inline — see Attachments');
	return out;
}

/** Markdown for an uploaded attachment: images inline, anything else as a link. */
export function attachmentMarkdown(a: Attachment) {
	const name = a.filename.replace(/[[\]]/g, '');
	return `${a.mime.startsWith('image/') ? '!' : ''}[${name}](/attachments/${a.id})`;
}
