import { useState } from 'react';
import { parseMilestoneInput } from '@/lib/milestones';
import type { App } from '@/lib/types';

/**
 * State for a "new milestone" form: the typed text (which may carry "@app") and the picked app.
 * A typed @app wins over the picker; picking an app drops the typed token.
 */
export function useNewMilestone(apps: App[]) {
	const [text, setText] = useState('');
	const [picked, setPicked] = useState<number | null>(() => apps.find((a) => !a.archived)?.id ?? null);
	const parsed = parseMilestoneInput(text, apps);
	const appId = parsed.app?.id ?? picked;
	return {
		text,
		setText,
		/** the milestone name without the @app token */
		name: parsed.name,
		appId,
		pickApp(id: number) {
			setPicked(id);
			if (parsed.app || parsed.unknownApp !== undefined) setText(parsed.name);
		},
		/** "@foo" that matches no app (or more than one) */
		unknownApp: parsed.unknownApp,
		valid: !!parsed.name && appId !== null && parsed.unknownApp === undefined,
		reset: () => setText('')
	};
}
