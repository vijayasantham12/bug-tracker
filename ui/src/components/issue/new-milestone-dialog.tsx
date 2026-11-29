import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { api } from '@/lib/api';
import type { IssuePatch } from '@/lib/types';

/** "+ New milestone…" from the milestone dropdown: creates it in the issue's app and puts the issue in it. */
export function NewMilestoneDialog({
	open,
	onOpenChange,
	appId,
	appName,
	save
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	appId: number | null;
	appName: string;
	save: (patch: IssuePatch) => Promise<unknown>;
}) {
	const [name, setName] = useState('');
	const [busy, setBusy] = useState(false);

	async function create() {
		const trimmed = name.trim();
		if (!trimmed || busy || appId === null) return;
		setBusy(true);
		try {
			const { id } = await api<{ id: number }>('POST', '/api/milestones', { appId, name: trimmed }, { invalidate: [['bootstrap']] });
			await save({ milestoneId: id });
			setName('');
			onOpenChange(false);
		} catch {
			// api() toasted
		} finally {
			setBusy(false);
		}
	}

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent>
				<form
					className="grid gap-4"
					onSubmit={(e) => {
						e.preventDefault();
						void create();
					}}
				>
					<DialogHeader>
						<DialogTitle>New milestone</DialogTitle>
						<DialogDescription>A module of {appName}, like “Auth” or “Payments v1”.</DialogDescription>
					</DialogHeader>
					<Input autoFocus value={name} onChange={(e) => setName(e.currentTarget.value)} placeholder="Name, e.g. Payments v1" maxLength={40} aria-label="Milestone name" />
					<DialogFooter>
						<Button type="submit" disabled={!name.trim() || busy}>
							Create
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
