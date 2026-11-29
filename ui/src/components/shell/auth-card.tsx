import { useEffect } from 'react';
import { BugIcon } from '@primer/octicons-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

/** Centered card for the signed-out pages (sign in, first-run setup, invites). */
export function AuthCard({
	title,
	subtitle,
	children
}: {
	title: string;
	subtitle?: string;
	children: React.ReactNode;
}) {
	useEffect(() => {
		document.title = `${title} · Bugs`;
	}, [title]);
	return (
		<div className="flex min-h-svh items-start justify-center px-4 pt-16">
			<Card className="w-full max-w-sm">
				<CardHeader>
					<div className="mb-2 flex items-center gap-1 text-lg font-semibold">
						<BugIcon className="size-5" aria-hidden />
						bugs
					</div>
					<CardTitle>{title}</CardTitle>
					{subtitle && <CardDescription>{subtitle}</CardDescription>}
				</CardHeader>
				<CardContent>{children}</CardContent>
			</Card>
		</div>
	);
}

/** `?next=` target if it is a same-site path ("/x", not "//host" or "/\host"). */
export function safeNext(next: string | null) {
	return next && /^\/(?![/\\])/.test(next) ? next : '/';
}
