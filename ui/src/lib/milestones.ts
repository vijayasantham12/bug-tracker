import type { App, Milestone } from './types';

/** A module should finish in 1–3 weeks (see the guide); older open milestones get flagged. */
export const MILESTONE_WARN_DAYS = 21;

const DAY = 86_400_000;

/** Whole days since the milestone started (until it was finished, if done). */
export function milestoneDays(m: Pick<Milestone, 'createdAt' | 'doneAt'>, now = Date.now()) {
	const end = m.doneAt ? new Date(m.doneAt).getTime() : now;
	return Math.max(0, Math.floor((end - new Date(m.createdAt).getTime()) / DAY));
}

const days = (n: number) => `${n} day${n === 1 ? '' : 's'}`;

/** "Started 5 days ago" / "Finished in 12 days", and whether it has run too long. */
export function milestoneAge(m: Pick<Milestone, 'createdAt' | 'doneAt' | 'done'>) {
	const n = milestoneDays(m);
	if (m.done && m.doneAt) return { text: `Finished in ${days(n)}`, overdue: false };
	return {
		text: n === 0 ? 'Started today' : `Started ${days(n)} ago`,
		overdue: !m.done && n > MILESTONE_WARN_DAYS
	};
}

/** Milestone names repeat across apps ("Auth"), so lists outside one app say "app / name". */
export function milestoneLabel(m: Pick<Milestone, 'appId' | 'name'>, apps: Pick<App, 'id' | 'name'>[]) {
	const app = apps.find((a) => a.id === m.appId);
	return app ? `${app.name} / ${m.name}` : m.name;
}

/** The first non-empty line of the description: the "done when" sentence. */
export function doneWhen(description: string) {
	const line = description
		.split('\n')
		.map((l) => l.replace(/^[#>*\-\s]+/, '').trim())
		.find(Boolean);
	return line ?? '';
}

/** Milestones grouped under their app, apps in name order, archived apps last. */
export function groupByApp<M extends Pick<Milestone, 'appId'>>(milestones: M[], apps: App[]) {
	const groups: { app: App; items: M[] }[] = [];
	for (const app of apps) {
		const items = milestones.filter((m) => m.appId === app.id);
		if (items.length) groups.push({ app, items });
	}
	return groups;
}

/** "Auth v1" → "Auth v2"; otherwise "<name> v2". The suggested home for leftovers when finishing. */
export function nextMilestoneName(name: string) {
	const m = /^(.*?)(\d+)$/.exec(name);
	return m ? `${m[1]}${Number(m[2]) + 1}` : `${name} v2`;
}

/** Open milestones of the app with this name (case-insensitive); none without an app. */
export function openMilestonesOf<M extends Pick<Milestone, 'appId' | 'done'>>(
	milestones: M[],
	apps: Pick<App, 'id' | 'name'>[],
	appName: string | null | undefined
) {
	const app = appName ? apps.find((a) => a.name.toLowerCase() === appName.toLowerCase()) : undefined;
	return app ? milestones.filter((m) => m.appId === app.id && !m.done) : [];
}

/**
 * A milestone name typed with an `@app` token, like quick add: "Payments v1 @matchouse".
 * The app is an exact name or an unambiguous prefix; `unknownApp` is set when it matches none.
 */
export function parseMilestoneInput<A extends Pick<App, 'id' | 'name' | 'archived'>>(text: string, apps: A[]) {
	let token: string | null = null;
	const name = text
		.replace(/(^|\s)@([\w.-]*)/g, (_, space: string, app: string) => {
			token = app;
			return space;
		})
		.replace(/\s+/g, ' ')
		.trim();
	if (token === null) return { name, app: undefined, unknownApp: undefined };
	const want = (token as string).toLowerCase();
	const active = apps.filter((a) => !a.archived);
	const exact = active.find((a) => a.name.toLowerCase() === want);
	const prefixed = active.filter((a) => a.name.toLowerCase().startsWith(want));
	const app = exact ?? (prefixed.length === 1 ? prefixed[0] : undefined);
	return { name, app, unknownApp: app || !want ? undefined : (token as string) };
}
