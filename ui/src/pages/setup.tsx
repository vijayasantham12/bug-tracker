import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Navigate, useNavigate } from 'react-router';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { AuthCard } from '@/components/shell/auth-card';
import { authQuery, type AuthState } from '@/hooks/use-bootstrap';
import { ApiError, api } from '@/lib/api';
import { queryClient } from '@/lib/query';
import type { User } from '@/lib/types';

export default function SetupPage() {
	const { data, isPending } = useQuery(authQuery);
	const navigate = useNavigate();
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
	// users exist already: the first-run page is closed
	if (!data?.needsSetup) return <Navigate to={data?.user ? '/' : '/login'} replace />;

	async function submit(e: React.FormEvent) {
		e.preventDefault();
		if (busy) return;
		setBusy(true);
		setMessage('');
		try {
			const { user } = await api<{ user: User }>(
				'POST',
				'/api/auth/setup',
				{ email: email.trim(), name: name.trim(), password },
				{ toastError: false }
			);
			queryClient.setQueryData<AuthState>(['auth'], { user, needsSetup: false });
			navigate('/', { replace: true });
		} catch (err) {
			if (err instanceof ApiError && err.status === 409) {
				// someone else finished setup first
				queryClient.setQueryData<AuthState>(['auth'], { user: null, needsSetup: false });
				navigate('/login', { replace: true });
				return;
			}
			setMessage((err as Error).message || 'Setup failed');
			setBusy(false);
		}
	}

	return (
		<AuthCard
			title="Create admin account"
			subtitle="First run — this account will be the admin. You can invite others afterwards."
		>
			<form onSubmit={submit}>
				<FieldGroup>
					<Field>
						<FieldLabel htmlFor="name">Name</FieldLabel>
						<Input id="name" value={name} onChange={(e) => setName(e.target.value)} required autoFocus autoComplete="name" />
					</Field>
					<Field>
						<FieldLabel htmlFor="email">Email</FieldLabel>
						<Input
							id="email"
							type="email"
							value={email}
							onChange={(e) => setEmail(e.target.value)}
							required
							autoComplete="email"
						/>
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
						Create admin
					</Button>
				</FieldGroup>
			</form>
		</AuthCard>
	);
}
