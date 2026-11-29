import { useEffect, useRef, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { toast } from 'sonner';
import { HugeiconsIcon } from '@hugeicons/react';
import { GraphIcon, MilestoneIcon } from '@primer/octicons-react';
import { ArrowLeft01Icon, ArrowRight01Icon, Cancel01Icon, PlusSignIcon } from '@hugeicons/core-free-icons';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { Slider } from '@/components/ui/slider';
import { Textarea } from '@/components/ui/textarea';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { HillPlot } from '@/components/hill/hill-plot';
import { api, ApiError, getJSON } from '@/lib/api';
import { ago, fullDate } from '@/lib/format';
import { HILL_COLORS, HILL_SCOPE_LIMIT, hillPhase } from '@/lib/hill';
import { queryClient } from '@/lib/query';
import { useUnsavedGuard } from '@/lib/unsaved';
import { cn } from '@/lib/utils';
import type { HillScope, MilestoneDetail } from '@/lib/types';

export default function MilestonePage() {
	const id = Number(useParams().id);
	const queryKey = ['milestone', id];
	const { data, error } = useQuery({
		queryKey,
		queryFn: () => getJSON<MilestoneDetail>(`/api/milestones/${id}`)
	});

	if (error)
		return (
			<div className="space-y-3">
				<BackLink />
				<Alert variant="destructive">
					<AlertDescription>
						{error instanceof ApiError && error.status === 404 ? 'Milestone not found.' : error.message}
					</AlertDescription>
				</Alert>
			</div>
		);
	if (!data)
		return (
			<div aria-busy="true" aria-label="Loading">
				<BackLink />
				<div className="mt-3 mb-5 flex flex-wrap items-start justify-between gap-3">
					<div className="space-y-2">
						<Skeleton className="h-7 w-56" />
						<Skeleton className="h-4 w-40" />
					</div>
					<Skeleton className="h-8 w-28" />
				</div>
				<Skeleton className="h-[28rem] rounded-xl" />
			</div>
		);
	return <HillEditor key={id} data={data} />;
}

function BackLink() {
	return (
		<Link to="/milestones" className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:underline">
			<HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} className="size-3" />
			Milestones
		</Link>
	);
}

const copyScopes = (d: MilestoneDetail) => d.scopes.map((s) => ({ ...s }));

function HillEditor({ data }: { data: MilestoneDetail }) {
	const { milestone, updates } = data;
	const [scopes, setScopes] = useState<HillScope[]>(() => copyScopes(data));
	const [baseline, setBaseline] = useState(() => JSON.stringify(copyScopes(data)));
	const [revision, setRevision] = useState(milestone.hillRevision);
	const [selectedId, setSelectedId] = useState<number | null>(data.scopes[0]?.id ?? null);
	const [newName, setNewName] = useState('');
	const [note, setNote] = useState('');
	const [saving, setSaving] = useState(false);
	const [historyIndex, setHistoryIndex] = useState(0);
	const nextId = useRef(-1);

	const dirty = JSON.stringify(scopes) !== baseline;
	const unsaved = dirty || !!note.trim();
	const stale = milestone.hillRevision !== revision;
	const valid = scopes.every((s) => s.name.trim().length > 0);
	const snapshot = updates[Math.min(historyIndex, Math.max(0, updates.length - 1))];
	const completed = milestone.totalCount - milestone.openCount;
	const full = scopes.length >= HILL_SCOPE_LIMIT;

	function reset(d: MilestoneDetail = data) {
		const fresh = copyScopes(d);
		setScopes(fresh);
		setBaseline(JSON.stringify(fresh));
		setRevision(d.milestone.hillRevision);
		setSelectedId(fresh[0]?.id ?? null);
		setNote('');
		setNewName('');
		setHistoryIndex(0);
	}

	// A newer revision from elsewhere replaces the chart only when there is no draft to lose.
	const unsavedRef = useRef(unsaved);
	useEffect(() => {
		unsavedRef.current = unsaved;
	});
	useEffect(() => {
		if (data.milestone.hillRevision !== revision && !unsavedRef.current) reset(data);
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [data]);

	useUnsavedGuard(unsaved && !saving, 'Your Hill Chart has unsaved changes. Leave anyway?');

	function addScope() {
		const name = newName.trim();
		if (!name || full || saving) return;
		const id = nextId.current--;
		setScopes((all) => [...all, { id, name, color: HILL_COLORS[all.length % HILL_COLORS.length], position: 0 }]);
		setSelectedId(id);
		setNewName('');
	}

	const update = (id: number, patch: Partial<HillScope>) =>
		setScopes((all) => all.map((s) => (s.id === id ? { ...s, ...patch } : s)));

	function move(id: number, position: number) {
		if (saving) return;
		update(id, { position });
		setSelectedId(id);
	}

	function remove(id: number) {
		const rest = scopes.filter((s) => s.id !== id);
		setScopes(rest);
		if (selectedId === id) setSelectedId(rest[0]?.id ?? null);
	}

	async function save() {
		if (!unsaved || !valid || saving || stale) return;
		setSaving(true);
		try {
			await api(
				'POST',
				`/api/milestones/${milestone.id}/hill`,
				{ revision, note, scopes: scopes.map((s) => ({ ...s, id: s.id > 0 ? s.id : null })) },
				{ toastError: false, invalidate: [['milestone', milestone.id], ['bootstrap']] }
			);
			const fresh = queryClient.getQueryData<MilestoneDetail>(['milestone', milestone.id]);
			if (fresh) reset(fresh);
			toast.success('Hill Chart update saved');
		} catch (e) {
			// keep the draft available to retry
			if (e instanceof ApiError && e.status === 409) {
				toast.error('Someone saved a newer Hill Chart update. Cancel your draft to load it.');
				await queryClient.invalidateQueries({ queryKey: ['milestone', milestone.id] });
			} else toast.error((e as Error).message);
		} finally {
			setSaving(false);
		}
	}

	return (
		<div>
			<title>{`${milestone.name} · Hill Chart · Bugs`}</title>
			<BackLink />
			<div className="mt-3 mb-5 flex flex-wrap items-start justify-between gap-3">
				<div>
					<div className="flex flex-wrap items-center gap-2">
						<h1 className="flex items-center gap-1.5 text-xl font-semibold">
							<MilestoneIcon className="size-5 text-muted-foreground" />
							{milestone.name}
						</h1>
						{milestone.done && (
							<Badge variant="outline" className="text-green-600">
								Completed
							</Badge>
						)}
					</div>
					<p className="mt-1 text-sm text-muted-foreground">
						{completed}/{milestone.totalCount} issues closed
						{milestone.dueDate && ` · Due ${milestone.dueDate}`}
					</p>
				</div>
				<Button variant="outline" render={<Link to={`/?ms=${milestone.id}&status=all`} />}>
					View issues <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} data-icon="inline-end" />
				</Button>
			</div>

			<Card aria-label="Milestone Hill Chart" className="pb-0">
				<CardHeader className="flex flex-wrap items-center gap-2 border-b">
					<CardTitle>Hill Chart</CardTitle>
					<span className="text-xs text-muted-foreground">
						{scopes.length} piece{scopes.length === 1 ? '' : 's'} of work
					</span>
					{unsaved && <span className="ml-auto text-xs text-amber-700 dark:text-amber-400">Unsaved changes</span>}
				</CardHeader>
				<CardContent>
					<div className="mx-auto max-w-4xl px-0 pt-4 sm:px-6">
						<HillPlot
							scopes={scopes}
							selectedId={selectedId}
							onMove={saving ? undefined : move}
							onSelect={setSelectedId}
						/>
					</div>
					<p className="text-xs text-muted-foreground">
						Drag a dot or use its slider below. Uphill: resolve unknowns. At the top: the approach is clear. Downhill:
						finish the work.
					</p>
					{!scopes.length && (
						<Empty className="mt-5 border border-dashed p-4">
							<EmptyHeader>
								<EmptyMedia variant="icon">
									<GraphIcon />
								</EmptyMedia>
								<EmptyTitle>What are the main pieces of this milestone?</EmptyTitle>
								<EmptyDescription>
									Add a few, such as “Checkout”, “Email delivery”, or “Launch marketing”. Each gets a dot you position
									yourself.
								</EmptyDescription>
							</EmptyHeader>
						</Empty>
					)}
					<div className="mt-4 divide-y">
						{scopes.map((scope, i) => (
							<div
								key={scope.id}
								className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-2 py-3 sm:grid-cols-[auto_minmax(8rem,1fr)_minmax(8rem,1fr)_auto]"
							>
								<div className="flex items-center gap-1">
									<Button
										size="icon-xs"
										className={cn(
											'rounded-full text-xs font-semibold text-white',
											selectedId === scope.id && 'ring-2 ring-offset-2 ring-offset-background'
										)}
										style={{ background: scope.color, ['--tw-ring-color' as string]: scope.color }}
										aria-label={`Select ${scope.name}`}
										aria-pressed={selectedId === scope.id}
										onClick={() => setSelectedId(scope.id)}
									>
										{i + 1}
									</Button>
									<ColorPicker
										color={scope.color}
										name={scope.name}
										disabled={saving}
										onChange={(color) => update(scope.id, { color })}
									/>
								</div>
								<Input
									aria-label={`Piece ${i + 1} name`}
									value={scope.name}
									maxLength={80}
									disabled={saving}
									aria-invalid={!scope.name.trim() || undefined}
									onChange={(e) => update(scope.id, { name: e.target.value })}
									onFocus={() => setSelectedId(scope.id)}
								/>
								<div className="col-start-2 row-start-2 min-w-0 sm:col-start-auto sm:row-start-auto">
									<Slider
										min={0}
										max={100}
										step={1}
										largeStep={10}
										value={[scope.position]}
										disabled={saving}
										aria-label={`${scope.name} position`}
										style={{ ['--hill-color' as string]: scope.color }}
										className="**:data-[slot=slider-range]:bg-(--hill-color) **:data-[slot=slider-thumb]:border-(--hill-color)"
										onValueChange={(v) => move(scope.id, Array.isArray(v) ? v[0] : v)}
									/>
									<p className="mt-1.5 text-xs text-muted-foreground" aria-live="polite">
										{hillPhase(scope.position)}
									</p>
								</div>
								<Tooltip>
									<TooltipTrigger
										render={
											<Button
												variant="ghost"
												size="icon-sm"
												className="col-start-3 row-start-1 text-muted-foreground hover:text-destructive sm:col-start-auto sm:row-start-auto"
												aria-label={`Remove ${scope.name}`}
												disabled={saving}
												onClick={() => remove(scope.id)}
											/>
										}
									>
										<HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
									</TooltipTrigger>
									<TooltipContent>Remove</TooltipContent>
								</Tooltip>
							</div>
						))}
					</div>
					<form
						className="mt-3 flex flex-wrap gap-2"
						onSubmit={(e) => {
							e.preventDefault();
							addScope();
						}}
					>
						<Input
							className="min-w-0 flex-1"
							aria-label="New piece of work"
							placeholder={full ? `Up to ${HILL_SCOPE_LIMIT} pieces` : 'Add a piece of work…'}
							value={newName}
							maxLength={80}
							disabled={saving || full}
							onChange={(e) => setNewName(e.target.value)}
						/>
						<Button type="submit" variant="outline" disabled={!newName.trim() || saving || full}>
							<HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} data-icon="inline-start" />
							Add dot
						</Button>
					</form>
					<p className="mt-2 mb-4 text-xs text-muted-foreground">
						Dot positions reflect your understanding of the work. Closing issues leaves them where you put them.
					</p>
				</CardContent>
				<CardFooter className="flex-col items-stretch gap-3 border-t bg-muted/40 py-4">
					<Field>
						<FieldLabel htmlFor="hill-note" className="text-xs text-muted-foreground">
							Update note <span className="font-normal">(optional)</span>
						</FieldLabel>
						<Textarea
							id="hill-note"
							rows={2}
							value={note}
							maxLength={2000}
							placeholder="What did you figure out? What’s still uncertain?"
							disabled={saving}
							onChange={(e) => setNote(e.target.value)}
						/>
					</Field>
					{stale && (
						<Alert>
							<AlertDescription className="text-amber-700 dark:text-amber-400">
								A newer update is available. Cancel your draft to load it before editing.
							</AlertDescription>
						</Alert>
					)}
					<div className="flex flex-wrap items-center gap-3">
						<Button disabled={!unsaved || !valid || saving || stale} onClick={save}>
							{saving ? 'Saving…' : 'Save update'}
						</Button>
						{(unsaved || stale) && (
							<Button variant="ghost" disabled={saving} onClick={() => reset()}>
								Cancel changes
							</Button>
						)}
						<span className="text-xs text-muted-foreground">
							{updates[0]
								? `Last saved ${ago(updates[0].createdAt)}`
								: 'Save your first snapshot to start the history.'}
						</span>
					</div>
				</CardFooter>
			</Card>

			{snapshot && (
				<Card className="mt-6" aria-label="Hill Chart history">
					<CardHeader className="flex flex-wrap items-center gap-2">
						<CardTitle>Progress history</CardTitle>
						<span className="text-xs text-muted-foreground">
							{historyIndex + 1} of {updates.length} recent updates
						</span>
						<div className="ml-auto flex gap-2">
							<Button
								variant="outline"
								size="sm"
								aria-label="Older snapshot"
								disabled={historyIndex >= updates.length - 1}
								onClick={() => setHistoryIndex((i) => i + 1)}
							>
								<HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} data-icon="inline-start" /> Older
							</Button>
							<Button
								variant="outline"
								size="sm"
								aria-label="Newer snapshot"
								disabled={historyIndex === 0}
								onClick={() => setHistoryIndex((i) => i - 1)}
							>
								Newer <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} data-icon="inline-end" />
							</Button>
						</div>
					</CardHeader>
					<CardContent>
						<p className="text-xs text-muted-foreground">
							{fullDate(snapshot.createdAt)}
							{snapshot.userName && ` · ${snapshot.userName}`}
						</p>
						<div className="mx-auto max-w-3xl pt-4">
							<HillPlot scopes={snapshot.scopes} label="Historical Hill Chart" />
						</div>
						<div className="flex flex-wrap gap-x-4 gap-y-2">
							{snapshot.scopes.map((scope, i) => (
								<span key={scope.id} className="flex items-center gap-1.5 text-xs">
									<span className="size-2 rounded-full" style={{ background: scope.color }} />
									{i + 1}. {scope.name}
									<span className="text-muted-foreground">· {hillPhase(scope.position)}</span>
								</span>
							))}
						</div>
						{snapshot.note && <p className="mt-3 border-t pt-3 text-sm whitespace-pre-wrap">{snapshot.note}</p>}
					</CardContent>
				</Card>
			)}
		</div>
	);
}

function ColorPicker({
	color,
	name,
	disabled,
	onChange
}: {
	color: string;
	name: string;
	disabled?: boolean;
	onChange: (color: string) => void;
}) {
	const [open, setOpen] = useState(false);
	return (
		<Popover open={open} onOpenChange={setOpen}>
			<Tooltip>
				<TooltipTrigger
					render={
						<PopoverTrigger
							render={
								<Button variant="ghost" size="icon-xs" disabled={disabled} aria-label={`Change color of ${name}`} />
							}
						/>
					}
				>
					<span className="size-3 rounded-sm ring-1 ring-foreground/20" style={{ background: color }} />
				</TooltipTrigger>
				<TooltipContent>Change color</TooltipContent>
			</Tooltip>
			<PopoverContent className="w-auto" align="start">
				<div className="flex gap-1.5" role="group" aria-label="Dot color">
					{HILL_COLORS.map((c) => (
						<Button
							key={c}
							size="icon-xs"
							className={cn('rounded-full', c === color && 'ring-2 ring-ring ring-offset-2 ring-offset-popover')}
							style={{ background: c }}
							aria-label={c}
							aria-pressed={c === color}
							onClick={() => {
								onChange(c);
								setOpen(false);
							}}
						/>
					))}
				</div>
			</PopoverContent>
		</Popover>
	);
}
