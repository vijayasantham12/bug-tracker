import {
	Sidebar,
	SidebarContent,
	SidebarGroup,
	SidebarHeader,
	SidebarInset,
	SidebarMenu,
	SidebarMenuItem,
	SidebarMenuSkeleton,
	SidebarProvider
} from '@/components/ui/sidebar';
import { Skeleton } from '@/components/ui/skeleton';

/** Placeholder of the signed-in layout while /api/bootstrap loads. */
export function ShellSkeleton() {
	return (
		<SidebarProvider style={{ '--sidebar-width': '15rem' } as React.CSSProperties}>
			<Sidebar collapsible="icon">
				<SidebarHeader>
					<SidebarMenu>
						<SidebarMenuItem>
							<SidebarMenuSkeleton showIcon className="h-12" />
						</SidebarMenuItem>
						<SidebarMenuItem>
							<SidebarMenuSkeleton showIcon />
						</SidebarMenuItem>
					</SidebarMenu>
				</SidebarHeader>
				<SidebarContent>
					<SidebarGroup>
						<SidebarMenu>
							{Array.from({ length: 8 }, (_, i) => (
								<SidebarMenuItem key={i}>
									<SidebarMenuSkeleton showIcon />
								</SidebarMenuItem>
							))}
						</SidebarMenu>
					</SidebarGroup>
				</SidebarContent>
			</Sidebar>
			<SidebarInset aria-busy="true" aria-label="Loading">
				<header className="sticky top-0 z-40 flex h-11 shrink-0 items-center gap-2 border-b px-3">
					<Skeleton className="size-7" />
					<Skeleton className="mx-1 h-4 w-px" />
					<Skeleton className="h-4 w-32" />
					<div className="flex-1" />
										<Skeleton className="size-8 rounded-full" />
					<Skeleton className="size-8" />
					<Skeleton className="size-8 rounded-full" />
				</header>
				<div className="mx-auto w-full max-w-7xl flex-1 space-y-4 px-4 py-4 md:px-6 md:py-5">
					<Skeleton className="h-10 w-full" />
					<div className="flex gap-2">
						<Skeleton className="h-7 w-24" />
						<Skeleton className="h-7 w-20" />
						<Skeleton className="h-7 w-28" />
					</div>
					<div className="space-y-2">
						{Array.from({ length: 10 }, (_, i) => (
							<Skeleton key={i} className="h-9 w-full" />
						))}
					</div>
				</div>
			</SidebarInset>
		</SidebarProvider>
	);
}
