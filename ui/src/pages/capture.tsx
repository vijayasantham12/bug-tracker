import { useEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { HugeiconsIcon } from '@hugeicons/react';
import { DuplicateIcon, NoteIcon } from '@primer/octicons-react';
import { ArrowMoveDownRightIcon, ArrowRight01Icon, Cancel01Icon } from '@hugeicons/core-free-icons';
import { Alert, AlertAction, AlertDescription } from '@/components/ui/alert';
import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupTextarea } from '@/components/ui/input-group';
import { Kbd } from '@/components/ui/kbd';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { IssueRef } from '@/components/issue-ref';
import { useBootstrap } from '@/hooks/use-bootstrap';
import { api, getJSON } from '@/lib/api';
import { CREATED_KEYS } from '@/lib/optimistic';
import { applySuggestion, suggest, tokenAt, type Suggestion, type Token } from '@/lib/complete';
import { PRIORITY_CLASS, TYPE_CLASS } from '@/lib/format';
import { openMilestonesOf } from '@/lib/milestones';
import { parseCapture } from '@/lib/quickadd';
import { useSimilarHints } from '@/lib/similar';
import { useUnsavedGuard } from '@/lib/unsaved';
import { PRIORITIES, TYPES, TYPE_LABEL, type IssueType } from '@/lib/types';

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const todaysLabel = () => {
	const d = new Date();
	return `meeting-${MONTHS[d.getMonth()]}${d.getDate()}`;
};

// draft and defaults live in this browser, so a refresh or closed tab loses nothing
const DRAFT = 'capture.draft';
const DEFAULTS = 'capture.defaults';
const NONE = '*';

interface Defaults {
	app: string;
	milestone: string;
	type: IssueType;
	label: string;
}

const PLACEHOLDER = `Type while they talk — one issue per line, nothing is saved until Add all.

- checkout crash on safari !high
  only with apple pay            ← indented text: description
- csv export @crm *fri
  - add date filter              ← indented bullet: subtask
  - zip download ~s
feat: dark mode ^v1.4

Tab indents · Enter continues the list · Ctrl+Enter adds all`;

const BULLET_LINE = /^(\s*)([-*•]|\d+[.)])(\s+)(\[[ xX]\]\s+)?(.*)$/;
const SIGIL_NAME = { '@': 'apps', '^': 'milestones', '+': 'labels', '*': 'due' } as const;

const dueLabel = (iso: string) =>
	new Date(`${iso}T00:00:00`).toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' });

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function loadState(): { text: string; defaults: Defaults; persisted: boolean } {
	const defaults: Defaults = { app: '', milestone: '', type: 'bug', label: todaysLabel() };
	try {
		const text = localStorage.getItem(DRAFT) ?? '';
		const saved = JSON.parse(localStorage.getItem(DEFAULTS) ?? 'null') as Partial<Defaults> | null;
		const merged = { ...defaults, ...saved };
		// a new meeting (empty draft) gets today's label
		if (!text.trim()) merged.label = todaysLabel();
		return { text, defaults: merged, persisted: true };
	} catch {
		return { text: '', defaults, persisted: false }; // storage blocked: start empty
	}
}

export default function CapturePage() {
	const boot = useBootstrap();
	const [initial] = useState(loadState);
	const [text, setText] = useState(initial.text);
	const [defaults, setDefaults] = useState<Defaults>(initial.defaults);
	const [persisted, setPersisted] = useState(initial.persisted);
	const [busy, setBusy] = useState(false);
	const [result, setResult] = useState<{ ids: number[]; subtasks: number; label: string } | null>(null);
	const input = useRef<HTMLTextAreaElement>(null);

	const activeApps = boot.apps.filter((a) => !a.archived);
	// milestones belong to an app: offer the default app's
	const openMilestones = openMilestonesOf(boot.milestones, boot.apps, defaults.app);
	const label = defaults.label.trim().toLowerCase().replace(/\s+/g, '-');

	const items = useMemo(
		() =>
			parseCapture(text).map((it) => ({
				...it,
				apps: it.apps.length ? it.apps : defaults.app ? [defaults.app] : [],
				type: it.type ?? defaults.type,
				milestone: it.milestone ?? (defaults.milestone || undefined),
				labels: [...new Set([...(label ? [label] : []), ...(it.labels ?? [])])]
			})),
		[text, defaults.app, defaults.type, defaults.milestone, label]
	);
	const subtaskCount = items.reduce((n, it) => n + it.subtasks.length, 0);
	const hints = useSimilarHints(
		items.map((it) => it.title),
		700
	);

	useEffect(() => {
		document.title = 'Capture · Bugs';
		input.current?.focus();
	}, []);

	useEffect(() => {
		try {
			localStorage.setItem(DRAFT, text);
			localStorage.setItem(DEFAULTS, JSON.stringify(defaults));
			setPersisted(true);
		} catch {
			setPersisted(false); // storage blocked: nothing to persist to
		}
	}, [text, defaults]);

	// the draft normally survives in localStorage; only warn when it couldn't be stored
	useUnsavedGuard((!persisted && !!text.trim()) || busy);

	async function addAll() {
		if (!items.length || busy) return;
		setBusy(true);
		try {
			const { ids, subtaskIds } = await api<{ ids: number[]; subtaskIds: number[] }>(
				'POST',
				'/api/issues',
				{ items },
				{ invalidate: CREATED_KEYS }
			);
			setResult({ ids, subtasks: subtaskIds.length, label });
			setText('');
			toast.success(`Added ${plural(ids.length, 'issue')}`);
		} catch {
			// api() toasted; the draft stays
		} finally {
			setBusy(false);
			input.current?.focus();
		}
	}

	// ---------- autocomplete: @app ^milestone +label *due ----------

	const { data: labelData } = useQuery({
		queryKey: ['labels'],
		queryFn: () => getJSON<{ labels: string[] }>('/api/labels'),
		staleTime: 30_000
	});
	const [token, setToken] = useState<Token | null>(null);
	const [hidden, setHidden] = useState(false);
	const suggestions: Suggestion[] =
		token && !hidden
			? suggest(token, {
					apps: activeApps.map((a) => a.name),
					milestones: openMilestones.map((m) => m.name),
					labels: labelData?.labels ?? []
				})
			: [];

	function updateToken() {
		const el = input.current;
		if (!el) return;
		const next = el.selectionStart === el.selectionEnd ? tokenAt(el.value, el.selectionStart) : null;
		if (next?.start !== token?.start || next?.sigil !== token?.sigil) setHidden(false);
		setToken(next);
	}

	function accept(s: Suggestion) {
		const el = input.current;
		if (!el || !token) return;
		const next = applySuggestion(el.value, token, s.value);
		replace(0, el.value.length, next.text, next.caret);
		el.focus();
		updateToken();
	}

	// ---------- editor keys: Tab indents, Enter continues the list ----------

	/** Inserts via execCommand so the browser's undo still works; falls back to setRangeText. */
	function replace(from: number, to: number, str: string, caret = from + str.length) {
		const el = input.current;
		if (!el) return;
		el.setSelectionRange(from, to);
		if (!document.execCommand('insertText', false, str)) {
			el.setRangeText(str, from, to, 'end');
			setText(el.value);
		}
		el.setSelectionRange(caret, caret);
	}

	function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
		const el = input.current;
		if (!el || e.nativeEvent.isComposing) return;
		if (suggestions.length) {
			if (e.key === 'Tab' && !e.shiftKey) {
				e.preventDefault();
				accept(suggestions[0]!);
				return;
			}
			if (e.key === 'Escape') {
				e.preventDefault();
				setHidden(true);
				return;
			}
		}
		const v = el.value;
		const pos = el.selectionStart;
		const lineStart = v.lastIndexOf('\n', pos - 1) + 1;
		const line = v.slice(lineStart, pos);

		if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
			e.preventDefault();
			void addAll();
		} else if (e.key === 'Tab') {
			e.preventDefault();
			if (e.shiftKey) {
				const n = /^ {1,2}/.exec(v.slice(lineStart))?.[0].length ?? 0;
				if (n) replace(lineStart, lineStart + n, '', pos - n);
			} else replace(lineStart, lineStart, '  ', pos + 2);
		} else if (e.key === 'Enter' && !e.shiftKey && !e.altKey) {
			const m = BULLET_LINE.exec(line);
			if (m && !m[5]!.trim()) {
				// Enter on an empty bullet: step out a level, or end the list
				e.preventDefault();
				if (m[1]!.length >= 2) replace(lineStart, lineStart + 2, '', pos - 2);
				else replace(lineStart, pos, '');
			} else if (m) {
				e.preventDefault();
				const bullet = m[2]!;
				const next = /^\d+/.test(bullet) ? `${Number.parseInt(bullet) + 1}${bullet.slice(-1)}` : bullet;
				replace(pos, pos, `\n${m[1]}${next}${m[3]}`);
			} else {
				const indent = /^\s+/.exec(line)?.[0];
				if (indent) {
					e.preventDefault();
					replace(pos, pos, `\n${indent}`);
				}
			}
		}
	}

	const appItems = [{ value: NONE, label: 'Inbox (no app)' }, ...activeApps.map((a) => ({ value: a.name, label: a.name }))];
	const milestoneItems = [{ value: NONE, label: '—' }, ...openMilestones.map((m) => ({ value: m.name, label: m.name }))];
	const typeItems = TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] }));
	const set = (patch: Partial<Defaults>) => setDefaults((d) => ({ ...d, ...patch }));

	return (
		<div>
			<div className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-2">
				<h1 className="mr-2 font-semibold">Meeting capture</h1>
				<div className="flex items-center gap-1.5">
					<Label className="text-xs text-muted-foreground">app</Label>
					<Select items={appItems} value={defaults.app || NONE} onValueChange={(v) => set({ app: !v || v === NONE ? '' : String(v), milestone: '' })}>
						<SelectTrigger size="sm" aria-label="Default app">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{appItems.map((a) => (
								<SelectItem key={a.value} value={a.value}>
									{a.label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
				<div className="flex items-center gap-1.5">
					<Label className="text-xs text-muted-foreground">milestone</Label>
					<Select
						items={milestoneItems}
						value={defaults.milestone || NONE}
						onValueChange={(v) => set({ milestone: !v || v === NONE ? '' : String(v) })}
					>
						<SelectTrigger size="sm" aria-label="Default milestone">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{milestoneItems.map((m) => (
								<SelectItem key={m.value} value={m.value}>
									{m.label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
				<div className="flex items-center gap-1.5">
					<Label className="text-xs text-muted-foreground">type</Label>
					<Select items={typeItems} value={defaults.type} onValueChange={(v) => v && set({ type: v as IssueType })}>
						<SelectTrigger size="sm" aria-label="Default type" className={TYPE_CLASS[defaults.type]}>
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{typeItems.map((t) => (
								<SelectItem key={t.value} value={t.value} className={TYPE_CLASS[t.value]}>
									{t.label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
				</div>
				<div className="flex items-center gap-1.5">
					<Label htmlFor="capture-label" className="text-xs text-muted-foreground">
						label +
					</Label>
					<Input
						id="capture-label"
						value={defaults.label}
						onChange={(e) => set({ label: e.target.value })}
						className="h-7 w-36"
						placeholder="none"
					/>
				</div>
			</div>

			{result && (
				<Alert className="mb-3 border-green-300 bg-green-50 dark:border-green-900 dark:bg-green-950/40">
					<AlertDescription className="flex flex-wrap items-baseline gap-x-2 text-foreground">
						<span className="font-medium">
							Added {plural(result.ids.length, 'issue')}
							{result.subtasks ? ` + ${plural(result.subtasks, 'subtask')}` : ''}:
						</span>
						{result.ids.map((id) => (
							<IssueRef key={id} id={id} className="font-normal" />
						))}
						{result.label && (
							<Link
								to={`/?${new URLSearchParams({ label: result.label, status: 'all' })}`}
								className="inline-flex items-center gap-1 hover:underline"
							>
								see all +{result.label}
								<HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} className="size-3.5" />
							</Link>
						)}
					</AlertDescription>
					<AlertAction>
						<Tooltip>
							<TooltipTrigger
								render={<Button variant="ghost" size="icon-xs" aria-label="Dismiss" onClick={() => setResult(null)} />}
							>
								<HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
							</TooltipTrigger>
							<TooltipContent>Dismiss</TooltipContent>
						</Tooltip>
					</AlertAction>
				</Alert>
			)}

			<div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-2">
				<InputGroup className="items-stretch">
					<InputGroupTextarea
						ref={input}
						value={text}
						onChange={(e) => {
							setText(e.target.value);
							updateToken();
						}}
						onKeyDown={onKeyDown}
						onKeyUp={updateToken}
						onClick={updateToken}
						onFocus={updateToken}
						onBlur={() => setTimeout(() => setToken(null), 150)}
						spellCheck
						aria-label="Meeting notes"
						placeholder={PLACEHOLDER}
						className="field-sizing-fixed min-h-[55vh] resize-y p-3 leading-relaxed"
					/>
					{suggestions.length > 0 && token && (
						<InputGroupAddon align="block-end" className="flex-wrap gap-1 border-t pt-2 text-xs font-normal">
							<span className="text-muted-foreground">{SIGIL_NAME[token.sigil]}</span>
							{suggestions.map((s, i) => (
								<Button
									key={s.value}
									variant={i === 0 ? 'secondary' : 'outline'}
									size="xs"
									onMouseDown={(e) => e.preventDefault()}
									onClick={() => accept(s)}
								>
									{token.sigil}
									{s.value}
									{s.hint && <span className="text-muted-foreground">{s.hint}</span>}
								</Button>
							))}
							<span className="flex items-center gap-1 text-muted-foreground">
								<Kbd>Tab</Kbd> pick · <Kbd>Esc</Kbd> hide
							</span>
						</InputGroupAddon>
					)}
				</InputGroup>

				<section className="min-w-0">
					<h2 className="mb-2 text-xs font-medium tracking-wide text-muted-foreground uppercase">
						Will create · {plural(items.length, 'issue')}
						{subtaskCount ? ` + ${plural(subtaskCount, 'subtask')}` : ''}
					</h2>
					{!items.length && (
						<Empty className="border border-dashed">
							<EmptyHeader>
								<EmptyMedia variant="icon">
									<NoteIcon />
								</EmptyMedia>
								<EmptyTitle>Nothing to add yet</EmptyTitle>
								<EmptyDescription>
									Type one issue per line on the left. Each one is previewed here before anything is saved.
								</EmptyDescription>
							</EmptyHeader>
						</Empty>
					)}
					<ol className="space-y-2">
						{items.map((it, i) => (
							<li key={i} className="rounded-md border px-2.5 py-1.5">
								<div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
									<span className={`text-xs ${TYPE_CLASS[it.type]}`}>{TYPE_LABEL[it.type]}</span>
									<span className="font-medium">{it.title}</span>
									{it.apps.length ? (
										it.apps.map((a) => (
											<span key={a} className="text-xs text-muted-foreground">
												@{a}
											</span>
										))
									) : (
										<span className="text-xs text-muted-foreground">Inbox</span>
									)}
									{it.priority !== undefined && it.priority !== 2 && (
										<span className={`text-xs ${PRIORITY_CLASS[it.priority]}`}>{PRIORITIES[it.priority]?.label}</span>
									)}
									{it.milestone && <span className="text-xs text-muted-foreground">^{it.milestone}</span>}
									{it.size && <span className="text-xs text-muted-foreground uppercase">{it.size}</span>}
									{it.dueDate && <span className="text-xs text-muted-foreground">due {dueLabel(it.dueDate)}</span>}
									{it.labels.map((l) => (
										<span key={l} className="text-xs text-muted-foreground/70">
											+{l}
										</span>
									))}
								</div>
								{it.description && (
									<p className="mt-0.5 line-clamp-2 text-xs whitespace-pre-line text-muted-foreground">{it.description}</p>
								)}
								{it.subtasks.map((sub, j) => (
									<div key={j} className="mt-0.5 flex items-baseline gap-1 text-sm">
										<HugeiconsIcon
											icon={ArrowMoveDownRightIcon}
											strokeWidth={2}
											className="size-3.5 shrink-0 self-center text-muted-foreground"
										/>
										{sub.title}
										{sub.dueDate && <span className="text-xs text-muted-foreground">due {dueLabel(sub.dueDate)}</span>}
										{sub.description && <span className="text-xs text-muted-foreground/70"> — {sub.description}</span>}
									</div>
								))}
								{hints(it.title).map((h) => (
									<div key={h.id} className="mt-0.5 flex items-center gap-1 text-xs text-amber-700 dark:text-amber-400">
										<DuplicateIcon className="size-3.5" /> similar open
										<a href={`/issues/${h.id}`} target="_blank" rel="noopener" className="hover:underline">
											#{h.id} {h.title}
										</a>
										<span className="text-muted-foreground">({h.statusName})</span>
									</div>
								))}
							</li>
						))}
					</ol>
				</section>
			</div>

			<div className="sticky bottom-0 mt-3 flex items-center gap-3 border-t bg-background py-2">
				<span className="text-sm text-muted-foreground">
					{plural(items.length, 'issue')}
					{subtaskCount ? ` · ${plural(subtaskCount, 'subtask')}` : ''}
					{text.trim() && (
						<span className="text-xs text-muted-foreground/70">
							{persisted ? ' · draft saved in this browser' : ' · draft not saved (storage blocked)'}
						</span>
					)}
				</span>
				{text.trim() && (
					<AlertDialog>
						<AlertDialogTrigger
							render={
								<Button variant="ghost" size="xs" className="text-muted-foreground hover:text-destructive" />
							}
						>
							clear
						</AlertDialogTrigger>
						<AlertDialogContent size="sm">
							<AlertDialogHeader>
								<AlertDialogTitle>Clear the whole draft?</AlertDialogTitle>
								<AlertDialogDescription>
									{plural(items.length, 'issue')} in the draft will be removed. Nothing has been added yet.
								</AlertDialogDescription>
							</AlertDialogHeader>
							<AlertDialogFooter>
								<AlertDialogCancel>Keep</AlertDialogCancel>
								<AlertDialogCancel
									variant="destructive"
									onClick={() => {
										setText('');
										input.current?.focus();
									}}
								>
									Clear
								</AlertDialogCancel>
							</AlertDialogFooter>
						</AlertDialogContent>
					</AlertDialog>
				)}
				<Button className="ml-auto" disabled={!items.length || busy} onClick={addAll}>
					{busy && <Spinner />}
					{busy ? 'Adding…' : `Add all${items.length ? ` ${items.length}` : ''}`}
					<Kbd className="ml-1">Ctrl+Enter</Kbd>
				</Button>
			</div>
		</div>
	);
}
