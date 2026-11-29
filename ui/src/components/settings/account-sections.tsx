import { useState } from 'react';
import { toast } from 'sonner';
import { HugeiconsIcon } from '@hugeicons/react';
import { KeyIcon, MailIcon, TrashIcon } from '@primer/octicons-react';
import { ArrowDown01Icon, Copy01Icon } from '@hugeicons/core-free-icons';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@/components/ui/input-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Confirm } from '@/components/settings/confirm';
import { copy } from '@/components/settings/copy';
import { IconTip } from '@/components/settings/fields';
import { api } from '@/lib/api';

const SETTINGS = [['settings']];
import { ago, fileSize } from '@/lib/format';
import type { ApiToken, Invite, Role, SettingsData, User } from '@/lib/types';

/** Read-only value shown once, with a Copy button. */
function OnceValue({ value, message, label }: { value: string; message: string; label: string }) {
	return (
		<InputGroup className="mt-2 max-w-lg">
			<InputGroupInput readOnly value={value} aria-label={label} className="text-xs" onFocus={(e) => e.currentTarget.select()} />
			<InputGroupAddon align="inline-end">
				<InputGroupButton onClick={() => copy(value, message)}>
					<HugeiconsIcon icon={Copy01Icon} strokeWidth={2} /> Copy
				</InputGroupButton>
			</InputGroupAddon>
		</InputGroup>
	);
}

const ROLES: { value: Role; label: string }[] = [
	{ value: 'member', label: 'member' },
	{ value: 'admin', label: 'admin' }
];

function RoleSelect({ value, onChange, label }: { value: Role; onChange: (r: Role) => void; label: string }) {
	return (
		<Select items={ROLES} value={value} onValueChange={(v) => v && onChange(v as Role)}>
			<SelectTrigger size="sm" aria-label={label}>
				<SelectValue />
			</SelectTrigger>
			<SelectContent>
				{ROLES.map((r) => (
					<SelectItem key={r.value} value={r.value}>
						{r.label}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}

export function AccountSection({ user }: { user: User }) {
	const [current, setCurrent] = useState('');
	const [next, setNext] = useState('');
	async function submit() {
		try {
			await api('POST', '/api/account/password', { current, next });
			setCurrent('');
			setNext('');
			toast.success('Password changed');
		} catch {
			// api() already toasted the error
		}
	}
	return (
		<>
			<p className="mb-3 text-xs text-muted-foreground">
				Signed in as {user.name} ({user.email}).
			</p>
			<form
				className="max-w-sm"
				onSubmit={(e) => {
					e.preventDefault();
					submit();
				}}
			>
				<FieldGroup className="gap-3">
					<Field>
						<FieldLabel htmlFor="pw-current">Current password</FieldLabel>
						<Input id="pw-current" type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
					</Field>
					<Field>
						<FieldLabel htmlFor="pw-next">New password (min 8)</FieldLabel>
						<Input id="pw-next" type="password" required minLength={8} autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
					</Field>
					<Button type="submit" variant="outline" className="self-start">
						Change password
					</Button>
				</FieldGroup>
			</form>
		</>
	);
}

function Details({ title, children }: { title: string; children: React.ReactNode }) {
	return (
		<Collapsible className="mt-3 max-w-3xl text-sm">
			<CollapsibleTrigger
				render={<Button variant="ghost" size="sm" className="-ml-2.5 font-medium data-panel-open:[&>svg]:rotate-180" />}
			>
				{title}
				<HugeiconsIcon icon={ArrowDown01Icon} strokeWidth={2} data-icon="inline-end" className="transition-transform" />
			</CollapsibleTrigger>
			<CollapsibleContent>{children}</CollapsibleContent>
		</Collapsible>
	);
}

function CopyLink({ text, message }: { text: string; message: string }) {
	return (
		<Button variant="link" size="xs" className="text-muted-foreground" onClick={() => copy(text, message)}>
			copy
		</Button>
	);
}

export function TokensSection({ tokens, captureUrl, mcpUrl }: { tokens: ApiToken[]; captureUrl: string; mcpUrl: string }) {
	const [name, setName] = useState('iPhone shortcut');
	const [token, setToken] = useState('');
	async function create() {
		try {
			const res = await api<{ token: string }>('POST', '/api/tokens', { name }, { invalidate: SETTINGS });
			setToken(res.token);
			copy(res.token, 'Token copied');
		} catch {
			// api() already toasted the error
		}
	}
	const mcpCommand = `claude mcp add --scope user --transport http bugs ${mcpUrl} --header "Authorization: Bearer ${token || '<your token>'}"`;
	const curl = `curl -s ${captureUrl} \\
  -H "Authorization: Bearer $BUGS_TOKEN" \\
  -H "content-type: application/json" \\
  -d '${JSON.stringify({ text: 'checkout crash on safari @shop !high *fri' })}'`;

	return (
		<>
			{tokens.length > 0 ? (
				<Table className="mb-3">
					<TableBody>
						{tokens.map((t) => (
							<TableRow key={t.id}>
								<TableCell>{t.name}</TableCell>
								<TableCell className="text-xs text-muted-foreground">
									created {ago(t.createdAt)} · {t.lastUsedAt ? `last used ${ago(t.lastUsedAt)}` : 'never used'}
								</TableCell>
								<TableCell className="text-right">
									<Confirm
										title={`Revoke “${t.name}”?`}
										description="Anything using it stops working."
										action="Revoke"
										onConfirm={() => api('DELETE', `/api/tokens/${t.id}`, undefined, { invalidate: SETTINGS })}
										trigger={
											<Button variant="ghost" size="xs" className="text-muted-foreground hover:text-destructive">
												Revoke
											</Button>
										}
									/>
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			) : (
				<Empty className="mb-3 border border-dashed p-4">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<KeyIcon />
						</EmptyMedia>
						<EmptyTitle>No API tokens yet</EmptyTitle>
						<EmptyDescription>
							Create one below to add issues from scripts, the iPhone Share sheet or Claude Code.
						</EmptyDescription>
					</EmptyHeader>
				</Empty>
			)}
			<form
				className="flex max-w-lg gap-2"
				onSubmit={(e) => {
					e.preventDefault();
					create();
				}}
			>
				<Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Token name" aria-label="Token name" className="min-w-0 flex-1" />
				<Button type="submit" variant="outline" disabled={!name.trim()}>
					Create token
				</Button>
			</form>
			{token && (
				<>
					<OnceValue value={token} message="Token copied" label="New token" />
					<p className="mt-1 text-xs text-muted-foreground">Shown only now. Paste it into the shortcut below.</p>
				</>
			)}

			<Details title="Set up “Add bug” in the iPhone Share sheet">
				<ol className="mt-2 list-decimal space-y-1.5 pl-5 text-foreground/80">
					<li>Create a token above and copy it (AirDrop or Notes it to your phone).</li>
					<li>
						On the iPhone open <b>Shortcuts</b> → <b>+</b> → name it <b>Add bug</b>. Tap the ⓘ (or the name) → turn on{' '}
						<b>Show in Share Sheet</b>, and set it to receive <b>Images</b>, <b>Text</b> and <b>URLs</b>. Set “If there’s
						no input” to <b>Continue</b>.
					</li>
					<li>
						Add <b>Ask for Input</b> → type <b>Text</b>, prompt “What’s the bug?”. You can type the same syntax as quick
						add: <code>@app !high ^v1.3 *fri</code>.
					</li>
					<li>
						Add <b>Base64 Encode</b> → input <b>Shortcut Input</b>, line breaks <b>None</b>.
					</li>
					<li>
						Add <b>Get Contents of URL</b>:
						<ul className="mt-1 list-disc space-y-0.5 pl-5">
							<li>
								URL: <code className="select-all">{captureUrl}</code> <CopyLink text={captureUrl} message="URL copied" />
							</li>
							<li>
								Method: <b>POST</b>
							</li>
							<li>
								Headers: <code>Authorization</code> = <code>Bearer &lt;your token&gt;</code>
							</li>
							<li>
								Request Body: <b>JSON</b> with <code>text</code> = <b>Provided Input</b> and <code>content</code> ={' '}
								<b>Base64 Encoded</b>
							</li>
						</ul>
					</li>
					<li>
						Add <b>Get Dictionary Value</b> → key <code>message</code>, then <b>Show Notification</b> with that value (it
						says e.g. “Added #42”).
					</li>
				</ol>
				<p className="mt-2 text-xs text-muted-foreground">
					Use it from Photos or a screenshot (attached as an image), Safari (the page becomes a link on the issue) or any
					text. Without <code>@app</code> it goes to Inbox. Leave the question empty and a screenshot gets a dated title.
					The phone must be able to reach <code>{captureUrl}</code>; if you only run this on your laptop or LAN, the
					shortcut works only on that network.
				</p>
			</Details>

			<Details title="Use it from Claude Code (MCP)">
				<p className="mt-2 text-foreground/80">
					Claude Code can then list, read, create, comment on and close issues from any project. Reading an issue
					includes its comments, history and attachments: screenshots come through as images and logs as text, so “find
					the root cause of #123” needs no copy-pasting. Run once (create a token above first):
				</p>
				<pre className="mt-2 overflow-x-auto rounded-lg bg-muted p-2.5 text-xs whitespace-pre-wrap">{mcpCommand}</pre>
				<CopyLink text={mcpCommand} message="Command copied" />
			</Details>

			<Details title="Use it from a terminal">
				<pre className="mt-2 overflow-x-auto rounded-lg bg-muted p-2.5 text-xs">{curl}</pre>
			</Details>
		</>
	);
}

export function UsersSection({ me, users, invites }: { me: User; users: SettingsData['users']; invites: Invite[] }) {
	const [email, setEmail] = useState('');
	const [role, setRole] = useState<Role>('member');
	const [url, setUrl] = useState('');
	async function invite() {
		try {
			const res = await api<{ url: string }>('POST', '/api/invites', { email: email.trim() || undefined, role }, { invalidate: SETTINGS });
			setUrl(res.url);
			setEmail('');
			copy(res.url, 'Invite link copied');
		} catch {
			// api() already toasted the error
		}
	}
	return (
		<>
			<Table>
				<TableHeader>
					<TableRow>
						<TableHead>Name</TableHead>
						<TableHead>Email</TableHead>
						<TableHead>Role</TableHead>
						<TableHead />
					</TableRow>
				</TableHeader>
				<TableBody>
					{users.map((u) => (
						<TableRow key={u.id}>
							<TableCell>{u.name}</TableCell>
							<TableCell className="text-muted-foreground">{u.email}</TableCell>
							<TableCell>
								{u.id === me.id ? (
									<span className="text-muted-foreground">{u.role} (you)</span>
								) : (
									<RoleSelect
										value={u.role}
										label={`Role of ${u.name}`}
										onChange={(r) => api('PATCH', `/api/users/${u.id}`, { role: r }, { invalidate: SETTINGS }).catch(() => {})}
									/>
								)}
							</TableCell>
							<TableCell className="text-right">
								{u.id !== me.id && (
									<Confirm
										title={`Remove ${u.name}?`}
										description="Their comments and history stay, without a name."
										action="Remove"
										onConfirm={() => api('DELETE', `/api/users/${u.id}`, undefined, { invalidate: SETTINGS })}
										trigger={
											<Button variant="ghost" size="xs" className="text-muted-foreground hover:text-destructive">
												Remove
											</Button>
										}
									/>
								)}
							</TableCell>
						</TableRow>
					))}
				</TableBody>
			</Table>

			<form
				className="mt-3 flex flex-wrap items-center gap-2"
				onSubmit={(e) => {
					e.preventDefault();
					invite();
				}}
			>
				<Input
					type="email"
					value={email}
					onChange={(e) => setEmail(e.target.value)}
					placeholder="Email (optional — locks the invite to it)"
					aria-label="Invite email (optional)"
					className="min-w-0 flex-1"
				/>
				<RoleSelect value={role} onChange={setRole} label="Invite role" />
				<Button type="submit" variant="outline">
					Create invite link
				</Button>
			</form>
			{url && (
				<>
					<OnceValue value={url} message="Invite link copied" label="Invite link" />
					<p className="mt-1 text-xs text-muted-foreground">The link is only shown once — send it to the person now.</p>
				</>
			)}

			<h3 className="mt-4 mb-1 text-xs font-medium text-muted-foreground">Pending invites</h3>
			{invites.length > 0 ? (
				<Table>
					<TableBody>
						{invites.map((inv) => (
							<TableRow key={inv.id}>
								<TableCell>{inv.email ?? 'anyone with the link'}</TableCell>
								<TableCell className="text-xs text-muted-foreground">
									{inv.role} · expires {ago(inv.expiresAt)}
								</TableCell>
								<TableCell className="text-right">
									<IconTip tip="Revoke invite">
										<Button
											variant="ghost"
											size="icon-xs"
											className="text-muted-foreground hover:text-destructive"
											aria-label={`Revoke invite for ${inv.email ?? 'anyone'}`}
											onClick={() => api('DELETE', `/api/invites/${inv.id}`, undefined, { invalidate: SETTINGS }).catch(() => {})}
										>
											<TrashIcon />
										</Button>
									</IconTip>
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			) : (
				<Empty className="border border-dashed p-4">
					<EmptyHeader>
						<EmptyMedia variant="icon">
							<MailIcon />
						</EmptyMedia>
						<EmptyTitle>No pending invites</EmptyTitle>
						<EmptyDescription>Create an invite link above and send it to a teammate.</EmptyDescription>
					</EmptyHeader>
				</Empty>
			)}
		</>
	);
}

export function BackupsSection({ backup }: { backup: NonNullable<SettingsData['backup']> }) {
	const [busy, setBusy] = useState(false);
	async function backupNow() {
		setBusy(true);
		try {
			await api('POST', '/api/backup', undefined, { invalidate: SETTINGS });
			toast.success('Backup saved');
		} catch {
			// api() already toasted the error
		} finally {
			setBusy(false);
		}
	}
	if (!backup.enabled)
		return (
			<p className="text-xs text-muted-foreground">
				Off: backups need S3 configured, and <code>BACKUP_KEEP_DAYS</code> above 0.
			</p>
		);
	return (
		<>
			<p className="mb-3 text-xs text-muted-foreground">
				A <code>pg_dump</code> goes to the attachments bucket every night (UTC), under <code>backups/</code>. Restore with{' '}
				<code>pg_restore --clean --if-exists --no-owner -d "$DATABASE_URL" file.dump</code>.
			</p>
			<p className="mb-2 text-sm">
				{backup.last ? (
					<>
						Last backup {ago(backup.last.at)} · {fileSize(backup.last.size)} · <code className="text-xs">{backup.last.key}</code>
					</>
				) : (
					'No backup yet.'
				)}
			</p>
			{backup.error && (
				<Alert variant="destructive" className="mb-2">
					<AlertDescription>Last attempt failed: {backup.error}</AlertDescription>
				</Alert>
			)}
			<Button variant="outline" disabled={busy} onClick={backupNow}>
				{busy ? 'Backing up…' : 'Back up now'}
			</Button>
		</>
	);
}
