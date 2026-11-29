import { useState } from 'react';
import { Link } from 'react-router';
import { HugeiconsIcon } from '@hugeicons/react';
import { MilestoneIcon, TrashIcon } from '@primer/octicons-react';
import { ArrowRight01Icon } from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Confirm } from '@/components/settings/confirm';
import { AppSelect } from '@/components/app-select';
import { DatePicker } from '@/components/date-picker';
import { AppDot } from '@/components/issue-icons';
import { FinishMilestoneDialog } from '@/components/milestone/finish-dialog';
import { useBootstrap } from '@/hooks/use-bootstrap';
import { CommitInput } from '@/components/settings/fields';
import { api } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { App, Milestone } from '@/lib/types';

const patch = (id: number, body: Partial<Pick<Milestone, 'name' | 'dueDate' | 'done'>>) =>
	api('PATCH', `/api/milestones/${id}`, body, { invalidate: 'all' }).catch(() => {});

/** Milestones table: app, rename, due date, done, Hill Chart link, delete; plus an add form. */
export function MilestonesTable({ milestones }: { milestones: Milestone[] }) {
	const { apps } = useBootstrap();
	const [appId, setAppId] = useState<number | null>(() => apps.find((a) => !a.archived)?.id ?? null);
	const [name, setName] = useState('');
	const [dueDate, setDueDate] = useState<string | null>(null);
	const [finishing, setFinishing] = useState<Milestone | null>(null);

	async function add() {
		if (!name.trim() || appId === null) return;
		try {
			await api(
				'POST',
				'/api/milestones',
				{ appId, name: name.trim(), ...(dueDate ? { dueDate } : {}) },
				{ invalidate: 'all' }
			);
			setName('');
			setDueDate(null);
		} catch {
			// api() already toasted the error
		}
	}

	return (
		<>
			{milestones.length ? (
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead>App</TableHead>
							<TableHead>Name</TableHead>
							<TableHead>Due</TableHead>
							<TableHead>Open / total</TableHead>
							<TableHead>Done</TableHead>
							<TableHead />
						</TableRow>
					</TableHeader>
					<TableBody>
						{milestones.map((m) => (
							<TableRow key={m.id} className={cn(m.done && 'opacity-60')}>
								<TableCell className="whitespace-nowrap text-muted-foreground">
									<AppName apps={apps} id={m.appId} />
								</TableCell>
								<TableCell className="min-w-32">
									<CommitInput
										value={m.name}
										maxLength={40}
										aria-label={`Name of ${m.name}`}
										onCommit={(v, el) => {
											if (v.trim()) patch(m.id, { name: v.trim() });
											else el.value = m.name;
										}}
									/>
								</TableCell>
								<TableCell>
									<DatePicker
										value={m.dueDate}
										placeholder="No date"
										label={`Due date of ${m.name}`}
										size="sm"
										className="w-32"
										onChange={(dueDate) => patch(m.id, { dueDate })}
									/>
								</TableCell>
								<TableCell className="text-muted-foreground tabular-nums">
									<Link to={`/?ms=${m.id}&status=all`} className="hover:underline">
										{m.openCount} / {m.totalCount}
									</Link>
								</TableCell>
								<TableCell>
									<Checkbox
										checked={m.done}
										aria-label={`${m.name} done`}
										// open issues can't hide in a finished milestone: ask where they go
										onCheckedChange={(done) => (done && m.openCount > 0 ? setFinishing(m) : patch(m.id, { done }))}
									/>
								</TableCell>
								<TableCell className="text-right whitespace-nowrap">
									<Button variant="link" size="xs" className="text-muted-foreground" render={<Link to={`/milestones/${m.id}`} />}>
										Hill Chart <HugeiconsIcon icon={ArrowRight01Icon} strokeWidth={2} data-icon="inline-end" />
									</Button>
									<Confirm
										title={`Delete milestone “${m.name}”?`}
										description={`Its Hill Chart and snapshots are deleted.${m.totalCount ? ` Its ${m.totalCount} issue(s) stay, without a milestone.` : ''}`}
										onConfirm={() => api('DELETE', `/api/milestones/${m.id}`, undefined, { invalidate: 'all' })}
										tooltip="Delete milestone"
										trigger={
											<Button
												variant="ghost"
												size="icon-xs"
												className="text-muted-foreground hover:text-destructive"
												aria-label={`Delete ${m.name}`}
											>
												<TrashIcon />
											</Button>
										}
									/>
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			) : (
				<Empty className="border border-dashed p-4">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<MilestoneIcon />
						</EmptyMedia>
						<EmptyTitle>No milestones yet</EmptyTitle>
						<EmptyDescription>
							Add a module of an app below, or type <code>^auth</code> in quick add.
						</EmptyDescription>
					</EmptyHeader>
				</Empty>
			)}
			<form
				className="mt-2 flex flex-wrap gap-2"
				onSubmit={(e) => {
					e.preventDefault();
					add();
				}}
			>
				<AppSelect apps={apps} value={appId} onChange={setAppId} label="App of the new milestone" />
				<Input
					value={name}
					onChange={(e) => setName(e.target.value)}
					placeholder="Payments v1"
					maxLength={40}
					aria-label="New milestone name"
					className="min-w-0 flex-1"
				/>
				<DatePicker value={dueDate} onChange={setDueDate} placeholder="Due (optional)" label="Due date (optional)" />
				<Button type="submit" variant="outline" disabled={!name.trim() || appId === null}>
					Add
				</Button>
				</form>
				{finishing && (
					<FinishMilestoneDialog milestone={finishing} open onOpenChange={(open) => !open && setFinishing(null)} />
				)}
				</>
	);
}

function AppName({ apps, id }: { apps: App[]; id: number }) {
	const app = apps.find((a) => a.id === id);
	if (!app) return null;
	return (
		<span className="inline-flex items-center gap-1.5">
			<AppDot color={app.color} />
			{app.name}
		</span>
	);
}
