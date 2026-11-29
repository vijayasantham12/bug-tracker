import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Navigate, useNavigate, useSearchParams } from 'react-router';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { AuthCard, safeNext } from '@/components/shell/auth-card';
import { authQuery, type AuthState } from '@/hooks/use-bootstrap';
import { api } from '@/lib/api';
import { queryClient } from '@/lib/query';
import type { User } from '@/lib/types';

export default function LoginPage() {
	const { data, isPending } = useQuery(authQuery);
	const [params] = useSearchParams();
	const navigate = useNavigate();
	const next = safeNext(params.get('next'));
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
					<Skeleton className="h-8 w-full" />
				</div>
			</div>
		);
	if (data?.user) return <Navigate to={next} replace />;
	if (data?.needsSetup) return <Navigate to="/setup" replace />;

	async function submit(e: React.FormEvent) {
		e.preventDefault();
		if (busy) return;
		setBusy(true);
		setMessage('');
		try {
			const { user } = await api<{ user: User }>(
				'POST',
				'/api/auth/login',
				{ email: email.trim(), password },
				{ toastError: false }
			);
			queryClient.setQueryData<AuthState>(['auth'], { user, needsSetup: false });
			navigate(next, { replace: true });
		} catch (err) {
			setMessage((err as Error).message || 'Sign in failed');
			setBusy(false);
		}
	}

	return (
		<AuthCard title="Sign in">
			<form onSubmit={submit}>
				<FieldGroup>
					<Field>
						<FieldLabel htmlFor="email">Email</FieldLabel>
						<Input
							id="email"
							type="email"
							value={email}
							onChange={(e) => setEmail(e.target.value)}
							required
							autoFocus
							autoComplete="username"
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor="password">Password</FieldLabel>
						<Input
							id="password"
							type="password"
							value={password}
							onChange={(e) => setPassword(e.target.value)}
							required
							autoComplete="current-password"
						/>
					</Field>
					{message && (
						<Alert variant="destructive">
							<AlertDescription>{message}</AlertDescription>
						</Alert>
					)}
					<Button type="submit" className="w-full" disabled={busy}>
						{busy && <Spinner />}
						Sign in
					</Button>
				</FieldGroup>
			</form>
		</AuthCard>
	);
}
