import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useLocation, useNavigate, useNavigation } from 'react-router';
import { HugeiconsIcon } from '@hugeicons/react';
import { ComposeIcon } from '@primer/octicons-react';
import { Search01Icon } from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import { Separator } from '@/components/ui/separator';
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar';
import { AppSidebar } from '@/components/shell/app-sidebar';
import { CommandPalette } from '@/components/shell/command-palette';
import { GotoHint } from '@/components/shell/goto-hint';
import { HeaderBreadcrumb } from '@/components/shell/header-breadcrumb';
import { HeaderTip } from '@/components/shell/header-tooltip';
import { modKey } from '@/components/shell/keys';
import { NAV_LINKS } from '@/components/shell/nav-links';
import { NewMilestoneDialog } from '@/components/shell/new-milestone-dialog';
import { ShellSkeleton } from '@/components/shell/shell-skeleton';
import { NotificationBell } from '@/components/shell/notification-bell';
import { QuickAddDialog } from '@/components/shell/quick-add-dialog';
import { GlobalShortcutsDialog } from '@/components/shell/shortcuts-dialog';
import { ThemeToggle } from '@/components/shell/theme-toggle';
import { UserMenu } from '@/components/shell/user-menu';
import { popupOpen, useKeydown } from '@/hooks/use-hotkey';
import { getJSON } from '@/lib/api';
import { nav } from '@/lib/nav';
import type { Bootstrap } from '@/lib/types';
import { cn } from '@/lib/utils';

/** How long a `g` waits for its second key. */
const CHORD_MS = 1500;

/** Signed-in layout: sidebar nav, slim header (breadcrumb, search, bell, theme), global shortcuts. */
export default function AppShell({ children }: { children: React.ReactNode }) {
	const { data } = useQuery({ queryKey: ['bootstrap'], queryFn: () => getJSON<Bootstrap>('/api/bootstrap') });
	if (!data) return <ShellSkeleton />;
	return <Shell data={data}>{children}</Shell>;
}

function Shell({ data, children }: { data: Bootstrap; children: React.ReactNode }) {
	const location = useLocation();
	const navigate = useNavigate();
	const navigation = useNavigation();
	const params = new URLSearchParams(location.search);
	const [quickOpen, setQuickOpen] = useState(false);
	const [commandOpen, setCommandOpen] = useState(false);
	const [milestoneOpen, setMilestoneOpen] = useState(false);
	const [shortcutsOpen, setShortcutsOpen] = useState(false);
	const [chord, setChord] = useState(false);
	const chordTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
	const onList = location.pathname === '/';
	const onIssue = location.pathname.startsWith('/issues/');
	const fullBleed = location.pathname === '/inbox';

	// navigating closes the palette; the manifest's "Quick add" shortcut opens /?new=1
	useEffect(() => {
		setCommandOpen(false);
		const sp = new URLSearchParams(location.search);
		if (sp.get('new') === '1') {
			sp.delete('new');
			setQuickOpen(true);
			const q = sp.toString();
			navigate({ pathname: location.pathname, search: q ? `?${q}` : '', hash: location.hash }, { replace: true });
		}
	}, [location.pathname, location.search, location.hash, navigate]);

	// Ctrl/Cmd+K works everywhere, even while typing in a field (capture phase)
	useEffect(() => {
		const onCommandKey = (e: KeyboardEvent) => {
			if (e.isComposing || e.altKey || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'k') return;
			e.preventDefault();
			e.stopPropagation();
			// keep a draft in an open quick-add popup
			if (!quickOpen) setCommandOpen((o) => !o);
		};
		window.addEventListener('keydown', onCommandKey, true);
		return () => window.removeEventListener('keydown', onCommandKey, true);
	}, [quickOpen]);

	useEffect(() => () => clearTimeout(chordTimer.current), []);
	function endChord() {
		clearTimeout(chordTimer.current);
		setChord(false);
	}

	// `g` then a letter: capture phase, so the second key never reaches the page (`g i` ≠ copy ID)
	useKeydown(
		(e) => {
			if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing) return;
			if (chord) {
				if (e.key === 'Shift') return;
				endChord();
				const key = e.key.toLowerCase();
				const target =
					key === 'g' ? NAV_LINKS.find((l) => l.href === '/') : NAV_LINKS.find((l) => l.chord === key);
				if (!target) return;
				e.preventDefault();
				e.stopImmediatePropagation();
				navigate(target.href === '/' && !nav.listUrl.includes('inbox=1') ? nav.listUrl : target.href);
				return;
			}
			if (e.key !== 'g' || e.shiftKey || popupOpen()) return;
			e.preventDefault();
			setChord(true);
			chordTimer.current = setTimeout(() => setChord(false), CHORD_MS);
		},
		{ capture: true }
	);

	// single keys; `late` so a page's own binding (list `c`, issue `c`/`m`/`?`) always wins
	useKeydown(
		(e) => {
			if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
			if (quickOpen || commandOpen || milestoneOpen || shortcutsOpen || popupOpen()) return;
			if ((e.key === 'c' || e.key === 'n') && !onList) setQuickOpen(true);
			else if (e.key === 'm' && location.pathname !== '/capture') navigate('/capture');
			else if (e.key === '?' && !onList && !onIssue) setShortcutsOpen(true);
		},
		{ late: true }
	);

	const openQuick = () => {
		setCommandOpen(false);
		setQuickOpen(true);
	};
	const openCommand = () => {
		if (!quickOpen) setCommandOpen(true);
	};

	return (
		<SidebarProvider style={{ '--sidebar-width': '15rem' } as React.CSSProperties}>
			<AppSidebar
				data={data}
				onQuickAdd={openQuick}
				onSearch={openCommand}
				onShortcuts={() => setShortcutsOpen(true)}
			/>
			<SidebarInset className="min-w-0">
				<header className="sticky top-0 z-40 flex h-11 shrink-0 items-center gap-1 border-b bg-background/90 px-2 text-[13px] backdrop-blur supports-backdrop-filter:bg-background/75 md:px-3">
					<HeaderTip
						label="Toggle sidebar"
						keys={[modKey, 'B']}
						render={<SidebarTrigger className="text-muted-foreground" />}
					/>
					<Separator orientation="vertical" className="mx-1.5 my-auto h-4" />
					<HeaderBreadcrumb milestones={data.milestones} />
					<div className="flex shrink-0 items-center gap-0.5 text-muted-foreground">
						<HeaderTip
							label="Search"
							keys={[modKey, 'K']}
							render={
								<Button
									variant="ghost"
									size="icon-sm"
									aria-label="Search issues and commands"
									aria-keyshortcuts="Control+K Meta+K"
									aria-haspopup="dialog"
									aria-expanded={commandOpen}
									onClick={openCommand}
								/>
							}
						>
							<HugeiconsIcon icon={Search01Icon} strokeWidth={2} />
						</HeaderTip>
						<HeaderTip
							label="New issue"
							keys={['C']}
							render={<Button variant="ghost" size="icon-sm" className="md:hidden" aria-label="New issue" onClick={openQuick} />}
						>
							<ComposeIcon />
						</HeaderTip>
						<NotificationBell initialUnread={data.unreadCount} />
						<ThemeToggle />
						{/* desktop: account lives in the sidebar's workspace menu */}
						<div className="md:hidden">
							<UserMenu user={data.user} />
						</div>
					</div>
					{navigation.state === 'loading' && (
						<div
							role="progressbar"
							aria-label="Loading page"
							className="absolute inset-x-0 -bottom-px h-px overflow-hidden"
						>
							<div className="h-full w-1/3 animate-pulse bg-primary/70" />
						</div>
					)}
				</header>
				<div
					className={cn(
						fullBleed ? 'flex min-h-0 flex-1 flex-col' : 'mx-auto w-full max-w-7xl flex-1 px-4 py-4 has-data-board:max-w-none has-data-full-width:max-w-none md:px-6 md:py-5'
					)}
				>
					{children}
				</div>
			</SidebarInset>

			<CommandPalette
				open={commandOpen}
				onOpenChange={setCommandOpen}
				data={data}
				onCreate={() => setQuickOpen(true)}
				onNewMilestone={() => setMilestoneOpen(true)}
				onShortcuts={() => setShortcutsOpen(true)}
			/>
			<NewMilestoneDialog open={milestoneOpen} onOpenChange={setMilestoneOpen} />
			<GlobalShortcutsDialog open={shortcutsOpen} onOpenChange={setShortcutsOpen} />
			<GotoHint show={chord} />
			<QuickAddDialog open={quickOpen} onOpenChange={setQuickOpen} inbox={onList && params.get('inbox') === '1'} />
		</SidebarProvider>
	);
}
