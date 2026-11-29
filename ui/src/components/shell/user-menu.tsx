import { useNavigate } from 'react-router';
import { GearIcon, SignOutIcon } from '@primer/octicons-react';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuTrigger
} from '@/components/ui/dropdown-menu';
import { HeaderTip } from '@/components/shell/header-tooltip';
import type { AuthState } from '@/hooks/use-bootstrap';
import { api } from '@/lib/api';
import { queryClient } from '@/lib/query';
import type { User } from '@/lib/types';

const initials = (name: string) =>
	name
		.split(/\s+/)
		.filter(Boolean)
		.slice(0, 2)
		.map((w) => w[0]!.toUpperCase())
		.join('') || '?';

export function useSignOut() {
	const navigate = useNavigate();
	return async () => {
		try {
			await api('POST', '/api/auth/logout');
		} catch {
			return; // api() toasted the error; stay signed in
		}
		await navigate('/login', { replace: true });
		queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth' });
		queryClient.setQueryData<AuthState>(['auth'], { user: null, needsSetup: false });
	};
}

/** Name + email, Settings and Sign out. */
export function UserMenu({ user }: { user: User }) {
	const navigate = useNavigate();
	const signOut = useSignOut();
	return (
		<DropdownMenu>
			<HeaderTip
				label="Account"
				render={
					<DropdownMenuTrigger
						render={<Button variant="ghost" size="icon" className="rounded-full" aria-label={`Account: ${user.name}`} />}
					/>
				}
			>
				<Avatar className="size-7">
					<AvatarFallback className="text-xs">{initials(user.name)}</AvatarFallback>
				</Avatar>
			</HeaderTip>
			<DropdownMenuContent align="end" className="w-56">
				<DropdownMenuGroup>
					<DropdownMenuLabel>
						<div className="truncate text-sm font-medium text-foreground">{user.name}</div>
						<div className="truncate text-xs font-normal">{user.email}</div>
					</DropdownMenuLabel>
				</DropdownMenuGroup>
				<DropdownMenuSeparator />
				<DropdownMenuItem onClick={() => navigate('/settings')}>
					<GearIcon />
					Settings
				</DropdownMenuItem>
				<DropdownMenuItem onClick={signOut}>
					<SignOutIcon />
					Sign out
				</DropdownMenuItem>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
