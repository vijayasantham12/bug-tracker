import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router';
import { useTheme } from 'next-themes';
import { toast } from 'sonner';
import { HugeiconsIcon } from '@hugeicons/react';
import { ArrowLeft01Icon, ArrowRight01Icon } from '@hugeicons/core-free-icons';
import {
	ArrowRightIcon,
	CircleIcon,
	CommandPaletteIcon,
	GraphBarVerticalIcon,
	LinkIcon,
	MilestoneIcon,
	PlusIcon,
	SearchIcon,
	StarIcon,
	SunIcon,
	TrashIcon,
	type Icon
} from '@primer/octicons-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
	Command,
	CommandDialog,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
	CommandShortcut
} from '@/components/ui/command';
import { Kbd } from '@/components/ui/kbd';
import { AppDot } from '@/components/issue-icons';
import { NAV_LINKS } from '@/components/shell/nav-links';
import { THEMES } from '@/components/shell/themes';
import { useCachedIssue, useIssueRouteId } from '@/components/shell/use-cached-issue';
import { issueKey, optimisticIssuePatch, setToday, trashWithUndo } from '@/lib/optimistic';
import { nav } from '@/lib/nav';
import { queryClient } from '@/lib/query';
import { PRIORITIES, type Bootstrap, type SearchIssue } from '@/lib/types';

interface Option {
	id: string;
	label: string;
	detail?: string;
	group: string;
	icon?: Icon;
	color?: string;
	/** shortcut hint shown on the right */
	shortcut?: string;
	keywords?: string;
	/** current value in a picker (shows a check) */
	checked?: boolean;
	/** opens a sub-page instead of closing the palette */
	keepOpen?: boolean;
	run: () => void;
}

/** The leading icon of a palette row. */
function OptionIcon({ icon: Glyph }: { icon: Icon }) {
	return <Glyph className="text-muted-foreground" />;
}

type Page = 'status' | 'priority';
const PAGE_LABEL: Record<Page, string> = { status: 'Change status', priority: 'Change priority' };

type PaletteData = Pick<Bootstrap, 'apps' | 'milestones' | 'statuses' | 'todayIds'>;

/**
 * Ctrl/Cmd+K palette: issues from /api/search (recent ones when empty; "#123" jumps to that
 * issue), actions on the open issue, create, navigation, theme, apps and active milestones.
 */
export function CommandPalette({
	open,
	onOpenChange,
	data,
	onCreate,
	onNewMilestone,
	onShortcuts
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	data: PaletteData;
	onCreate: () => void;
	onNewMilestone: () => void;
	onShortcuts: () => void;
}) {
	return (
		<CommandDialog
			open={open}
			onOpenChange={onOpenChange}
			title="Search issues and commands"
			description="Search issues, apps, or commands"
			className="top-[min(15vh,6rem)] sm:max-w-xl"
		>
			{/* mounted only while open, so every opening starts fresh */}
			{open && (
				<Palette
					data={data}
					onClose={() => onOpenChange(false)}
					onCreate={onCreate}
					onNewMilestone={onNewMilestone}
					onShortcuts={onShortcuts}
				/>
			)}
		</CommandDialog>
	);
}

function Palette({
	data,
	onClose,
	onCreate,
	onNewMilestone,
	onShortcuts
}: {
	data: PaletteData;
	onClose: () => void;
	onCreate: () => void;
	onNewMilestone: () => void;
	onShortcuts: () => void;
}) {
	const { apps, milestones, statuses, todayIds } = data;
	const navigate = useNavigate();
	const { theme = 'system', setTheme } = useTheme();
	const issueId = useIssueRouteId();
	const current = useCachedIssue(issueId)?.issue;
	const [query, setQuery] = useState('');
	const [pages, setPages] = useState<Page[]>([]);
	const page = pages.at(-1);
	const [issues, setIssues] = useState<SearchIssue[]>([]);
	const [loadedQuery, setLoadedQuery] = useState<string | null>(null);
	const [loading, setLoading] = useState(true);
	const [message, setMessage] = useState('');
	const [retry, setRetry] = useState(0);
	const term = query.trim();
	const searching = !page;

	useEffect(() => {
		if (!searching) return;
		const controller = new AbortController();
		setLoading(true);
		setMessage('');
		const timer = setTimeout(
			async () => {
				try {
					const res = await fetch(`/api/search?${new URLSearchParams({ q: term })}`, {
						signal: controller.signal,
						cache: 'no-store'
					});
					if (!res.ok) throw new Error('Search failed');
					const data = (await res.json()) as { issues: SearchIssue[] };
					if (controller.signal.aborted) return;
					setIssues(data.issues);
					setLoadedQuery(term);
				} catch {
					if (!controller.signal.aborted) setMessage('Couldn’t search issues. Try again.');
				} finally {
					if (!controller.signal.aborted) setLoading(false);
				}
			},
			term ? 150 : 0
		);
		return () => {
			clearTimeout(timer);
			controller.abort();
		};
	}, [term, retry, searching]);

	function openPage(p: Page) {
		setPages((s) => [...s, p]);
		setQuery('');
	}

	/** run an API call; api() toasts failures */
	function mutate(fn: () => Promise<unknown>, success: string) {
		fn()
			.then(() => toast.success(success))
			.catch(() => {});
	}

	function moveToTrash(id: number) {
		// leave at once; the server's answer can still put it back
		void trashWithUndo([id], 'Moved to Trash · recover within 30 days', () => {
			queryClient.removeQueries({ queryKey: issueKey(id) });
			toast.success(`Restored #${id}`);
			void navigate(`/issues/${id}`);
		});
		void navigate(nav.listUrl);
	}

	const go = (href: string) => () => void navigate(href);
	const words = term.toLowerCase().split(/\s+/).filter(Boolean);
	const matches = (o: Option) =>
		words.every((w) => `${o.label} ${o.detail ?? ''} ${o.keywords ?? ''}`.toLowerCase().includes(w));

	let options: Option[];
	if (page === 'status' && issueId !== null) {
		options = [...statuses]
			.sort((a, b) => a.position - b.position)
			.map(
				(s): Option => ({
					id: `status-${s.id}`,
					label: s.name,
					group: `#${issueId} status`,
					color: s.color,
					checked: current?.statusId === s.id,
					run: () => mutate(() => optimisticIssuePatch([issueId], { statusId: s.id }), `#${issueId} → ${s.name}`)
				})
			)
			.filter(matches);
	} else if (page === 'priority' && issueId !== null) {
		options = PRIORITIES.map(
			(p): Option => ({
				id: `priority-${p.value}`,
				label: p.label,
				detail: p.short,
				group: `#${issueId} priority`,
				icon: GraphBarVerticalIcon,
				keywords: `p${p.value}`,
				checked: current?.priority === p.value,
				run: () =>
					mutate(() => optimisticIssuePatch([issueId], { priority: p.value }), `#${issueId} priority → ${p.label}`)
			})
		).filter(matches);
	} else {
		const jump = /^#(\d+)$/.exec(term);
		const exact: Option[] = jump
			? [
					{
						id: `open-${jump[1]}`,
						label: `Open #${jump[1]}`,
						detail: 'Go to issue',
						group: 'Go to issue',
						icon: ArrowRightIcon,
						run: go(`/issues/${jump[1]}`)
					}
				]
			: [];

		const local: Option[] = [];
		if (issueId !== null) {
			const status = statuses.find((s) => s.id === current?.statusId);
			const inToday = todayIds.includes(issueId);
			const group = `Issue #${issueId}`;
			local.push(
				{
					id: 'action-status',
					label: 'Change status…',
					detail: status?.name,
					group,
					icon: CircleIcon,
					keepOpen: true,
					keywords: 'state close reopen',
					run: () => openPage('status')
				},
				{
					id: 'action-priority',
					label: 'Change priority…',
					detail: current ? PRIORITIES[current.priority]?.label : undefined,
					group,
					icon: GraphBarVerticalIcon,
					keepOpen: true,
					keywords: 'urgent high normal low',
					run: () => openPage('priority')
				}
			);
			if (inToday || !status?.isClosed)
				local.push({
					id: 'action-today',
					label: inToday ? 'Remove from Today' : 'Add to Today',
					group,
					icon: StarIcon,
					keywords: 'focus',
					run: () =>
						mutate(
							() => setToday(issueId, !inToday),
							inToday ? `Removed #${issueId} from Today` : `Added #${issueId} to Today`
						)
				});
			local.push(
				{
					id: 'action-copy',
					label: 'Copy link',
					group,
					icon: LinkIcon,
					keywords: 'url share clipboard',
					run: () =>
						navigator.clipboard
							.writeText(`${window.location.origin}/issues/${issueId}`)
							.then(() => toast.success('Link copied'))
							.catch(() => toast.error('Couldn’t copy the link'))
				},
				{
					id: 'action-trash',
					label: 'Move to Trash',
					group,
					icon: TrashIcon,
					keywords: 'delete remove',
					run: () => moveToTrash(issueId)
				}
			);
		}
		local.push(
			{
				id: 'create-issue',
				label: 'New issue',
				detail: 'Quick add',
				group: 'Create',
				icon: PlusIcon,
				shortcut: 'C',
				keywords: 'create add bug feature task',
				run: onCreate
			},
			{
				id: 'create-milestone',
				label: 'New milestone',
				detail: 'Name and due date',
				group: 'Create',
				icon: MilestoneIcon,
				keywords: 'create add plan',
				run: onNewMilestone
			}
		);
		for (const l of NAV_LINKS)
			local.push({
				id: `nav-${l.label}`,
				label: `Go to ${l.label}`,
				detail: l.detail,
				group: 'Navigation',
				icon: l.icon,
				shortcut: l.chord ? `G ${l.chord.toUpperCase()}` : undefined,
				keywords: l.keywords,
				run: go(l.href === '/' && !nav.listUrl.includes('inbox=1') ? nav.listUrl : l.href)
			});
		local.push(
			{
				id: 'nav-today',
				label: 'Go to Today',
				detail: 'Your focus list',
				group: 'Navigation',
				icon: SunIcon,
				run: go('/dashboard#today')
			},
			{
				id: 'help-shortcuts',
				label: 'Keyboard shortcuts',
				detail: 'All global keys and go-to chords',
				group: 'Help',
				icon: CommandPaletteIcon,
				shortcut: '?',
				keywords: 'keys hotkeys help',
				run: onShortcuts
			}
		);
		for (const t of THEMES)
			local.push({
				id: `theme-${t.value}`,
				label: `${t.label} theme`,
				group: 'Theme',
				icon: t.icon,
				keywords: 'appearance mode color',
				checked: theme === t.value,
				run: () => setTheme(t.value)
			});
		if (term)
			local.push(
				...apps
					.filter((a) => !a.archived)
					.map(
						(a): Option => ({
							id: `app-${a.id}`,
							label: a.name,
							detail: 'Open issues in app',
							group: 'Apps',
							color: a.color,
							run: go(`/?${new URLSearchParams({ app: a.name })}`)
						})
					),
				...milestones
					.filter((m) => !m.done)
					.map(
						(m): Option => ({
							id: `milestone-${m.id}`,
							label: m.name,
							detail: `Milestone · ${apps.find((a) => a.id === m.appId)?.name ?? ''}`,
							group: 'Milestones',
							icon: MilestoneIcon,
							run: go(`/milestones/${m.id}`)
						})
					)
			);

		const found: Option[] =
			loadedQuery === term
				? issues.map((i) => ({
						id: `issue-${i.id}`,
						label: i.title,
						detail: `#${i.id} · ${i.appName} · ${i.statusName}${i.nextAction ? ` · Next: ${i.nextAction}` : ''}`,
						group: term ? 'Issues' : 'Recent issues',
						color: i.appColor,
						run: go(`/issues/${i.id}`)
					}))
				: [];
		const matched = local.filter(matches);
		// with no query: issue actions first, recent issues, then the rest
		const actions = matched.filter((o) => o.id.startsWith('action-'));
		const rest = matched.filter((o) => !o.id.startsWith('action-'));
		options = [
			...exact,
			...actions,
			...(term ? rest : []),
			...found,
			...(term ? [] : rest),
			...(term
				? [
						{
							id: 'search',
							label: `Search all issues for “${term}”`,
							detail: 'View all matching results',
							group: 'Search',
							icon: SearchIcon,
							run: go(`/?${new URLSearchParams({ status: 'all', q: term })}`)
						}
					]
				: [])
		];
	}

	const groups: { name: string; options: Option[] }[] = [];
	for (const o of options) {
		const last = groups.at(-1);
		if (last?.name === o.group) last.options.push(o);
		else groups.push({ name: o.group, options: [o] });
	}

	function choose(o: Option) {
		if (!o.keepOpen) onClose();
		o.run();
	}

	function onKeyDown(e: React.KeyboardEvent) {
		if (e.key === 'Backspace' && !query && pages.length) {
			e.preventDefault();
			setPages((s) => s.slice(0, -1));
		}
	}

	return (
		<Command shouldFilter={false} loop onKeyDown={onKeyDown}>
			<div className="flex items-center gap-1 pr-1">
				{page && (
					<Button
						variant="ghost"
						size="icon-sm"
						className="mt-1 ml-1"
						aria-label="Back"
						onClick={() => setPages((s) => s.slice(0, -1))}
					>
						<HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} />
					</Button>
				)}
				{page && (
					<Badge variant="secondary" className="mt-1 shrink-0">
						{PAGE_LABEL[page]}
					</Badge>
				)}
				<div className="min-w-0 flex-1">
					<CommandInput
						value={query}
						onValueChange={setQuery}
						placeholder={page ? `${PAGE_LABEL[page]}…` : 'Search issues, apps, or commands…'}
						aria-label={page ? PAGE_LABEL[page] : 'Search issues and commands'}
						maxLength={200}
						autoFocus
					/>
				</div>
				<Button variant="ghost" size="xs" className="mt-1 max-md:hidden" onClick={onClose} aria-label="Close command palette">
					<Kbd>Esc</Kbd>
				</Button>
				<Button variant="link" size="xs" className="mt-1 md:hidden" onClick={onClose}>
					Cancel
				</Button>
			</div>
			<CommandList className="max-h-[min(55dvh,26rem)]">
				{groups.map((g) => (
					<CommandGroup key={g.name} heading={g.name}>
						{g.options.map((o) => (
							<CommandItem
								key={o.id}
								value={o.id}
								onSelect={() => choose(o)}
								data-checked={o.checked ? 'true' : undefined}
								className="gap-3 py-2"
							>
								{o.color ? (
									<AppDot color={o.color} />
								) : (
									<OptionIcon icon={o.icon ?? ArrowRightIcon} />
								)}
								<span className="min-w-0 flex-1">
									<span className="block truncate">{o.label}</span>
									{o.detail && <span className="block truncate text-xs text-muted-foreground">{o.detail}</span>}
								</span>
								{o.shortcut ? (
									<CommandShortcut>
										<Kbd>{o.shortcut}</Kbd>
									</CommandShortcut>
								) : o.keepOpen ? (
									<HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} className="text-muted-foreground" />
								) : (
									!page &&
									o.checked === undefined && (
										<CommandShortcut className="hidden group-data-selected/command-item:inline">↵</CommandShortcut>
									)
								)}
							</CommandItem>
						))}
					</CommandGroup>
				))}
			</CommandList>
			{!searching ? (
				!groups.length && (
					<p role="status" className="px-4 py-2 text-xs text-muted-foreground">
						No matches.
					</p>
				)
			) : loading ? (
				<p role="status" className="px-4 py-2 text-xs text-muted-foreground">
					Searching issues…
				</p>
			) : message ? (
				<p role="alert" className="flex items-center gap-2 px-4 py-2 text-xs text-destructive">
					{message}
					<Button variant="link" size="xs" className="h-auto p-0" onClick={() => setRetry((r) => r + 1)}>
						Retry
					</Button>
				</p>
			) : term && !issues.length ? (
				<p role="status" className="px-4 py-2 text-xs text-muted-foreground">
					No matching issues.
				</p>
			) : null}
			<div className="flex gap-3 border-t px-4 py-2 text-[11px] text-muted-foreground max-md:hidden">
				<span className="flex items-center gap-1">
					<Kbd>↑</Kbd>
					<Kbd>↓</Kbd> navigate
				</span>
				<span className="flex items-center gap-1">
					<Kbd>↵</Kbd> {page ? 'select' : 'open'}
				</span>
				{page && (
					<span className="flex items-center gap-1">
						<Kbd>⌫</Kbd> back
					</span>
				)}
				<span className="ml-auto flex items-center gap-1">
					<Kbd>Esc</Kbd> close
				</span>
			</div>
		</Command>
	);
}
