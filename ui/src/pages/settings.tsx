import { useEffect, type ReactNode } from 'react';
import { useLocation, useSearchParams } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { AppearanceSection } from '@/components/settings/appearance-section';
import { AccountSection, BackupsSection, TokensSection, UsersSection } from '@/components/settings/account-sections';
import { MilestonesTable } from '@/components/settings/milestones-section';
import { NotificationSettings } from '@/components/settings/notification-settings';
import { AppsTable, StatusesTable } from '@/components/settings/workspace-sections';
import { useBootstrap } from '@/hooks/use-bootstrap';
import { getJSON } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { SettingsData } from '@/lib/types';

function Section({
	id,
	title,
	description,
	className,
	children
}: {
	id?: string;
	title: string;
	description?: ReactNode;
	className?: string;
	children: ReactNode;
}) {
	return (
		<Card id={id} className={cn('scroll-mt-4', className)}>
			<CardHeader>
				<CardTitle>{title}</CardTitle>
				{description && <CardDescription className="text-xs">{description}</CardDescription>}
			</CardHeader>
			<CardContent className="overflow-x-auto">{children}</CardContent>
		</Card>
	);
}

const TABS = [
	{ value: 'workspace', label: 'Workspace' },
	{ value: 'account', label: 'Account' },
	{ value: 'notifications', label: 'Notifications' },
	{ value: 'members', label: 'Members & invites', admin: true },
	{ value: 'backup', label: 'Backup', admin: true },
	{ value: 'appearance', label: 'Appearance' }
] as const;
type Tab = (typeof TABS)[number]['value'];

// old /settings#section links still land on the right tab
const TAB_OF_SECTION: Record<string, Tab> = {
	statuses: 'workspace',
	apps: 'workspace',
	milestones: 'workspace',
	account: 'account',
	tokens: 'account',
	notifications: 'notifications',
	users: 'members',
	backups: 'backup',
	appearance: 'appearance'
};

function Loading() {
	return (
		<div className="grid gap-6 lg:grid-cols-2">
			<Skeleton className="h-56 rounded-xl" />
			<Skeleton className="h-56 rounded-xl" />
		</div>
	);
}

export default function SettingsPage() {
	const { user, statuses, apps, milestones } = useBootstrap();
	const { data, error } = useQuery({ queryKey: ['settings'], queryFn: () => getJSON<SettingsData>('/api/settings') });
	const { hash } = useLocation();
	const [params, setParams] = useSearchParams();
	const loaded = !!data;
	const admin = user.role === 'admin';
	const tabs = TABS.filter((t) => !('admin' in t) || admin);
	const requested = params.get('tab') ?? TAB_OF_SECTION[hash.slice(1)];
	const tab: Tab = tabs.find((t) => t.value === requested)?.value ?? 'workspace';

	// /settings#milestones etc.: scroll once the sections exist
	useEffect(() => {
		if (hash && loaded) document.getElementById(hash.slice(1))?.scrollIntoView({ behavior: 'smooth' });
	}, [hash, loaded]);

	/** Tab content that needs /api/settings. */
	const withData = (render: (d: SettingsData) => ReactNode) =>
		error ? (
			<Alert variant="destructive">
				<AlertDescription>Couldn’t load settings: {error.message}</AlertDescription>
			</Alert>
		) : data ? (
			render(data)
		) : (
			<Loading />
		);

	return (
		<div>
			<title>Settings · Bugs</title>
			<h1 className="mb-3 text-xl font-semibold">Settings</h1>
			<Tabs
				value={tab}
				onValueChange={(v) => setParams(v === 'workspace' ? {} : { tab: String(v) }, { replace: true })}
				className="gap-4"
			>
				{/* scrolls sideways on narrow screens */}
				<div className="-mx-4 overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0">
					<TabsList>
						{tabs.map((t) => (
							<TabsTrigger key={t.value} value={t.value} className="px-2.5">
								{t.label}
							</TabsTrigger>
						))}
					</TabsList>
				</div>

				<TabsContent value="workspace" className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-2">
					<Section
						id="statuses"
						title="Statuses"
						description="“Closed” statuses are hidden from the default Open view. New issues get the default status. Deleting a status moves its issues to the default."
					>
						<StatusesTable statuses={statuses} />
					</Section>
					<Section
						id="apps"
						title="Apps"
						description={
							<>
								Apps are also created automatically from <code>@name</code> in quick add. Apps with issues can be
								archived (hidden from chips and quick add) but not deleted.
							</>
						}
					>
						<AppsTable apps={apps} />
					</Section>
					<Section
						id="milestones"
						title="Milestones"
						className="lg:col-span-2"
						description={
							<>
								Target releases. Also created from <code>^name</code> in quick add. Marking one done hides it from
								pickers; deleting one keeps its issues, just without a milestone.
							</>
						}
					>
						<MilestonesTable milestones={milestones} />
					</Section>
				</TabsContent>

				<TabsContent value="account">
					<div className="grid grid-cols-[minmax(0,1fr)] gap-6">
						<Section id="account" title="Account">
							<AccountSection user={user} />
						</Section>
						{withData((d) => (
							<Section
								id="tokens"
								title="API tokens & iPhone shortcut"
								description="A token lets scripts and the iOS Share sheet add issues as you. It is shown once; only a hash is stored. Revoke it any time."
							>
								<TokensSection tokens={d.tokens} captureUrl={d.captureUrl} mcpUrl={d.mcpUrl} />
							</Section>
						))}
					</div>
				</TabsContent>

				<TabsContent value="notifications">
					{withData((d) => (
						<Section
							id="notifications"
							title="Notifications"
							description="Reminders and alerts stay in the header’s notification inbox for 30 days. Enable push once per device to receive them outside the app too."
						>
							<NotificationSettings
								prefs={d.notify}
								devices={d.devices}
								pushKey={d.pushKey}
								multiUser={!admin || d.users.length > 1}
							/>
						</Section>
					))}
				</TabsContent>

				{admin && (
					<TabsContent value="members">
						{withData((d) => (
							<Section
								id="users"
								title="Members & invites"
								description="Invite people with a link (valid 7 days, single use). Admins can manage users; everyone can edit issues, statuses and apps."
							>
								<UsersSection me={user} users={d.users} invites={d.invites} />
							</Section>
						))}
					</TabsContent>
				)}

				{admin && (
					<TabsContent value="backup">
						{withData((d) => (
							<Section id="backups" title="Backups">
								{d.backup ? (
									<BackupsSection backup={d.backup} />
								) : (
									<p className="text-xs text-muted-foreground">Backups aren’t available on this server.</p>
								)}
							</Section>
						))}
					</TabsContent>
				)}

				<TabsContent value="appearance">
					<Section
						id="appearance"
						title="Appearance"
						description="Theme, accent color and corner radius for this browser."
					>
						<AppearanceSection />
					</Section>
				</TabsContent>
			</Tabs>
		</div>
	);
}
