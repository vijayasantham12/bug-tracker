export const TYPES = ['bug', 'feature', 'task', 'improvement'] as const;
export type IssueType = (typeof TYPES)[number];

export const TYPE_LABEL: Record<IssueType, string> = {
	bug: 'Bug',
	feature: 'Feature',
	task: 'Task',
	improvement: 'Improve'
};

export const PRIORITIES = [
	{ value: 0, label: 'Urgent', short: 'P0' },
	{ value: 1, label: 'High', short: 'P1' },
	{ value: 2, label: 'Normal', short: 'P2' },
	{ value: 3, label: 'Low', short: 'P3' }
] as const;

export const SIZES = ['xs', 's', 'm', 'l', 'xl'] as const;
export type Size = (typeof SIZES)[number];

export const SEVERITIES = [
	{ value: 'critical', label: 'Critical' },
	{ value: 'major', label: 'Major' },
	{ value: 'minor', label: 'Minor' },
	{ value: 'trivial', label: 'Trivial' }
] as const;
export type Severity = (typeof SEVERITIES)[number]['value'];

export const ENVIRONMENTS = [
	{ value: 'production', label: 'Production', short: 'prod' },
	{ value: 'staging', label: 'Staging', short: 'staging' },
	{ value: 'local', label: 'Local', short: 'local' }
] as const;
export type Environment = (typeof ENVIRONMENTS)[number]['value'];

/**
 * Closing a repeating issue creates the next one, due one interval later. The open list keeps
 * it under "Upcoming" until it is `leadDays` from due (null: always shown).
 */
export const REPEATS = [
	{ value: 'daily', label: 'Daily', interval: '1 day', leadDays: null },
	{ value: 'weekly', label: 'Weekly', interval: '1 week', leadDays: 2 },
	{ value: 'monthly', label: 'Monthly', interval: '1 month', leadDays: 7 },
	{ value: 'quarterly', label: 'Quarterly', interval: '3 months', leadDays: 14 },
	{ value: 'yearly', label: 'Yearly', interval: '1 year', leadDays: 30 }
] as const;
export type Repeat = (typeof REPEATS)[number]['value'];

/** What the issue page offers; stored as (from, to, kind) in issue_relations. */
export const RELATION_KINDS = [
	{ value: 'relates', label: 'related to' },
	{ value: 'blocks', label: 'blocks' },
	{ value: 'blocked_by', label: 'blocked by' },
	{ value: 'duplicates', label: 'duplicates' },
	{ value: 'duplicated_by', label: 'duplicated by' }
] as const;
export type RelationKind = (typeof RELATION_KINDS)[number]['value'];

export interface App {
	id: number;
	name: string;
	color: string;
	archived: boolean;
	openCount: number;
	totalCount: number;
}

/** A module of one app: a "done when" description, pieces of work (hill chart) and issues. */
export interface Milestone {
	id: number;
	appId: number;
	name: string;
	/** markdown; its first line is the "done when" sentence */
	description: string;
	dueDate: string | null;
	done: boolean;
	doneAt: string | null;
	createdAt: string;
	hillRevision: number;
	openCount: number;
	totalCount: number;
	/** pieces of work in chart order, with their issue counts */
	scopes: ScopeProgress[];
}

/** A hill chart piece with how many of its issues are closed. */
export interface ScopeProgress {
	id: number;
	milestoneId: number;
	name: string;
	color: string;
	position: number;
	openCount: number;
	totalCount: number;
}

export interface HillScope {
	id: number;
	name: string;
	color: string;
	position: number;
}

export interface HillUpdate {
	id: number;
	note: string;
	scopes: HillScope[];
	createdAt: string;
	userName: string | null;
}

export interface Status {
	id: number;
	name: string;
	color: string;
	position: number;
	isClosed: boolean;
	isDefault: boolean;
}

export interface Issue {
	id: number;
	appId: number | null;
	appName: string;
	appColor: string;
	type: IssueType;
	title: string;
	description: string;
	stopped: string;
	nextAction: string;
	statusId: number;
	priority: number;
	labels: string[];
	version: string | null;
	fixedIn: string | null;
	dueDate: string | null;
	milestoneId: number | null;
	milestoneName: string | null;
	/** piece of work (hill chart scope) within the milestone */
	scopeId: number | null;
	scopeName: string | null;
	parentId: number | null;
	size: Size | null;
	severity: Severity | null;
	environment: Environment | null;
	repeat: Repeat | null;
	createdAt: string;
	updatedAt: string;
	closedAt: string | null;
	subtaskCount: number;
	subtaskDone: number;
	/** blocked by at least one open issue */
	isBlocked: boolean;
	/** pending "remind me" (sent to whoever set it) */
	remindAt: string | null;
	commentCount: number;
	attachmentCount: number;
	createdByName: string | null;
}

/** A linked issue as seen from the current one, e.g. "blocked by #12". */
export interface Relation {
	id: number;
	kind: RelationKind;
	otherId: number;
	otherTitle: string;
	otherClosed: boolean;
}

export interface IssueLink {
	id: number;
	url: string;
	title: string | null;
}

/** Minimal issue row for parent / subtask lists. */
export interface IssueRef {
	id: number;
	title: string;
	statusId: number;
	isClosed: boolean;
}

export interface Attachment {
	id: number;
	filename: string;
	mime: string;
	size: number;
	createdAt: string;
}

export interface IssueEvent {
	id: number;
	kind: 'comment' | 'change';
	field: string | null;
	oldValue: string | null;
	newValue: string | null;
	body: string | null;
	userId: number | null;
	userName: string | null;
	createdAt: string;
}

export interface NewIssue {
	title: string;
	description?: string;
	/** App names; unknown names are created. Empty captures one issue in Inbox. */
	apps: string[];
	type?: IssueType;
	priority?: number;
	labels?: string[];
	/** Milestone name; unknown names are created. */
	milestone?: string;
	size?: Size;
	/** YYYY-MM-DD */
	dueDate?: string;
	parentId?: number;
	/** Initial status; defaults to the default status. */
	statusId?: number;
	/** created under each issue made from this item, in the same app and milestone */
	subtasks?: NewSubtask[];
}

export type NewSubtask = Omit<NewIssue, 'apps' | 'milestone' | 'parentId' | 'subtasks'>;

export type IssuePatch = Partial<{
	title: string;
	description: string;
	stopped: string;
	nextAction: string;
	appId: number | null;
	type: IssueType;
	statusId: number;
	priority: number;
	labels: string[];
	version: string | null;
	fixedIn: string | null;
	dueDate: string | null;
	milestoneId: number | null;
	scopeId: number | null;
	parentId: number | null;
	size: Size | null;
	severity: Severity | null;
	environment: Environment | null;
	repeat: Repeat | null;
	/** ISO time for "remind me", or null to cancel; handled outside updateIssue */
	remindAt: string | null;
}>;

/** A named list URL. */
export interface SavedView {
	id: number;
	name: string;
	/** query string including the leading "?", or "" for the default list */
	query: string;
}

export type Role = 'admin' | 'member';

export interface User {
	id: number;
	email: string;
	name: string;
	role: Role;
}

/** An open issue whose title looks like one being typed (duplicate hint). */
export interface SimilarIssue {
	id: number;
	title: string;
	statusName: string;
}

/** Compact search result for the global command palette. */
export interface SearchIssue {
	id: number;
	title: string;
	appName: string;
	appColor: string;
	statusName: string;
	isClosed: boolean;
	nextAction: string;
}

/** Per-user notification switches; missing keys fall back to NOTIFY_DEFAULTS. */
export interface NotifyPrefs {
	/** "remind me" on an issue */
	reminders: boolean;
	/** daily summary: due today, overdue, milestones due tomorrow */
	digest: boolean;
	/** HH:MM in the user's timezone */
	digestTime: string;
	/** an issue's last open blocker was closed */
	unblocked: boolean;
	/** someone else commented on an issue you created or commented on */
	comments: boolean;
	/** someone else changed the status of an issue you created */
	status: boolean;
	/** someone else filed (or escalated) a critical/major production bug */
	prodBugs: boolean;
}

export const NOTIFY_DEFAULTS: NotifyPrefs = {
	reminders: true,
	digest: true,
	digestTime: '09:00',
	unblocked: true,
	comments: true,
	status: true,
	prodBugs: true
};

export interface PushDevice {
	id: number;
	device: string | null;
	createdAt: string;
}

export interface InboxNotification {
	id: number;
	title: string;
	body: string;
	url: string;
	createdAt: string;
	readAt: string | null;
}

/** A recoverable issue; its original fields and related records stay in place. */
export interface TrashedIssue {
	id: number;
	title: string;
	appName: string;
	description: string;
	stopped: string;
	nextAction: string;
	deletedAt: string;
	expiresAt: string;
	parentId: number | null;
	deletedWithParent: number | null;
	trashedParentId: number | null;
}

/** Closed issue in the Done log, with its local closing day. */
export type DoneIssue = Issue & { closedDay: string };

/** GET /api/bootstrap: what every signed-in page needs (was the SvelteKit layout load). */
export interface Bootstrap {
	user: User;
	apps: App[];
	statuses: Status[];
	milestones: Milestone[];
	attachmentsEnabled: boolean;
	unreadCount: number;
	inboxCount: number;
	todayIds: number[];
}

export interface IssueList {
	issues: Issue[];
	total: number;
	upcoming: number;
}

export interface IssueDetail {
	issue: Issue;
	events: IssueEvent[];
	attachments: Attachment[];
	subtasks: IssueRef[];
	links: IssueLink[];
	relations: Relation[];
	parent: IssueRef | null;
}

export interface DashboardData {
	inProgress: Issue[];
	upNext: Issue[];
	quickWins: Issue[];
	shipped: Issue[];
	fires: { open: number; prodBugs: number; overdue: number; dueWeek: number; blocked: number; stale: number; aging: number };
	trend: { week: string; created: number; closed: number }[];
	milestones: {
		id: number;
		appName: string;
		name: string;
		dueDate: string | null;
		total: number;
		done: number;
		openBugs: number;
		openFeatures: number;
		openOther: number;
	}[];
	perApp: { id: number; name: string; color: string; open: number; bugs: number; urgent: number }[];
	today: Issue[];
}

export interface DoneData {
	issues: DoneIssue[];
	today: string;
	hasOlder: boolean;
	weeks: number;
	app: string | null;
	maxWeeks: number;
}

export interface MilestoneDetail {
	milestone: Milestone;
	scopes: HillScope[];
	updates: HillUpdate[];
	/** every issue in the milestone, open first */
	issues: Issue[];
}

export interface TrashData {
	issues: TrashedIssue[];
	total: number;
	page: number;
	pageSize: number;
	retentionDays: number;
}

export interface ApiToken {
	id: number;
	name: string;
	createdAt: string;
	lastUsedAt: string | null;
}

export interface Invite {
	id: number;
	email: string | null;
	role: Role;
	createdAt: string;
	expiresAt: string;
}

export interface BackupInfo {
	at: string;
	key: string;
	size: number;
}

export interface SettingsData {
	tokens: ApiToken[];
	captureUrl: string;
	mcpUrl: string;
	notify: NotifyPrefs & { timezone: string | null };
	devices: PushDevice[];
	pushKey: string;
	/** admins only; empty for members */
	users: (User & { createdAt: string })[];
	invites: Invite[];
	backup: { enabled: boolean; last: BackupInfo | null; error: string | null } | null;
}
