import type { Issue } from './types';

/**
 * How many days an open bug may sit before it counts as aging, by priority
 * (urgent, high, normal, low = never). Mirrors `agingBug` in backend/internal/app/issues.go.
 */
export const AGING_DAYS: readonly (number | null)[] = [1, 7, 30, null];

const DAY = 86_400_000;

/** Days since the issue was created, as a whole number. */
export function ageDays(createdAt: string, now = Date.now()) {
	return Math.max(0, Math.floor((now - new Date(createdAt).getTime()) / DAY));
}

/** Compact age: "<1d", "3d", "5w", "4mo", "2y". */
export function shortAge(days: number) {
	if (days < 1) return '<1d';
	if (days < 14) return `${days}d`;
	if (days < 60) return `${Math.floor(days / 7)}w`;
	if (days < 365) return `${Math.floor(days / 30)}mo`;
	return `${Math.floor(days / 365)}y`;
}

/** Age of an open bug and whether it has passed its priority's threshold; null for anything else. */
export function bugAge(issue: Pick<Issue, 'type' | 'priority' | 'createdAt'>, closed: boolean, now = Date.now()) {
	if (issue.type !== 'bug' || closed) return null;
	const days = ageDays(issue.createdAt, now);
	const limit = AGING_DAYS[issue.priority] ?? null;
	return { days, limit, aging: limit !== null && now - new Date(issue.createdAt).getTime() > limit * DAY };
}
