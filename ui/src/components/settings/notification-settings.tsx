import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
	ArrowSwitchIcon,
	BellIcon,
	CheckCircleIcon,
	CommentIcon,
	FlameIcon,
	SunIcon,
	TrashIcon,
	type Icon
} from '@primer/octicons-react';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableRow } from '@/components/ui/table';
import { IconTip } from '@/components/settings/fields';
import { api } from '@/lib/api';

const SETTINGS = [['settings']];
import { ago } from '@/lib/format';
import type { NotifyPrefs, PushDevice } from '@/lib/types';

type PushState = 'checking' | 'unsupported' | 'ios-install' | 'insecure' | 'denied' | 'off' | 'on';
type BoolPref = Exclude<keyof NotifyPrefs, 'digestTime'>;

const SWITCHES: { key: BoolPref; label: string; icon: Icon; team?: boolean }[] = [
	{ key: 'reminders', label: 'Reminders you set on issues', icon: BellIcon },
	{ key: 'digest', label: 'Daily summary: due today, overdue, milestones due', icon: SunIcon },
	{ key: 'unblocked', label: 'An issue becomes unblocked', icon: CheckCircleIcon },
	{ key: 'comments', label: 'Comments on issues you created or commented on', icon: CommentIcon, team: true },
	{ key: 'status', label: 'Status changes on issues you created', icon: ArrowSwitchIcon, team: true },
	{ key: 'prodBugs', label: 'New critical / major production bugs', icon: FlameIcon, team: true }
];

const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;

/** The worker is registered in main.tsx; give it a moment on first load. */
function registration() {
	return Promise.race([
		navigator.serviceWorker.ready,
		new Promise<never>((_, reject) =>
			setTimeout(() => reject(new Error('Service worker not ready — reload and retry')), 10_000)
		)
	]);
}

/** VAPID public key (base64url) → bytes for pushManager.subscribe */
function urlBase64ToUint8Array(base64url: string) {
	const b64 = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
	return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
}

function deviceName() {
	const ua = navigator.userAgent;
	const browser = /Edg\//.test(ua)
		? 'Edge'
		: /Firefox\//.test(ua)
			? 'Firefox'
			: /Chrome\//.test(ua)
				? 'Chrome'
				: /Safari\//.test(ua)
					? 'Safari'
					: 'Browser';
	const os = /iPhone|iPad/.test(ua)
		? 'iOS'
		: /Android/.test(ua)
			? 'Android'
			: /Mac OS X/.test(ua)
				? 'macOS'
				: /Windows/.test(ua)
					? 'Windows'
					: /Linux/.test(ua)
						? 'Linux'
						: '';
	const app = matchMedia('(display-mode: standalone)').matches ? ' (app)' : '';
	return `${browser}${os ? ` on ${os}` : ''}${app}`;
}

export function NotificationSettings({
	prefs,
	devices,
	pushKey,
	multiUser
}: {
	prefs: NotifyPrefs & { timezone: string | null };
	devices: PushDevice[];
	pushKey: string;
	/** team-only switches are hidden while you're the only user */
	multiUser: boolean;
}) {
	const [status, setStatus] = useState<PushState>('checking');
	const [busy, setBusy] = useState(false);
	const serverTimezone = useRef(prefs.timezone);

	useEffect(() => {
		let cancelled = false;
		(async () => {
			const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
			const standalone = matchMedia('(display-mode: standalone)').matches;
			let next: PushState;
			if (!isSecureContext) next = 'insecure';
			else if (!('serviceWorker' in navigator) || !('PushManager' in window))
				next = ios && !standalone ? 'ios-install' : 'unsupported';
			else if (Notification.permission === 'denied') next = 'denied';
			else {
				const sub = await (await registration().catch(() => null))?.pushManager.getSubscription();
				next = sub ? 'on' : 'off';
				// keep the server's timezone current (travel, DST zone changes)
				if (serverTimezone.current !== timezone) api('PATCH', '/api/push/prefs', { timezone }, { invalidate: SETTINGS }).catch(() => {});
			}
			if (!cancelled) setStatus(next);
		})();
		return () => {
			cancelled = true;
		};
	}, []);

	async function enable() {
		setBusy(true);
		try {
			const permission = await Notification.requestPermission();
			if (permission !== 'granted') {
				setStatus(permission === 'denied' ? 'denied' : 'off');
				return;
			}
			const reg = await registration();
			const sub =
				(await reg.pushManager.getSubscription()) ??
				(await reg.pushManager.subscribe({
					userVisibleOnly: true,
					applicationServerKey: urlBase64ToUint8Array(pushKey)
				}));
			await api('POST', '/api/push/subscription', { subscription: sub.toJSON(), device: deviceName(), timezone }, { invalidate: SETTINGS });
			setStatus('on');
			toast.success('Notifications on for this device');
		} catch (e) {
			// usually the browser's push service: Brave and some privacy setups turn it off
			toast.error(
				`Couldn’t register with this browser’s push service (${(e as Error).message}). In Brave, enable “Use Google services for push messaging” in settings.`
			);
		} finally {
			setBusy(false);
		}
	}

	async function disable() {
		setBusy(true);
		try {
			const sub = await (await registration()).pushManager.getSubscription();
			if (sub) {
				await api('DELETE', '/api/push/subscription', { endpoint: sub.endpoint }, { invalidate: SETTINGS });
				await sub.unsubscribe();
			}
			setStatus('off');
		} catch {
			// api() already toasted the error
		} finally {
			setBusy(false);
		}
	}

	const setPref = (patch: Partial<NotifyPrefs>) =>
		api('PATCH', '/api/push/prefs', { prefs: patch, timezone }, { invalidate: SETTINGS }).catch(() => {});
	const test = (kind: 'test' | 'digest') =>
		api('POST', '/api/push/test', { kind })
			.then(() => toast.success('Sent — it can take a few seconds'))
			.catch(() => {});

	return (
		<>
			<div className="mb-4 flex flex-wrap items-center gap-2 text-sm">
				{status === 'checking' && <span className="text-muted-foreground">Checking this device…</span>}
				{status === 'on' && (
					<>
						<Badge variant="outline" className="text-green-600 dark:text-green-400">
							<span className="size-1.5 rounded-full bg-current" /> On for this device
						</Badge>
						<Button variant="outline" size="xs" onClick={() => test('test')}>
							Send test
						</Button>
						<Button variant="outline" size="xs" onClick={() => test('digest')}>
							Send today’s summary
						</Button>
						<Button
							variant="ghost"
							size="xs"
							className="ml-auto text-muted-foreground hover:text-destructive"
							disabled={busy}
							onClick={disable}
						>
							Turn off here
						</Button>
					</>
				)}
				{status === 'off' && (
					<Button disabled={busy} onClick={enable}>
						Turn on for this device
					</Button>
				)}
				{status === 'denied' && (
					<Alert>
						<AlertDescription className="text-amber-700 dark:text-amber-400">
							Blocked in this browser. Allow notifications for this site in the browser’s site settings, then reload.
						</AlertDescription>
					</Alert>
				)}
				{status === 'ios-install' && (
					<Alert>
						<AlertDescription>
							On iPhone/iPad: tap <b>Share → Add to Home Screen</b>, open the app from the home screen, and turn
							notifications on there (iOS 16.4+).
						</AlertDescription>
					</Alert>
				)}
				{status === 'insecure' && (
					<Alert>
						<AlertDescription className="text-amber-700 dark:text-amber-400">
							Needs HTTPS (or localhost). Open the app over https:// to turn notifications on.
						</AlertDescription>
					</Alert>
				)}
				{status === 'unsupported' && (
					<span className="text-muted-foreground">This browser doesn’t support push notifications.</span>
				)}
			</div>

			<p className="mb-2 text-xs text-muted-foreground">Choose what appears in your inbox and push notifications.</p>
			<ul className="space-y-2.5 text-sm">
				{SWITCHES.filter((s) => multiUser || !s.team).map((s) => (
					<li key={s.key} className="flex flex-wrap items-center gap-2">
						<Label className="cursor-pointer font-normal">
							<Switch size="sm" checked={prefs[s.key]} onCheckedChange={(v) => setPref({ [s.key]: v })} />
							<s.icon className="size-4 text-muted-foreground" />
							{s.label}
						</Label>
						{s.key === 'digest' && prefs.digest && (
							<span className="flex items-center gap-2">
								<span className="text-xs text-muted-foreground">at</span>
								<Input
									type="time"
									key={prefs.digestTime}
									defaultValue={prefs.digestTime}
									aria-label="Daily summary time"
									className="h-7 w-28 text-xs"
									onBlur={(e) =>
										e.currentTarget.value &&
										e.currentTarget.value !== prefs.digestTime &&
										setPref({ digestTime: e.currentTarget.value })
									}
								/>
								<span className="text-xs text-muted-foreground">{prefs.timezone ?? timezone}</span>
							</span>
						)}
					</li>
				))}
			</ul>
			{!multiUser && (
				<p className="mt-2 text-xs text-muted-foreground">
					Comment, status and production-bug alerts appear once you invite someone — you’re never notified about your
					own changes.
				</p>
			)}

			{devices.length > 0 && (
				<>
					<h3 className="mt-5 mb-1 text-xs font-medium text-muted-foreground">Your devices</h3>
					<Table>
						<TableBody>
							{devices.map((d) => (
								<TableRow key={d.id}>
									<TableCell>{d.device ?? 'Unknown device'}</TableCell>
									<TableCell className="text-xs text-muted-foreground">added {ago(d.createdAt)}</TableCell>
									<TableCell className="text-right">
										<IconTip tip="Remove device">
											<Button
												variant="ghost"
												size="icon-xs"
												className="text-muted-foreground hover:text-destructive"
												aria-label={`Remove ${d.device ?? 'device'}`}
												onClick={() => api('DELETE', '/api/push/subscription', { id: d.id }, { invalidate: SETTINGS }).catch(() => {})}
											>
												<TrashIcon />
											</Button>
										</IconTip>
									</TableCell>
								</TableRow>
							))}
						</TableBody>
					</Table>
				</>
			)}
		</>
	);
}
