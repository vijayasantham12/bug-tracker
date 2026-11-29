import { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { HugeiconsIcon } from '@hugeicons/react';
import { MilestoneIcon } from '@primer/octicons-react';
import { ArrowDown01Icon, ArrowRight01Icon, PlusSignIcon } from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { MilestonesTable } from '@/components/settings/milestones-section';
import { useBootstrap } from '@/hooks/use-bootstrap';
import { api } from '@/lib/api';
import type { Milestone } from '@/lib/types';

function MilestoneCards({ items }: { items: Milestone[] }) {
	return (
		<div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
			{items.map((m) => {
				const done = m.totalCount - m.openCount;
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
								</CardDescription>
							</CardHeader>
							<CardContent>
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
	const { milestones } = useBootstrap();
	const navigate = useNavigate();
	const [name, setName] = useState('');
	const [busy, setBusy] = useState(false);
	const nameInput = useRef<HTMLInputElement>(null);
	const active = milestones.filter((m) => !m.done);
	const completed = milestones.filter((m) => m.done);

	async function create() {
		if (!name.trim() || busy) return;
		setBusy(true);
		try {
			const { id } = await api<{ id: number }>('POST', '/api/milestones', { name: name.trim() }, { invalidate: [['bootstrap']] });
			setName('');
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
				<p className="mt-1 text-sm text-muted-foreground">Track what’s finished and what you’re still figuring out.</p>
			</div>
			<form
				className="mb-5 flex max-w-lg gap-2"
				onSubmit={(e) => {
					e.preventDefault();
					create();
				}}
			>
				<Input
					ref={nameInput}
					className="min-w-0 flex-1"
					value={name}
					onChange={(e) => setName(e.target.value)}
					maxLength={40}
					aria-label="Milestone name"
					placeholder="New milestone…"
					disabled={busy}
				/>
				<Button type="submit" disabled={!name.trim() || busy}>
					{busy ? 'Creating…' : 'Create milestone'}
				</Button>
			</form>

			{active.length ? (
				<MilestoneCards items={active} />
			) : (
				<Empty className="border border-dashed">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<MilestoneIcon />
						</EmptyMedia>
						<EmptyTitle>{completed.length ? 'No active milestones' : 'No milestones yet'}</EmptyTitle>
						<EmptyDescription>
							A milestone is a target release with a Hill Chart. Name one above, or use <code>^milestone</code> when
							adding an issue.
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
						<MilestoneCards items={completed} />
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
