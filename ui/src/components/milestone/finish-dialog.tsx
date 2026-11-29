import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
	Dialog,
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle
} from '@/components/ui/dialog';
import { Field, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { api } from '@/lib/api';
import { nextMilestoneName } from '@/lib/milestones';
import type { Milestone } from '@/lib/types';

/**
 * Marks a milestone done. Open issues can't hide in a finished milestone: they move to the next
 * milestone of the same app (created if new, "Auth v1" → "Auth v2") or leave the milestone.
 */
export function FinishMilestoneDialog({
	milestone,
	open,
	onOpenChange
}: {
	milestone: Pick<Milestone, 'id' | 'name' | 'openCount'>;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent>
				{/* mounted only while open, so every opening starts from the suggestion */}
				{open && <FinishForm milestone={milestone} onDone={() => onOpenChange(false)} />}
			</DialogContent>
		</Dialog>
	);
}

function FinishForm({
	milestone,
	onDone
}: {
	milestone: Pick<Milestone, 'id' | 'name' | 'openCount'>;
	onDone: () => void;
}) {
	const open = milestone.openCount;
	const [mode, setMode] = useState<'move' | 'detach'>('move');
	const [target, setTarget] = useState(() => nextMilestoneName(milestone.name));
	const [busy, setBusy] = useState(false);
	const moveTo = open > 0 && mode === 'move' ? target.trim() : '';
	const invalid = open > 0 && mode === 'move' && (!moveTo || moveTo.toLowerCase() === milestone.name.toLowerCase());

	async function finish(e: React.FormEvent) {
		e.preventDefault();
		if (busy || invalid) return;
		setBusy(true);
		try {
			const { moved } = await api<{ moved: number }>(
				'POST',
				`/api/milestones/${milestone.id}/finish`,
				{ moveTo },
				{ invalidate: 'all' }
			);
			toast.success(
				moved
					? `Finished “${milestone.name}”. ${moved} open issue${moved === 1 ? '' : 's'} ${moveTo ? `moved to “${moveTo}”` : 'left the milestone'}.`
					: `Finished “${milestone.name}” 🎉`
			);
			onDone();
		} catch {
			// api() toasted the error
		} finally {
			setBusy(false);
		}
	}

	return (
		<form onSubmit={finish} className="grid gap-4">
			<DialogHeader>
				<DialogTitle>Finish “{milestone.name}”?</DialogTitle>
				<DialogDescription>
					{open
						? `${open} issue${open === 1 ? ' is' : 's are'} still open. A finished milestone shouldn’t hide open work, so choose where ${open === 1 ? 'it goes' : 'they go'}.`
						: 'Every issue is closed. Nice work.'}
				</DialogDescription>
			</DialogHeader>
			{open > 0 && (
				<RadioGroup value={mode} onValueChange={(v) => setMode(v as 'move' | 'detach')} aria-label="Open issues">
					<Field orientation="horizontal">
						<RadioGroupItem value="move" id="finish-move" />
						<FieldLabel htmlFor="finish-move" className="font-normal">
							Move to the next milestone
						</FieldLabel>
					</Field>
					{mode === 'move' && (
						<Input
							className="ml-6 w-auto"
							value={target}
							onChange={(e) => setTarget(e.target.value)}
							maxLength={40}
							aria-label="Next milestone name"
							aria-invalid={invalid || undefined}
							placeholder="e.g. Auth v2"
							autoFocus
						/>
					)}
					<p className="ml-6 text-xs text-muted-foreground">Created in the same app if it doesn’t exist yet.</p>
					<Field orientation="horizontal">
						<RadioGroupItem value="detach" id="finish-detach" />
						<FieldLabel htmlFor="finish-detach" className="font-normal">
							Remove them from the milestone
						</FieldLabel>
					</Field>
				</RadioGroup>
			)}
			<DialogFooter>
				<DialogClose render={<Button variant="outline" type="button" />}>Cancel</DialogClose>
				<Button type="submit" disabled={busy || invalid}>
					{busy ? 'Finishing…' : 'Finish milestone'}
				</Button>
			</DialogFooter>
		</form>
	);
}
