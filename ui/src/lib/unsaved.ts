import { useEffect, useSyncExternalStore } from 'react';
import { useBlocker } from 'react-router';

type Pending = { message: string; resolve: (leave: boolean) => void };
let pending: Pending | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

/** Shows the app's "unsaved changes" AlertDialog (rendered by <UnsavedDialog/>); resolves true to leave. */
export function confirmLeave(message: string): Promise<boolean> {
	pending?.resolve(false);
	return new Promise((resolve) => {
		pending = { message, resolve };
		emit();
	});
}

/** For <UnsavedDialog/>: the open request and a way to answer it. */
export function usePendingLeave() {
	const current = useSyncExternalStore(
		(l) => {
			listeners.add(l);
			return () => listeners.delete(l);
		},
		() => pending
	);
	const answer = (leave: boolean) => {
		current?.resolve(leave);
		pending = null;
		emit();
	};
	return { current, answer };
}

/**
 * Asks before leaving while `dirty` is true: the browser's own dialog on reload/close,
 * and an AlertDialog for in-app navigation to another path.
 */
export function useUnsavedGuard(dirty: boolean, message = 'You have unsaved changes. Leave anyway?') {
	useEffect(() => {
		if (!dirty) return;
		const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
		window.addEventListener('beforeunload', onBeforeUnload);
		return () => window.removeEventListener('beforeunload', onBeforeUnload);
	}, [dirty]);
	const blocker = useBlocker(
		({ currentLocation, nextLocation }) => dirty && currentLocation.pathname !== nextLocation.pathname
	);
	useEffect(() => {
		if (blocker.state !== 'blocked') return;
		let live = true;
		confirmLeave(message).then((leave) => {
			if (!live) return;
			if (leave) blocker.proceed();
			else blocker.reset();
		});
		return () => {
			live = false;
		};
	}, [blocker, message]);
}
