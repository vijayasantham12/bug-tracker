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
import { Input } from '@/components/ui/input';
import { DatePicker } from '@/components/date-picker';
import { api } from '@/lib/api';

/** Palette "New milestone": name + optional due date, then opens the milestone. */
export function NewMilestoneDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent>
				<DialogHeader>
					<DialogTitle>New milestone</DialogTitle>
					<DialogDescription>Group issues toward a goal, with an optional due date.</DialogDescription>
				</DialogHeader>
				{/* mounted only while open, so every opening starts empty */}
				{open && <MilestoneForm onDone={() => onOpenChange(false)} />}
			</DialogContent>
		</Dialog>
	);
}

function MilestoneForm({ onDone }: { onDone: () => void }) {
	const navigate = useNavigate();
	const [name, setName] = useState('');
	const [dueDate, setDueDate] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);

	async function submit(e: React.FormEvent) {
		e.preventDefault();
		const trimmed = name.trim();
		if (!trimmed || busy) return;
		setBusy(true);
		try {
			const { id } = await api<{ id: number }>(
				'POST',
				'/api/milestones',
				{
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
					<Input
						id="new-milestone-name"
						value={name}
						onChange={(e) => setName(e.target.value)}
						placeholder="e.g. v2.0 launch"
						maxLength={200}
						autoFocus
						required
					/>
				</Field>
				<Field>
					<FieldLabel>Due date (optional)</FieldLabel>
					<DatePicker value={dueDate} onChange={setDueDate} label="Due date" placeholder="No due date" />
				</Field>
			</FieldGroup>
			<DialogFooter>
				<DialogClose render={<Button variant="outline" type="button" />}>Cancel</DialogClose>
				<Button type="submit" disabled={!name.trim() || busy}>
					Create milestone
				</Button>
			</DialogFooter>
		</form>
	);
}
