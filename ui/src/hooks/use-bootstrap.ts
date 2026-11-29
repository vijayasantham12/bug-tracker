import { useQuery } from '@tanstack/react-query';
import { getJSON } from '@/lib/api';
import type { Bootstrap, User } from '@/lib/types';

export interface AuthState {
	user: User | null;
	needsSetup: boolean;
}

export const authQuery = { queryKey: ['auth'], queryFn: () => getJSON<AuthState>('/api/auth/state') };

/** Layout data for signed-in pages: apps, statuses, milestones, counts. Only use under the app shell. */
export function useBootstrap(): Bootstrap {
	const { data } = useQuery({
		queryKey: ['bootstrap'],
		queryFn: () => getJSON<Bootstrap>('/api/bootstrap')
	});
	// AppShell renders children only once bootstrap has loaded
	return data!;
}
