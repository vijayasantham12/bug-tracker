import { QueryClientProvider, useQuery } from '@tanstack/react-query';
import { createBrowserRouter, Navigate, Outlet, useLocation } from 'react-router';
import { RouterProvider } from 'react-router/dom';
import { ThemeProvider } from 'next-themes';
import { Toaster } from '@/components/ui/sonner';
import { UnsavedDialog } from '@/components/unsaved-dialog';
import { TooltipProvider } from '@/components/ui/tooltip';
import { Spinner } from '@/components/ui/spinner';
import { queryClient } from '@/lib/query';
import { authQuery } from '@/hooks/use-bootstrap';
import AppShell from '@/components/app-shell';
import { ShellSkeleton } from '@/components/shell/shell-skeleton';

function FullPageSpinner() {
	return (
		<div className="flex h-svh items-center justify-center">
			<Spinner className="size-6" />
		</div>
	);
}

/** Signed-in area: redirects to /setup (no users yet) or /login. */
function RequireAuth() {
	const { data, isPending } = useQuery(authQuery);
	const location = useLocation();
	if (isPending) return <ShellSkeleton />;
	if (!data?.user) {
		if (data?.needsSetup) return <Navigate to="/setup" replace />;
		const next = encodeURIComponent(location.pathname + location.search);
		return <Navigate to={`/login?next=${next}`} replace />;
	}
	return (
		<AppShell>
			<Outlet />
		</AppShell>
	);
}

/** Each page is its own chunk, fetched the first time its route is visited. */
const page = (load: () => Promise<{ default: React.ComponentType }>) => async () => ({
	Component: (await load()).default
});

const router = createBrowserRouter([
	{
		// Shown only while the first page's chunk loads; later navigations keep the current page
		// on screen until the next chunk is ready (no Suspense boundary, so nothing blanks).
		hydrateFallbackElement: <FullPageSpinner />,
		children: [
			{ path: '/login', lazy: page(() => import('@/pages/login')) },
			{ path: '/setup', lazy: page(() => import('@/pages/setup')) },
			{ path: '/invite/:token', lazy: page(() => import('@/pages/invite')) },
			{
				element: <RequireAuth />,
				children: [
					{ path: '/', lazy: page(() => import('@/pages/issues')) },
					{ path: '/issues/:id', lazy: page(() => import('@/pages/issue')) },
					{ path: '/inbox', lazy: page(() => import('@/pages/inbox')) },
					{ path: '/dashboard', lazy: page(() => import('@/pages/dashboard')) },
					{ path: '/done', lazy: page(() => import('@/pages/done')) },
					{
						path: '/milestones',
						lazy: page(() => import('@/pages/milestones'))
					},
					{
						path: '/milestones/:id',
						lazy: page(() => import('@/pages/milestone'))
					},
					{ path: '/capture', lazy: page(() => import('@/pages/capture')) },
					{ path: '/trash', lazy: page(() => import('@/pages/trash')) },
					{ path: '/guide', lazy: page(() => import('@/pages/guide')) },
					{ path: '/settings', lazy: page(() => import('@/pages/settings')) },
					{ path: '/share', lazy: page(() => import('@/pages/share')) },
					{ path: '*', element: <Navigate to="/" replace /> }
				]
			}
		]
	}
]);

export default function App() {
	return (
		<ThemeProvider attribute="class" defaultTheme="system" enableSystem disableTransitionOnChange>
			<QueryClientProvider client={queryClient}>
				<TooltipProvider>
					<RouterProvider router={router} />
					<Toaster richColors position="bottom-center" />
					<UnsavedDialog />
				</TooltipProvider>
			</QueryClientProvider>
		</ThemeProvider>
	);
}
