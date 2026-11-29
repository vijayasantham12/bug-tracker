import { useState } from 'react';
import { Link } from 'react-router';
import { HugeiconsIcon } from '@hugeicons/react';
import { PackageIcon, TrashIcon } from '@primer/octicons-react';
import { ArrowDown01Icon, ArrowUp01Icon } from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { StatusIcon } from '@/components/issue-icons';
import { Confirm } from '@/components/settings/confirm';
import { ColorInput, CommitInput, IconTip } from '@/components/settings/fields';
import { api } from '@/lib/api';
import { APP_NAME_MAX, toAppName } from '@/lib/appname';
import { cn } from '@/lib/utils';
import type { App, Status } from '@/lib/types';

const quiet = (p: Promise<unknown>) => p.catch(() => {});
const patchStatus = (id: number, body: Partial<Status> | { move: -1 | 1 }) =>
	quiet(api('PATCH', `/api/statuses/${id}`, body, { invalidate: 'all' }));
const patchApp = (id: number, body: Partial<Pick<App, 'name' | 'color' | 'archived'>>) =>
	api('PATCH', `/api/apps/${id}`, body, { invalidate: 'all' });

export function StatusesTable({ statuses }: { statuses: Status[] }) {
	const [name, setName] = useState('');
	const [closed, setClosed] = useState(false);
	const defaultId = statuses.find((s) => s.isDefault)?.id;

	async function add() {
		if (!name.trim()) return;
		try {
			await api('POST', '/api/statuses', { name: name.trim(), isClosed: closed }, { invalidate: 'all' });
			setName('');
			setClosed(false);
		} catch {
			// api() already toasted the error
		}
	}

	return (
		<>
			<RadioGroup
				value={defaultId === undefined ? '' : String(defaultId)}
				onValueChange={(v) => patchStatus(Number(v), { isDefault: true })}
				aria-label="Default status"
			>
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead>Order</TableHead>
							<TableHead>Name</TableHead>
							<TableHead>Color</TableHead>
							<TableHead>Closed</TableHead>
							<TableHead>Default</TableHead>
							<TableHead />
						</TableRow>
					</TableHeader>
					<TableBody>
						{statuses.map((s, i) => (
							<TableRow key={s.id}>
								<TableCell className="whitespace-nowrap">
									<div className="flex items-center">
										<IconTip tip="Move up">
											<Button
												variant="ghost"
												size="icon-xs"
												disabled={i === 0}
												aria-label={`Move ${s.name} up`}
												onClick={() => patchStatus(s.id, { move: -1 })}
											>
												<HugeiconsIcon icon={ArrowUp01Icon} strokeWidth={2} />
											</Button>
										</IconTip>
										<IconTip tip="Move down">
											<Button
												variant="ghost"
												size="icon-xs"
												disabled={i === statuses.length - 1}
												aria-label={`Move ${s.name} down`}
												onClick={() => patchStatus(s.id, { move: 1 })}
											>
												<HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} />
											</Button>
										</IconTip>
										<StatusIcon status={s} className="ml-1" />
									</div>
								</TableCell>
								<TableCell className="min-w-28">
									<CommitInput
										value={s.name}
										aria-label={`Name of status ${s.name}`}
										onCommit={(v, el) => {
											if (v.trim()) patchStatus(s.id, { name: v.trim() });
											else el.value = s.name;
										}}
									/>
								</TableCell>
								<TableCell>
									<ColorInput
										value={s.color}
										label={`Color of ${s.name}`}
										onCommit={(color) => patchStatus(s.id, { color })}
									/>
								</TableCell>
								<TableCell>
									<Checkbox
										checked={s.isClosed}
										aria-label={`${s.name} is closed`}
										onCheckedChange={(isClosed) => patchStatus(s.id, { isClosed })}
									/>
								</TableCell>
								<TableCell>
									<RadioGroupItem value={String(s.id)} aria-label={`${s.name} is the default`} />
								</TableCell>
								<TableCell className="text-right">
									<Confirm
										title={`Delete status “${s.name}”?`}
										description="Its issues move to the default status."
										onConfirm={() => api('DELETE', `/api/statuses/${s.id}`, undefined, { invalidate: 'all' })}
										tooltip="Delete status"
										trigger={
											<Button
												variant="ghost"
												size="icon-xs"
												className="text-muted-foreground hover:text-destructive"
												disabled={s.isDefault}
												aria-label={`Delete ${s.name}`}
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
			</RadioGroup>
			<form
				className="mt-2 flex items-center gap-2"
				onSubmit={(e) => {
					e.preventDefault();
					add();
				}}
			>
				<Input
					value={name}
					onChange={(e) => setName(e.target.value)}
					placeholder="New status"
					aria-label="New status name"
					className="flex-1"
				/>
				<Label className="text-xs font-normal text-muted-foreground">
					<Checkbox checked={closed} onCheckedChange={setClosed} /> closed
				</Label>
				<Button type="submit" variant="outline" disabled={!name.trim()}>
					Add
				</Button>
			</form>
		</>
	);
}

export function AppsTable({ apps }: { apps: App[] }) {
	const [name, setName] = useState('');

	async function add() {
		const n = toAppName(name);
		if (!n) return;
		try {
			await api('POST', '/api/apps', { name: n }, { invalidate: 'all' });
			setName('');
		} catch {
			// api() already toasted the error
		}
	}

	return (
		<>
			{apps.length ? (
				<Table>
					<TableHeader>
						<TableRow>
							<TableHead>Name</TableHead>
							<TableHead>Color</TableHead>
							<TableHead>Open / total</TableHead>
							<TableHead>Archived</TableHead>
							<TableHead />
						</TableRow>
					</TableHeader>
					<TableBody>
						{apps.map((a) => (
							<TableRow key={a.id} className={cn(a.archived && 'opacity-60')}>
								<TableCell className="min-w-28">
									<CommitInput
										value={a.name}
										maxLength={APP_NAME_MAX}
										aria-label={`Name of app ${a.name}`}
										// "Admin Panel" → "admin-panel" as you type
										rewrite={(v) => toAppName(v, true)}
										onCommit={(v, el) => {
											const n = toAppName(v);
											el.value = n || a.name;
											if (n && n !== a.name) patchApp(a.id, { name: n }).catch(() => (el.value = a.name));
										}}
									/>
								</TableCell>
								<TableCell>
									<ColorInput
										value={a.color}
										label={`Color of ${a.name}`}
										onCommit={(color) => quiet(patchApp(a.id, { color }))}
									/>
								</TableCell>
								<TableCell className="text-muted-foreground tabular-nums">
									<Link to={`/?app=${encodeURIComponent(a.name)}&status=all`} className="hover:underline">
										{a.openCount} / {a.totalCount}
									</Link>
								</TableCell>
								<TableCell>
									<Switch
										size="sm"
										checked={a.archived}
										aria-label={`${a.name} archived`}
										onCheckedChange={(archived) => quiet(patchApp(a.id, { archived }))}
									/>
								</TableCell>
								<TableCell className="text-right">
									<Tooltip>
										<TooltipTrigger render={<span className="inline-flex" />}>
											<Confirm
												title={`Delete app “${a.name}”?`}
												onConfirm={() => api('DELETE', `/api/apps/${a.id}`, undefined, { invalidate: 'all' })}
												trigger={
													<Button
														variant="ghost"
														size="icon-xs"
														className="text-muted-foreground hover:text-destructive"
														disabled={a.totalCount > 0}
														aria-label={`Delete ${a.name}`}
													>
														<TrashIcon />
													</Button>
												}
											/>
										</TooltipTrigger>
										<TooltipContent>{a.totalCount > 0 ? 'Has issues — archive instead' : 'Delete'}</TooltipContent>
									</Tooltip>
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			) : (
				<Empty className="border border-dashed p-4">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<PackageIcon />
						</EmptyMedia>
						<EmptyTitle>No apps yet</EmptyTitle>
						<EmptyDescription>
							Apps group issues by product. Add one below, or type <code>@name</code> in quick add.
						</EmptyDescription>
					</EmptyHeader>
				</Empty>
			)}
			<form
				className="mt-2 flex gap-2"
				onSubmit={(e) => {
					e.preventDefault();
					add();
				}}
			>
				<Input
					value={name}
					onChange={(e) => setName(toAppName(e.target.value, true))}
					maxLength={APP_NAME_MAX}
					placeholder="new-app (lowercase, no spaces)"
					aria-label="New app name"
					className="flex-1"
				/>
				<Button type="submit" variant="outline" disabled={!toAppName(name)}>
					Add
				</Button>
			</form>
		</>
	);
}
