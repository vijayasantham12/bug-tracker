import { useEffect } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { HugeiconsIcon } from '@hugeicons/react';
import {
	ArrowRightIcon,
	BookmarkIcon,
	CommandPaletteIcon,
	ComposeIcon,
	GearIcon,
	SignOutIcon,
	SunIcon
} from '@primer/octicons-react';
import { ArrowRight01Icon, Search01Icon, UnfoldMoreIcon } from '@hugeicons/core-free-icons';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuShortcut,
	DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { Kbd } from '@/components/ui/kbd';
import {
	Sidebar,
	SidebarContent,
	SidebarFooter,
	SidebarGroup,
	SidebarGroupContent,
	SidebarGroupLabel,
	SidebarHeader,
	SidebarMenu,
	SidebarMenuBadge,
	SidebarMenuButton,
	SidebarMenuItem,
	SidebarRail,
	useSidebar
} from '@/components/ui/sidebar';
import { AppDot } from '@/components/issue-icons';
import { HeaderTip } from '@/components/shell/header-tooltip';
import { modKey } from '@/components/shell/keys';
import { isActive, navLink, type NavLink } from '@/components/shell/nav-links';
import { useUnread } from '@/components/shell/unread';
import { useSignOut } from '@/components/shell/user-menu';
import { getJSON } from '@/lib/api';
import { milestoneLabel } from '@/lib/milestones';
import { nav } from '@/lib/nav';
import type { Bootstrap, SavedView } from '@/lib/types';
import { cn } from '@/lib/utils';


/** Compact Linear-like rows: 28px, 13px text, muted icons. */
const ROW = 'h-7 gap-2.5 text-[13px] [&_svg]:text-sidebar-foreground/60 data-active:[&_svg]:text-sidebar-foreground';
const BADGE = 'top-1! font-normal text-muted-foreground tnum';
const LABEL = 'h-7 px-2 text-[11px] font-medium text-muted-foreground';

const initials = (name: string) =>
	name
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((w) => w[0]!.toUpperCase())
		.join('') || '?';

function NavRow({
	link,
	to,
	active,
	badge,
	badgeLabel
}: {
	link: Pick<NavLink, 'label' | 'icon'> & { href?: string };
	to?: string;
	active: boolean;
	badge?: React.ReactNode;
	badgeLabel?: string;
}) {
	const Glyph = link.icon;
	const hasBadge = badge !== undefined && badge !== null && badge !== false;
	return (
		<SidebarMenuItem>
			<SidebarMenuButton
				isActive={active}
				// the badge sits over the row's right edge: keep long labels (app / milestone) clear of it
				className={cn(ROW, hasBadge && 'pr-12')}
				render={<Link to={to ?? link.href ?? '/'} />}
				tooltip={link.label}
			>
				<Glyph />
				<span className="min-w-0 truncate">{link.label}</span>
			</SidebarMenuButton>
			{hasBadge && (
				<SidebarMenuBadge className={BADGE} aria-label={badgeLabel}>
					{badge}
				</SidebarMenuBadge>
			)}
		</SidebarMenuItem>
	);
}

/** A sidebar section whose label folds it (Views, Apps, Milestones). */
function Section({ label, action, children }: { label: string; action?: React.ReactNode; children: React.ReactNode }) {
	return (
		<Collapsible defaultOpen render={<SidebarGroup className="py-1" />}>
			<SidebarGroupLabel
				className={cn(LABEL, 'w-full hover:bg-sidebar-accent hover:text-sidebar-accent-foreground')}
				render={<CollapsibleTrigger />}
			>
				{label}
				<HugeiconsIcon
					icon={ArrowRight01Icon}
					strokeWidth={2}
					className="ml-1 size-3! transition-transform duration-150 in-data-panel-open:rotate-90"
				/>
			</SidebarGroupLabel>
			{action}
			<CollapsibleContent>
				<SidebarGroupContent>
					<SidebarMenu>{children}</SidebarMenu>
				</SidebarGroupContent>
			</CollapsibleContent>
		</Collapsible>
	);
}

export function AppSidebar({
	data,
	onQuickAdd,
	onSearch,
	onShortcuts
}: {
	data: Bootstrap;
	onQuickAdd: () => void;
	onSearch: () => void;
	onShortcuts: () => void;
}) {
	const { pathname, search, hash } = useLocation();
	const navigate = useNavigate();
	const signOut = useSignOut();
	const params = new URLSearchParams(search);
	const { setOpenMobile, isMobile } = useSidebar();
	const unread = useUnread(data.unreadCount);
	const views = useQuery({ queryKey: ['views'], queryFn: () => getJSON<{ views: SavedView[] }>('/api/views') }).data?.views;
	const apps = data.apps.filter((a) => !a.archived);
	const milestones = data.milestones.filter((m) => !m.done);
	const here = (href: string) => isActive(href, pathname, params);
	const onToday = pathname === '/dashboard' && hash === '#today';
	// Issues goes back to the last list (with its filters), unless that was Triage
	const issuesTo = nav.listUrl.includes('inbox=1') ? '/' : nav.listUrl;
	// a saved view or app link is "the" active row; then Issues isn't highlighted too
	const viewActive = pathname === '/' && !!views?.some((v) => v.query && v.query === search);
	const appActive = pathname === '/' && apps.some((a) => params.get('app') === a.name);

	// phones: the sheet closes after picking a page
	useEffect(() => {
		setOpenMobile(false);
	}, [pathname, search, setOpenMobile]);

	return (
		<Sidebar collapsible="icon">
			<SidebarHeader className="gap-1 pb-1">
				<SidebarMenu>
					<SidebarMenuItem className="flex items-center gap-1">
						<DropdownMenu>
							<DropdownMenuTrigger
								render={
									<SidebarMenuButton className="h-8 min-w-0 flex-1 gap-2 text-[13px] font-medium" aria-label="Workspace menu" />
								}
							>
								<span className="flex size-5 shrink-0 items-center justify-center rounded-[5px] bg-primary text-[10px] font-semibold text-primary-foreground">
									b
								</span>
								<span className="truncate">bugs</span>
								<HugeiconsIcon icon={UnfoldMoreIcon} strokeWidth={2} className="size-3! text-sidebar-foreground/50" />
							</DropdownMenuTrigger>
							<DropdownMenuContent align="start" className="w-60">
								<DropdownMenuGroup>
									<DropdownMenuLabel className="flex items-center gap-2">
										<Avatar size="sm">
											<AvatarFallback>{initials(data.user.name)}</AvatarFallback>
										</Avatar>
										<span className="min-w-0">
											<span className="block truncate text-sm font-medium text-foreground">{data.user.name}</span>
											<span className="block truncate text-xs font-normal">{data.user.email}</span>
										</span>
									</DropdownMenuLabel>
								</DropdownMenuGroup>
								<DropdownMenuSeparator />
								<DropdownMenuItem onClick={() => navigate('/settings')}>
									<GearIcon />
									Settings
									<DropdownMenuShortcut>G S</DropdownMenuShortcut>
								</DropdownMenuItem>
								<DropdownMenuItem onClick={onShortcuts}>
									<CommandPaletteIcon />
									Keyboard shortcuts
									<DropdownMenuShortcut>?</DropdownMenuShortcut>
								</DropdownMenuItem>
								<DropdownMenuSeparator />
								<DropdownMenuItem onClick={signOut}>
									<SignOutIcon />
									Sign out
								</DropdownMenuItem>
							</DropdownMenuContent>
						</DropdownMenu>
						<HeaderTip
							label="Search"
							keys={[modKey, 'K']}
							render={
								<Button
									variant="ghost"
									size="icon-sm"
									className="shrink-0 text-sidebar-foreground/70 group-data-[collapsible=icon]:hidden"
									aria-label="Search issues and commands"
									onClick={onSearch}
								/>
							}
						>
							<HugeiconsIcon icon={Search01Icon} strokeWidth={2} />
						</HeaderTip>
						<HeaderTip
							label="New issue"
							keys={['C']}
							render={
								<Button
									variant="outline"
									size="icon-sm"
									className="shrink-0 bg-background text-sidebar-foreground/80 shadow-xs group-data-[collapsible=icon]:hidden dark:bg-sidebar-accent"
									aria-label="New issue"
									onClick={onQuickAdd}
								/>
							}
						>
							<ComposeIcon />
						</HeaderTip>
					</SidebarMenuItem>
				</SidebarMenu>
			</SidebarHeader>

			<SidebarContent className="gap-0">
				<SidebarGroup className="py-1">
					<SidebarGroupContent>
						<SidebarMenu>
							<NavRow
								link={navLink('Inbox')}
								active={here('/inbox')}
								badge={unread > 0 && (unread > 99 ? '99+' : unread)}
								badgeLabel={`${unread} unread`}
							/>
							<NavRow
								link={navLink('Issues')}
								to={issuesTo}
								active={here('/') && !viewActive && !appActive}
							/>
							<NavRow
								link={navLink('Triage')}
								active={here('/?inbox=1')}
								badge={data.inboxCount > 0 && data.inboxCount}
								badgeLabel={`${data.inboxCount} to triage`}
							/>
							<NavRow
								link={{ label: 'Today', icon: SunIcon }}
								to="/dashboard#today"
								active={onToday}
								badge={data.todayIds.length > 0 && data.todayIds.length}
								badgeLabel={`${data.todayIds.length} for today`}
							/>
							<NavRow link={navLink('Dashboard')} active={here('/dashboard') && !onToday} />
							<NavRow link={navLink('Done')} active={here('/done')} />
						</SidebarMenu>
					</SidebarGroupContent>
				</SidebarGroup>

				{!!views?.length && (
					<Section label="Views">
						{views.map((v) => (
							<NavRow
								key={v.id}
								link={{ label: v.name, icon: BookmarkIcon }}
								to={`/${v.query}`}
								active={pathname === '/' && search === v.query && !!v.query}
							/>
						))}
					</Section>
				)}

				{apps.length > 0 && (
					<Section label="Apps">
						{apps.map((a) => (
							<SidebarMenuItem key={a.id}>
								<SidebarMenuButton
									className={ROW}
									isActive={pathname === '/' && params.get('app') === a.name}
									render={<Link to={`/?${new URLSearchParams({ app: a.name })}`} />}
									tooltip={a.name}
								>
									<span className="flex size-4 shrink-0 items-center justify-center">
										<AppDot color={a.color} />
									</span>
									<span>{a.name}</span>
								</SidebarMenuButton>
								{a.openCount > 0 && (
									<SidebarMenuBadge className={BADGE} aria-label={`${a.openCount} open`}>
										{a.openCount}
									</SidebarMenuBadge>
								)}
							</SidebarMenuItem>
						))}
					</Section>
				)}

				<Section label="Milestones">
					{milestones.map((m) => (
						<NavRow
							key={m.id}
							link={{ label: milestoneLabel(m, data.apps), icon: navLink('Milestones').icon }}
							to={`/milestones/${m.id}`}
							active={pathname === `/milestones/${m.id}`}
							badge={m.totalCount > 0 && `${m.totalCount - m.openCount}/${m.totalCount}`}
							badgeLabel={`${m.totalCount - m.openCount} of ${m.totalCount} done`}
						/>
					))}
					<NavRow
						link={{ label: milestones.length ? 'All milestones' : 'Milestones', icon: ArrowRightIcon }}
						to="/milestones"
						active={pathname === '/milestones'}
					/>
				</Section>
			</SidebarContent>

			<SidebarFooter className="gap-0 pt-1">
				<SidebarMenu>
					<NavRow
						link={navLink('Capture')}
						active={here('/capture')}
						badge={!isMobile && <Kbd className="h-4 min-w-4 text-[10px]">M</Kbd>}
					/>
					<NavRow link={navLink('Shipping guide')} active={here('/guide')} />
					<NavRow link={navLink('Trash')} active={here('/trash')} />
					<NavRow link={navLink('Settings')} active={here('/settings')} />
				</SidebarMenu>
			</SidebarFooter>
			<SidebarRail />
		</Sidebar>
	);
}
