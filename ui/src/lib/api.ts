import type { QueryKey } from '@tanstack/react-query';
import { toast } from 'sonner';
import { queryClient } from './query';

export class ApiError extends Error {
	status: number;
	constructor(message: string, status: number) {
		super(message);
		this.status = status;
	}
}

async function errorMessage(res: Response) {
	return ((await res.json().catch(() => null)) as { message?: string } | null)?.message ?? res.statusText;
}

/** GET JSON; throws ApiError (no toast), for use as a react-query queryFn. */
export async function getJSON<T>(url: string): Promise<T> {
	const res = await fetch(url, { headers: { accept: 'application/json' } });
	if (res.status === 401 && !url.startsWith('/api/auth')) {
		// session expired: let the router send us to /login
		queryClient.setQueryData(['auth'], { user: null, needsSetup: false });
	}
	if (!res.ok) throw new ApiError(await errorMessage(res), res.status);
	return (await res.json()) as T;
}

export interface ApiOptions {
	/**
	 * Queries (key prefixes) to refetch after a success, awaited before the call resolves.
	 * 'all' refetches everything, like SvelteKit's refreshAll: only for rare writes (settings,
	 * statuses, apps, milestones) whose effects are hard to scope. Default: nothing; list what the
	 * write changes, or use the optimistic helpers in optimistic.ts.
	 */
	invalidate?: QueryKey[] | 'all';
	/** toast the error message on failure (default true) */
	toastError?: boolean;
}

/** Refetches the given query prefixes (or every query), resolving when they're done. */
export async function invalidate(keys: QueryKey[] | 'all') {
	if (keys === 'all') await queryClient.invalidateQueries();
	else await Promise.all(keys.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
}

/** JSON request to our API; refetches `invalidate` on success, toasts on failure. */
export async function api<T = { ok: true }>(
	method: string,
	url: string,
	body?: unknown,
	{ invalidate: keys = [], toastError = true }: ApiOptions = {}
): Promise<T> {
	const res = await fetch(url, {
		method,
		headers: { 'content-type': 'application/json', accept: 'application/json' },
		body: body === undefined ? undefined : JSON.stringify(body)
	});
	if (!res.ok) {
		const message = await errorMessage(res);
		if (toastError) toast.error(message);
		throw new ApiError(message, res.status);
	}
	const data = (res.status === 204 ? { ok: true } : await res.json()) as T;
	await invalidate(keys);
	return data;
}

/** Uploads files to an issue; refetches `keys` (default: none) on success, toasts on failure. */
export async function upload(issueId: number, files: File[], keys: QueryKey[] = []) {
	const body = new FormData();
	for (const f of files) body.append('file', f);
	const res = await fetch(`/api/issues/${issueId}/attachments`, { method: 'POST', body });
	if (!res.ok) {
		const message = await errorMessage(res);
		toast.error(message);
		throw new ApiError(message, res.status);
	}
	await invalidate(keys);
}

/**
 * Files from a paste or drop. Clipboard screenshots all arrive as "image.png",
 * so they get a timestamped name instead.
 */
export function filesFrom(dt: DataTransfer | null): File[] {
	if (!dt) return [];
	const stamp = new Date().toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
	return [...dt.files].map((f, i) =>
		f.name === 'image.png' || !f.name
			? new File([f], `screenshot-${stamp}${i ? `-${i}` : ''}.${f.type.split('/')[1] || 'bin'}`, {
					type: f.type
				})
			: f
	);
}
