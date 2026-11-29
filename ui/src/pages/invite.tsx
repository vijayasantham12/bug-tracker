import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link, useNavigate, useParams } from 'react-router';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { AuthCard } from '@/components/shell/auth-card';
import type { AuthState } from '@/hooks/use-bootstrap';
import { api, getJSON } from '@/lib/api';
import { queryClient } from '@/lib/query';
import type { Role, User } from '@/lib/types';

interface InviteState {
	invite: { email: string | null; role: Role } | null;
	signedInAs: string | null;
}

export default function InvitePage() {
	const { token = '' } = useParams();
	const navigate = useNavigate();
	const url = `/api/invite-tokens/${encodeURIComponent(token)}`;
	const { data, isPending, isError } = useQuery({
		queryKey: ['invite', token],
		queryFn: () => getJSON<InviteState>(url),
		retry: false
	});
	const [name, setName] = useState('');
	const [email, setEmail] = useState('');
	const [password, setPassword] = useState('');
	const [message, setMessage] = useState('');
	const [busy, setBusy] = useState(false);

	if (isPending)
		return (
			<div className="flex min-h-svh items-start justify-center px-4 pt-16" aria-busy="true" aria-label="Loading">
				<div className="w-full max-w-sm space-y-4 rounded-xl p-4 ring-1 ring-foreground/10">
					<Skeleton className="h-6 w-16" />
					<Skeleton className="h-5 w-40" />
					<div className="space-y-2">
						<Skeleton className="h-4 w-20" />
						<Skeleton className="h-8 w-full" />
					</div>
					<div className="space-y-2">
						<Skeleton className="h-4 w-20" />
						<Skeleton className="h-8 w-full" />
					</div>
					<div className="space-y-2">
						<Skeleton className="h-4 w-20" />
						<Skeleton className="h-8 w-full" />
					</div>
					<Skeleton className="h-8 w-full" />
				</div>
			</div>
		);

	const invite = data?.invite;
	if (isError || !invite)
		return (
			<AuthCard title="Invite not valid" subtitle="This link has expired or was already used. Ask for a new one.">
				<Button variant="link" className="px-0" render={<Link to="/login" />} nativeButton={false}>
					Go to sign in
				</Button>
			</AuthCard>
		);

	async function submit(e: React.FormEvent) {
		e.preventDefault();
		if (busy || !invite) return;
		setBusy(true);
		setMessage('');
		try {
			const { user } = await api<{ user: User }>(
				'POST',
				url,
				// an invite made for a specific email can only be used with that email
				{ email: invite.email ?? email.trim(), name: name.trim(), password },
				{ toastError: false }
			);
			// a different account may have been signed in before: drop its cached data
			queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
			queryClient.setQueryData<AuthState>(['auth'], { user, needsSetup: false });
			navigate('/', { replace: true });
		} catch (err) {
			setMessage((err as Error).message || 'Could not create the account');
			setBusy(false);
		}
	}

	return (
		<AuthCard title="Join the bug tracker" subtitle={`Create your account${invite.role === 'admin' ? ' (admin)' : ''}.`}>
			<form onSubmit={submit}>
				<FieldGroup>
					{data.signedInAs && (
						<Alert>
							<AlertDescription className="text-amber-700 dark:text-amber-400">
								You're signed in as {data.signedInAs}. Creating an account here will switch you to the new account.
							</AlertDescription>
						</Alert>
					)}
					<Field>
						<FieldLabel htmlFor="name">Name</FieldLabel>
						<Input id="name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus autoComplete="name" />
					</Field>
					<Field>
						<FieldLabel htmlFor="email">Email</FieldLabel>
						{invite.email ? (
							<Input id="email" value={invite.email} disabled />
						) : (
							<Input
								id="email"
								type="email"
								value={email}
								onChange={(e) => setEmail(e.target.value)}
								required
								autoComplete="email"
							/>
						)}
					</Field>
					<Field>
						<FieldLabel htmlFor="password">Password</FieldLabel>
						<Input
							id="password"
							type="password"
							placeholder="At least 8 characters"
							value={password}
							onChange={(e) => setPassword(e.target.value)}
							required
							minLength={8}
							autoComplete="new-password"
						/>
					</Field>
					{message && (
						<Alert variant="destructive">
							<AlertDescription>{message}</AlertDescription>
						</Alert>
					)}
					<Button type="submit" className="w-full" disabled={busy}>
						{busy && <Spinner />}
						Create account
					</Button>
				</FieldGroup>
			</form>
		</AuthCard>
	);
}
