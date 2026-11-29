import { useState } from 'react';
import { useNavigate } from 'react-router';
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
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { AppSelect } from '@/components/app-select';
import { MilestoneNameInput } from '@/components/milestone/name-input';
import { UnknownApp } from '@/components/milestone/unknown-app';
import { DatePicker } from '@/components/date-picker';
import { useBootstrap } from '@/hooks/use-bootstrap';
import { useNewMilestone } from '@/hooks/use-new-milestone';
import { api } from '@/lib/api';

/** Palette "New milestone": app, name and optional due date, then opens the milestone. */
export function NewMilestoneDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>New milestone</DialogTitle>
					<DialogDescription>A module of one app, like “Auth” or “Payments v1”: small issues toward one finish line.</DialogDescription>
				</DialogHeader>
				{/* mounted only while open, so every opening starts empty */}
				{open && <MilestoneForm onDone={() => onOpenChange(false)} />}
			</DialogContent>
		</Dialog>
	);
}

function MilestoneForm({ onDone }: { onDone: () => void }) {
	const navigate = useNavigate();
	const { apps } = useBootstrap();
	const draft = useNewMilestone(apps);
const [dueDate, setDueDate] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	async function submit(e: React.FormEvent) {
		e.preventDefault();
		const trimmed = draft.name;
		if (!draft.valid || busy) return;
		setBusy(true);
		try {
			const { id } = await api<{ id: number }>(
				'POST',
				'/api/milestones',
				{
					appId: draft.appId,
					name: trimmed,
					...(dueDate ? { dueDate } : {})
				},
				{ invalidate: [['bootstrap']] }
			);
			toast.success(`Created milestone “${trimmed}”`);
			onDone();
			void navigate(`/milestones/${id}`);
		} catch {
			// api() toasted the error
		} finally {
			setBusy(false);
		}
	}

	return (
		<form onSubmit={submit} className="grid gap-4">
			<FieldGroup>
				<Field>
					<FieldLabel htmlFor="new-milestone-name">Name</FieldLabel>
					<MilestoneNameInput
						id="new-milestone-name"
						apps={apps}
						value={draft.text}
						onChange={draft.setText}
						placeholder="e.g. Payments v1 @matchouse"
						aria-invalid={draft.unknownApp !== undefined || undefined}
						autoFocus
						required
					/>
					<UnknownApp name={draft.unknownApp} />
				</Field>
				<Field>
					<FieldLabel>App</FieldLabel>
					<AppSelect apps={apps} value={draft.appId} onChange={draft.pickApp} label="App" className="w-full" />
				</Field>
				<Field>
					<FieldLabel>Due date (optional)</FieldLabel>
					<DatePicker value={dueDate} onChange={setDueDate} label="Due date" placeholder="No due date" />
				</Field>
			</FieldGroup>
			<DialogFooter>
				<DialogClose render={<Button variant="outline" type="button" />}>Cancel</DialogClose>
				<Button type="submit" disabled={!draft.valid || busy}>
					Create milestone
				</Button>
			</DialogFooter>
		</form>
	);
}
