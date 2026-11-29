import {
	CheckCircleIcon,
	GearIcon,
	GraphIcon,
	InboxIcon,
	IssueOpenedIcon,
	MilestoneIcon,
	NoteIcon,
	RocketIcon,
	StackIcon,
	TrashIcon,
	type Icon
} from '@primer/octicons-react';

export interface NavLink {
	href: string;
	label: string;
	icon: Icon;
	/** second key of the `g` chord */
	chord?: string;
	detail?: string;
	keywords?: string;
}

/** Every section of the app (sidebar, breadcrumb, palette and `g` chords share this list). */
export const NAV_LINKS: NavLink[] = [
	{
		href: '/inbox',
		label: 'Inbox',
		icon: InboxIcon,
		chord: 'i',
		detail: 'Your notifications',
		keywords: 'notifications alerts unread'
	},
	{
		href: '/',
		label: 'Issues',
		icon: IssueOpenedIcon,
		chord: 'l',
		detail: 'Your issue list',
		keywords: 'list all open'
	},
	{
		href: '/?inbox=1',
		label: 'Triage',
		icon: StackIcon,
		chord: 't',
		detail: 'Captures not yet in an app',
		keywords: 'inbox unsorted'
	},
	{
		href: '/dashboard',
		label: 'Dashboard',
		icon: GraphIcon,
		chord: 'd',
		detail: 'What to work on next',
		keywords: 'today focus'
	},
	{
		href: '/done',
		label: 'Done',
		icon: CheckCircleIcon,
		chord: 'o',
		detail: 'What you shipped, by week',
		keywords: 'changelog shipped closed release notes log'
	},
	{
		href: '/milestones',
		label: 'Milestones',
		icon: MilestoneIcon,
		chord: 'm',
		detail: 'Plans and Hill Charts'
	},
	{
		href: '/capture',
		label: 'Capture',
		icon: NoteIcon,
		chord: 'c',
		detail: 'Turn notes into issues',
		keywords: 'meeting notes'
	},
	{
		href: '/guide',
		label: 'Shipping guide',
		icon: RocketIcon,
		chord: 'h',
		detail: 'How to ship alone with this tracker',
		keywords: 'help how to use workflow solo'
	},
	{ href: '/trash', label: 'Trash', icon: TrashIcon, chord: 'x', detail: 'Restore deleted issues' },
	{
		href: '/settings',
		label: 'Settings',
		icon: GearIcon,
		chord: 's',
		detail: 'Manage your tracker',
		keywords: 'preferences apps statuses members'
	}
];

export const navLink = (label: string) => NAV_LINKS.find((l) => l.label === label)!;

/** Is `href` (one of NAV_LINKS) the current section? */
export function isActive(href: string, pathname: string, search: URLSearchParams) {
	const triage = pathname === '/' && search.get('inbox') === '1';
	if (href === '/?inbox=1') return triage;
	if (href === '/') return (pathname === '/' && !triage) || pathname.startsWith('/issues');
	return pathname.startsWith(href);
}
