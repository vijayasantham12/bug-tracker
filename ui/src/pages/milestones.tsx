import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { HugeiconsIcon } from '@hugeicons/react';
import { MilestoneIcon } from '@primer/octicons-react';
import { ArrowDown01Icon, ArrowRight01Icon, PlusSignIcon } from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Progress } from '@/components/ui/progress';
import { AppSelect } from '@/components/app-select';
import { AppDot } from '@/components/issue-icons';
import { MilestoneNameInput } from '@/components/milestone/name-input';
import { UnknownApp } from '@/components/milestone/unknown-app';
import { MilestonesTable } from '@/components/settings/milestones-section';
import { useBootstrap } from '@/hooks/use-bootstrap';
import { useNewMilestone } from '@/hooks/use-new-milestone';
import { api } from '@/lib/api';
import { doneWhen, groupByApp, milestoneAge } from '@/lib/milestones';
import { cn } from '@/lib/utils';
import type { App, Milestone } from '@/lib/types';

/** Milestones under a heading per app (project). */
function ByApp({ items, apps }: { items: Milestone[]; apps: App[] }) {
	return (
		<div className="space-y-6">
			{groupByApp(items, apps).map(({ app, items }) => (
				<section key={app.id} aria-labelledby={`app-${app.id}`}>
					<h2 id={`app-${app.id}`} className="mb-2 flex items-center gap-2 text-sm font-medium">
						<AppDot color={app.color} />
						{app.name}
						<span className="text-xs font-normal text-muted-foreground">{items.length}</span>
					</h2>
					<MilestoneCards items={items} />
				</section>
			))}
		</div>
	);
}

function MilestoneCards({ items }: { items: Milestone[] }) {
	return (
		<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
			{items.map((m) => {
				const done = m.totalCount - m.openCount;
				const goal = doneWhen(m.description);
				const age = milestoneAge(m);
				return (
					<Link key={m.id} to={`/milestones/${m.id}`} className="group rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50">
						<Card className="h-full transition-shadow group-hover:ring-foreground/30">
							<CardHeader>
								<CardTitle className="flex items-center gap-1.5">
									<MilestoneIcon className="size-4 text-muted-foreground" />
									{m.name}
								</CardTitle>
								<CardDescription className="text-xs">
									{done}/{m.totalCount} issues closed{m.dueDate && ` · Due ${m.dueDate}`}
									{' · '}
									<span className={cn(age.overdue && 'font-medium text-amber-700 dark:text-amber-400')}>{age.text}</span>
								</CardDescription>
							</CardHeader>
							<CardContent className="space-y-3">
								<p className={cn('line-clamp-2 text-sm', !goal && 'text-muted-foreground italic')}>
									{goal || 'No “done when” yet'}
								</p>
								<Progress
									value={m.totalCount ? (done / m.totalCount) * 100 : 0}
									aria-label={`${m.name}: ${done} of ${m.totalCount} closed`}
									className="**:data-[slot=progress-indicator]:bg-green-500 **:data-[slot=progress-track]:h-1.5"
								/>
							</CardContent>
							<CardFooter className="mt-auto gap-1 text-sm text-muted-foreground">
								{m.hillRevision ? 'Open Hill Chart' : 'Set up Hill Chart'}
								<HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} className="size-4" />
							</CardFooter>
						</Card>
					</Link>
				);
			})}
		</div>
	);
}

export default function MilestonesPage() {
	const { milestones, apps } = useBootstrap();
	const navigate = useNavigate();
	const draft = useNewMilestone(apps);
	const [busy, setBusy] = useState(false);
	const nameInput = useRef<HTMLInputElement>(null);
	const active = milestones.filter((m) => !m.done);
	const completed = milestones.filter((m) => m.done);

	async function create() {
		if (!draft.valid || busy) return;
		setBusy(true);
		try {
			const { id } = await api<{ id: number }>(
				'POST',
				'/api/milestones',
				{ appId: draft.appId, name: draft.name },
				{ invalidate: [['bootstrap']] }
			);
			draft.reset();
			navigate(`/milestones/${id}`);
		} catch {
			// api() already toasted the error
		} finally {
			setBusy(false);
		}
	}

	return (
		<div>
			<title>Milestones · Bugs</title>
			<div className="mb-5">
				<h1 className="text-xl font-semibold">Milestones</h1>
				<p className="mt-1 text-sm text-muted-foreground">
					Each milestone is a module of one app: a “done when” sentence, a few pieces, and small issues you close daily.
				</p>
			</div>
			<form
				className="mb-5 flex max-w-2xl flex-wrap gap-2"
				onSubmit={(e) => {
					e.preventDefault();
					create();
				}}
			>
				<AppSelect apps={apps} value={draft.appId} onChange={draft.pickApp} label="App of the new milestone" />
				<MilestoneNameInput
					ref={nameInput}
					className="min-w-48 flex-1"
					apps={apps}
					value={draft.text}
					onChange={draft.setText}
					aria-label="Milestone name, optionally with @app"
					aria-invalid={draft.unknownApp !== undefined || undefined}
					placeholder="New milestone… (e.g. Auth @matchouse)"
					disabled={busy}
				/>
				<Button type="submit" disabled={!draft.valid || busy}>
					{busy ? 'Creating…' : 'Create milestone'}
				</Button>
				<UnknownApp name={draft.unknownApp} />
			</form>

			{active.length ? (
				<ByApp items={active} apps={apps} />
			) : (
				<Empty className="border border-dashed">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<MilestoneIcon />
						</EmptyMedia>
						<EmptyTitle>{completed.length ? 'No active milestones' : 'No milestones yet'}</EmptyTitle>
						<EmptyDescription>
							A milestone is a module of one app, like “Auth” or “Payments v1”. Name one above, or use{' '}
							<code>^milestone</code> when adding an issue to an app.
						</EmptyDescription>
					</EmptyHeader>
					<EmptyContent>
						<Button variant="outline" size="sm" onClick={() => nameInput.current?.focus()}>
							<HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} data-icon="inline-start" />
							Create a milestone
						</Button>
					</EmptyContent>
				</Empty>
			)}

			{completed.length > 0 && (
				<Collapsible className="mt-6">
					<CollapsibleTrigger
						render={<Button variant="ghost" size="sm" className="mb-3 text-muted-foreground data-panel-open:[&>svg]:rotate-180" />}
					>
						Completed milestones · {completed.length}
						<HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} data-icon="inline-end" className="transition-transform" />
					</CollapsibleTrigger>
					<CollapsibleContent>
						<ByApp items={completed} apps={apps} />
					</CollapsibleContent>
				</Collapsible>
			)}

			{milestones.length > 0 && (
				<Card size="sm" className="mt-8">
					<CardHeader>
						<CardTitle>Manage milestones</CardTitle>
						<CardDescription className="text-xs">
							Rename, set due dates, mark done or delete. Deleting one deletes its Hill Chart; its issues stay, without a
							milestone.
						</CardDescription>
					</CardHeader>
					<CardContent className="overflow-x-auto">
						<MilestonesTable milestones={milestones} />
					</CardContent>
				</Card>
			)}
		</div>
	);
}
