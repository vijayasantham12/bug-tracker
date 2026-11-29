import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { HugeiconsIcon } from '@hugeicons/react';
import { PaperclipIcon } from '@primer/octicons-react';
import { Cancel01Icon, Copy01Icon, HelpCircleIcon, PlusSignIcon } from '@hugeicons/core-free-icons';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Textarea } from '@/components/ui/textarea';
import { useAutocomplete } from '@/components/issues/autocomplete';
import { QuickAddPills, type PillValues } from '@/components/issues/quick-add-pills';
import { useBootstrap } from '@/hooks/use-bootstrap';
import { modalOpen, useKeydown } from '@/hooks/use-hotkey';
import { api, filesFrom, upload } from '@/lib/api';
import { fileSize, TYPE_CLASS } from '@/lib/format';
import { attachmentKeys, CREATED_KEYS } from '@/lib/optimistic';
import { parseQuickAdd, withOverrides, type QuickAddValues } from '@/lib/quickadd';
import { openMilestonesOf } from '@/lib/milestones';
import { useSimilarHints } from '@/lib/similar';
import { PRIORITIES, TYPES, TYPE_LABEL, type IssueType } from '@/lib/types';
import { useUnsavedGuard } from '@/lib/unsaved';
import { cn } from '@/lib/utils';

export type { QuickAddValues } from '@/lib/quickadd';

export interface QuickAddProps {
	/** default to Inbox (no app) instead of the remembered app, e.g. on the Inbox page */
	inbox?: boolean;
	/** focus the input on mount (popup) */
	autoFocus?: boolean;
	/** called after issues were created, with their ids */
	onCreated?: (ids: number[]) => void;
	/** text to start with */
	initialText?: string;
	/** Esc in the box (suggestions closed); defaults to just leaving the box */
	onEscape?: () => void;
	/** sets the pills (e.g. a list group's `+`) and focuses the box whenever `nonce` changes */
	prefill?: { values: QuickAddValues; nonce: number };
}

function stored(key: string) {
	try {
		return localStorage.getItem(key);
	} catch {
		return null; // storage unavailable
	}
}
function store(key: string, value: string) {
	try {
		localStorage.setItem(key, value);
	} catch {
		/* storage unavailable */
	}
}

const dueLabel = (iso: string) =>
	new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

const SYNTAX: [string, string][] = [
	['@app', 'app (repeat for several apps)'],
	['!urgent !high !low  !0–3', 'priority'],
	['+label', 'label'],
	['^milestone', 'milestone (created if new)'],
	['~xs ~s ~m ~l ~xl', 'size'],
	['*fri *tomorrow *2w *nov5', 'due date'],
	['bug: feat: task: imp:', 'type'],
	['-- text', 'description']
];

function SyntaxHelp({ attachments }: { attachments: boolean }) {
	return (
		<Popover>
			<PopoverTrigger
				render={<Button variant="ghost" size="icon-xs" className="mt-0.5 text-muted-foreground" aria-label="Quick add syntax" />}
			>
				<HugeiconsIcon icon={HelpCircleIcon} strokeWidth={2} />
			</PopoverTrigger>
			<PopoverContent align="end" className="w-80 gap-2 text-xs">
				<p className="font-medium">Type it all in one line</p>
				<p className="text-muted-foreground">
					<code>checkout crashes @shop !high +payments *fri -- only on iOS</code>
				</p>
				<dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
					{SYNTAX.map(([code, what]) => (
						<div key={code} className="contents">
							<dt>
								<code>{code}</code>
							</dt>
							<dd className="text-muted-foreground">{what}</dd>
						</div>
					))}
				</dl>
				<p className="text-muted-foreground">
					<Kbd>Enter</Kbd> add · <Kbd>Shift+Enter</Kbd> new line = another issue · <Kbd>Tab</Kbd> accept a suggestion.
					The pills below override what you typed.
					{attachments && ' Paste or drop screenshots to attach them.'}
				</p>
			</PopoverContent>
		</Popover>
	);
}

/**
 * One issue per line, with inline syntax (`@app !high +label ^milestone ~s *fri -- description`)
 * and property pills that show (and override) what the syntax set.
 * Pasted or dropped files are attached to every issue created.
 */
export function QuickAdd({ inbox = false, autoFocus = false, onCreated, initialText = '', onEscape, prefill }: QuickAddProps) {
	const { apps, milestones, statuses, attachmentsEnabled } = useBootstrap();
	const [text, setText] = useState(initialText);
	const [defaultApp, setDefaultApp] = useState(() => (inbox ? '' : (stored('qa.app') ?? '')));
	const [defaultType, setDefaultType] = useState<IssueType>(() => {
		if (inbox) return 'task';
		const t = stored('qa.type') as IssueType | null;
		return t && TYPES.includes(t) ? t : 'bug';
	});
	const [overrides, setOverrides] = useState<QuickAddValues>({});
	const [busy, setBusy] = useState(false);
	const [focused, setFocused] = useState(false);
	/** screenshots/files pasted or dropped into the box; attached to every created issue */
	const [files, setFiles] = useState<File[]>([]);
	const inputRef = useRef<HTMLTextAreaElement>(null);
	const boxRef = useRef<HTMLDivElement>(null);

	// processing Inbox: captures start without an app (not remembered)
	const [seenInbox, setSeenInbox] = useState(inbox);
	if (inbox !== seenInbox) {
		setSeenInbox(inbox);
		if (inbox) {
			setDefaultApp('');
			setDefaultType('task');
		}
	}

	// a new prefill nonce sets the pills and focuses the box
	const nonce = prefill?.nonce;
	const [seenNonce, setSeenNonce] = useState(nonce);
	if (nonce !== seenNonce) {
		setSeenNonce(nonce);
		if (prefill) setOverrides(prefill.values);
	}
	useEffect(() => {
		if (nonce !== undefined) inputRef.current?.focus();
	}, [nonce]);

	const hasOverrides = Object.values(overrides).some((v) => v !== undefined);
	// busy covers the window where issues exist but their files are still uploading
	useUnsavedGuard(busy || !!text.trim() || files.length > 0, 'Quick add has text or files that were not added yet. Leave anyway?');

	const activeApps = apps.filter((a) => !a.archived);
	const parsed = useMemo(() => parseQuickAdd(text), [text]);
	const items = withOverrides(parsed, overrides, { app: defaultApp, type: defaultType });
	const known = new Set(apps.map((a) => a.name.toLowerCase()));
	// ^milestone is looked up in the line's app; elsewhere it's a new milestone of that app
	const knownMilestone = (name: string, appNames: string[]) =>
		appNames.some((a) => milestones.some((m) => m.name.toLowerCase() === name.toLowerCase() &&
			apps.find((x) => x.id === m.appId)?.name.toLowerCase() === a.toLowerCase()));
	const hints = useSimilarHints(parsed.map((p) => p.title));
	const anyHints = parsed.some((p) => hints(p.title).length);
	const showPreview = anyHints || parsed.length > 1 || parsed.some((p) => p.description || p.size);

	// pills mirror the first line (or the defaults while the box is empty)
	const first = parsed[0];
	const pillApps = overrides.app !== undefined ? (overrides.app ? [overrides.app] : []) : first?.apps.length ? first.apps : defaultApp ? [defaultApp] : [];
	const pills: PillValues = {
		statusId: overrides.statusId ?? null,
		type: overrides.type ?? first?.type ?? defaultType,
		priority: overrides.priority ?? first?.priority ?? null,
		app: pillApps[0] ?? null,
		extraApps: Math.max(0, pillApps.length - 1),
		labels: overrides.labels ?? first?.labels ?? [],
		milestone: overrides.milestone !== undefined ? overrides.milestone : (first?.milestone ?? null),
		dueDate: overrides.dueDate !== undefined ? overrides.dueDate : (first?.dueDate ?? null)
	};
	const active = autoFocus || focused || !!text || hasOverrides || files.length > 0;

	function changePills(patch: QuickAddValues) {
		setOverrides((o) => ({ ...o, ...patch }));
		// type and app are also remembered as the defaults, like the old pickers
		if (patch.type && !inbox) {
			setDefaultType(patch.type);
			store('qa.type', patch.type);
		}
		if ('app' in patch && patch.app !== undefined && !inbox) {
			setDefaultApp(patch.app ?? '');
			store('qa.app', patch.app ?? '');
		}
	}

	const ac = useAutocomplete({
		inputRef,
		text,
		setText,
		apps: activeApps.map((a) => a.name),
		milestones: openMilestonesOf(milestones, apps, pills.app).map((m) => m.name)
	});

	// grow with the text
	useLayoutEffect(() => {
		const el = inputRef.current;
		if (!el) return;
		el.style.height = 'auto';
		el.style.height = `${el.scrollHeight}px`;
	}, [text]);

	useEffect(() => {
		if (autoFocus) inputRef.current?.focus();
	}, [autoFocus]);

	// inline box (not the popup): n / c focuses it, when it is visible
	useKeydown((e) => {
		if (autoFocus || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || modalOpen()) return;
		const el = inputRef.current;
		if ((e.key === 'n' || e.key === 'c') && el && el.offsetParent !== null) {
			e.preventDefault();
			el.focus();
		}
	});

	function addFiles(dt: DataTransfer | null, e: React.SyntheticEvent) {
		const list = filesFrom(dt);
		if (!list.length) return;
		e.preventDefault();
		if (!attachmentsEnabled) {
			toast.error('Attachments need S3 — see README');
			return;
		}
		setFiles((f) => [...f, ...list]);
	}

	async function submit() {
		if (!items.length || busy) return;
		setBusy(true);
		try {
			const { ids } = await api<{ ids: number[] }>('POST', '/api/issues', { items }, { invalidate: CREATED_KEYS });
			const what = ids.length === 1 ? `#${ids[0]}` : `${ids.length} issues`;
			toast.success(`Added ${what}`);
			setText('');
			setOverrides({});
			if (files.length) {
				const pending = files;
				setFiles([]);
				for (const [i, id] of ids.entries()) await upload(id, pending, i === ids.length - 1 ? attachmentKeys(id) : []);
				toast.success(`Added ${what} with ${pending.length} file(s)`);
			}
			onCreated?.(ids);
		} catch {
			// api()/upload() already toasted
		} finally {
			setBusy(false);
			inputRef.current?.focus();
		}
	}

	function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
		if (ac.onKeyDown(e)) return;
		if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
			e.preventDefault();
			void submit();
		} else if (e.key === 'Escape') {
			if (onEscape) {
				e.preventDefault();
				onEscape();
			} else {
				if (!text.trim()) setOverrides({});
				e.currentTarget.blur();
			}
		}
	}

	return (
		<div
			ref={boxRef}
			role="group"
			aria-label="Quick add"
			onFocus={() => setFocused(true)}
			onBlur={(e) => {
				const next = e.relatedTarget as Element | null;
				// pickers render in a portal: focus moving into one keeps the box active
				if (next && (boxRef.current?.contains(next) || next.closest('[data-slot=popover-content]'))) return;
				setFocused(false);
			}}
			onDragOver={(e) => e.dataTransfer.types.includes('Files') && e.preventDefault()}
			onDrop={(e) => addFiles(e.dataTransfer, e)}
			className={cn(
				'rounded-lg border border-border/60 transition-colors duration-150 focus-within:border-ring/60 dark:bg-input/20',
				active && 'border-input'
			)}
		>
			<div className="flex items-start gap-1 px-1.5 py-1">
				<HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} className="mt-1.5 ml-0.5 size-3.5 shrink-0 text-muted-foreground" />
				<Textarea
					ref={inputRef}
					rows={1}
					value={text}
					enterKeyHint="send"
					aria-label="Quick add issues"
					aria-keyshortcuts="c n"
					placeholder="New issue…"
					className="min-h-7 flex-1 resize-none rounded-none border-0 bg-transparent px-1 py-1 text-[13px] shadow-none focus-visible:ring-0 dark:bg-transparent"
					onChange={(e) => {
						setText(e.target.value);
						ac.update();
					}}
					onKeyDown={onKeyDown}
					onKeyUp={ac.update}
					onClick={ac.update}
					onFocus={ac.update}
					onBlur={ac.onBlur}
					onPaste={(e) => addFiles(e.clipboardData, e)}
				/>
				{!active && (
					<span className="mt-1 text-xs text-muted-foreground max-md:hidden">
						<Kbd>c</Kbd>
					</span>
				)}
				<SyntaxHelp attachments={attachmentsEnabled} />
				{(active || parsed.length > 0) && (
					<Button size="xs" className="mt-0.5" disabled={!items.length || busy} onClick={() => void submit()}>
						Add{items.length > 1 ? ` ${items.length}` : ''}
					</Button>
				)}
			</div>

			{ac.element}

			{active && (
				<div className="px-2 pb-1.5">
					<QuickAddPills
						values={pills}
						overrides={overrides}
						onChange={changePills}
						statuses={statuses}
						apps={apps}
						milestones={milestones}
					/>
				</div>
			)}

			{files.length > 0 && (
				<ul className="flex flex-wrap gap-1.5 border-t border-border/60 px-3 py-1.5 text-xs">
					{files.map((f, i) => (
						<li key={`${f.name}-${i}`}>
							<Badge variant="outline">
								<PaperclipIcon data-icon="inline-start" />
								{f.name} <span className="text-muted-foreground">{fileSize(f.size)}</span>
								<Button
									variant="ghost"
									size="icon-xs"
									className="-mr-1 size-4 text-muted-foreground hover:text-destructive"
									aria-label={`Remove ${f.name}`}
									onClick={() => setFiles((all) => all.filter((_, j) => j !== i))}
								>
									<HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} className="size-3" />
								</Button>
							</Badge>
						</li>
					))}
				</ul>
			)}

			{showPreview && items.length > 0 && (
				<ul className="space-y-0.5 border-t border-border/60 px-3 py-1.5 text-xs">
					{items.map((p, i) => {
						const type = p.type ?? defaultType;
						const newMilestone = p.milestone && p.apps.length > 0 && !knownMilestone(p.milestone, p.apps);
						const noApp = !!p.milestone && p.apps.length === 0;
						return (
							<li key={i}>
								<div className="flex flex-wrap items-center gap-2">
									<span className={TYPE_CLASS[type]}>{TYPE_LABEL[type]}</span>
									<span className="font-medium">{p.title}</span>
									{p.apps.length ? (
										p.apps.map((a) => {
											const isKnown = known.has(a.toLowerCase());
											return (
												<Badge key={a} variant="outline" className={cn(!isKnown && 'border-dashed')}>
													@{a}
													{isKnown ? '' : ' (new)'}
												</Badge>
											);
										})
									) : (
										<Badge variant="outline" className="text-muted-foreground">
											Inbox
										</Badge>
									)}
									{p.priority !== undefined && <span>{PRIORITIES[p.priority].label}</span>}
									{(p.labels ?? []).map((l) => (
										<span key={l} className="text-muted-foreground">
											+{l}
										</span>
									))}
									{p.milestone && (
										<Badge
											variant="outline"
											className={cn(newMilestone && 'border-dashed', noApp && 'border-destructive text-destructive')}
										>
											^{p.milestone}
											{newMilestone ? ' (new)' : noApp ? ' (needs an app)' : ''}
										</Badge>
									)}
									{p.size && <span className="text-muted-foreground uppercase">{p.size}</span>}
									{p.dueDate && <span className="text-muted-foreground">due {dueLabel(p.dueDate)}</span>}
									{p.description && <span className="truncate text-muted-foreground">— {p.description}</span>}
								</div>
								{hints(p.title).map((h) => (
									<div key={h.id} className="flex items-center gap-1 pl-4 text-amber-700 dark:text-amber-400">
										<HugeiconsIcon icon={Copy01Icon} strokeWidth={2} className="size-3.5" />
										similar open issue
										<Link to={`/issues/${h.id}`} target="_blank" rel="noopener" className="hover:underline">
											#{h.id} {h.title}
										</Link>
										<span className="text-muted-foreground">({h.statusName})</span>
									</div>
								))}
							</li>
						);
					})}
				</ul>
			)}
		</div>
	);
}
