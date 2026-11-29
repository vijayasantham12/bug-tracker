import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { optimisticIssuePatch } from '@/lib/optimistic';
import type { Issue } from '@/lib/types';
import { ConfirmAction } from './confirm-action';
import { useReportDirty, useServerDraft } from './hooks';

/** "Where I stopped" / "Next action": a note for picking the work back up. */
export function ResumeNote({
	issue,
	open,
	onOpenChange
}: {
	issue: Issue;
	open: boolean;
	onOpenChange: (open: boolean) => void;
}) {
	const [stopped, setStopped] = useServerDraft(issue.stopped);
	const [nextAction, setNextAction] = useServerDraft(issue.nextAction);
	const [saving, setSaving] = useState(false);
	const [confirmDiscard, setConfirmDiscard] = useState(false);
	const dirty = stopped !== issue.stopped || nextAction !== issue.nextAction;
	const hasNote = !!(issue.stopped.trim() || issue.nextAction.trim());
	useReportDirty('resume', dirty || saving);

	const first = useRef<HTMLTextAreaElement>(null);
	useEffect(() => {
		const node = first.current;
		if (!open || !node) return;
		node.focus();
		node.setSelectionRange(node.value.length, node.value.length);
	}, [open]);

	function cancel() {
		setStopped(issue.stopped);
		setNextAction(issue.nextAction);
		onOpenChange(false);
	}
	async function save() {
		if (saving || !dirty) return;
		setSaving(true);
		try {
			await optimisticIssuePatch([issue.id], { stopped, nextAction });
			toast.success('Resume note saved');
			onOpenChange(false);
		} catch {
			// keep the draft; api() shows the failure
		} finally {
			setSaving(false);
		}
	}
	function onKey(e: React.KeyboardEvent) {
		if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
			e.preventDefault();
			void save();
		} else if (e.key === 'Escape') {
			e.preventDefault();
			if (dirty) setConfirmDiscard(true);
			else cancel();
		}
	}

	if (open)
		return (
			<form
				className="mt-3 rounded-lg border border-amber-200 bg-amber-50/30 p-3 dark:border-amber-900/60 dark:bg-amber-950/10"
				aria-label="Resume work"
				onSubmit={(e) => {
					e.preventDefault();
					void save();
				}}
			>
				<h2 className="mb-2 text-xs font-medium tracking-wide text-amber-700 uppercase dark:text-amber-400">
					Resume note
				</h2>
				<Label htmlFor="resume-stopped" className="text-xs text-muted-foreground">
					Where I stopped
				</Label>
				<Textarea
					id="resume-stopped"
					ref={first}
					className="mt-1 max-h-72 min-h-16 resize-none leading-relaxed"
					rows={3}
					maxLength={20000}
					disabled={saving}
					onKeyDown={onKey}
					value={stopped}
					onChange={(e) => setStopped(e.currentTarget.value)}
					placeholder="What did you find? Where did you leave off?"
				/>
				<Label htmlFor="resume-next" className="mt-3 text-xs text-muted-foreground">
					Next action
				</Label>
				<Textarea
					id="resume-next"
					className="mt-1 max-h-72 min-h-10 resize-none leading-relaxed"
					rows={2}
					maxLength={20000}
					disabled={saving}
					onKeyDown={onKey}
					value={nextAction}
					onChange={(e) => setNextAction(e.currentTarget.value)}
					placeholder="The first concrete step when you return…"
				/>
				<div className="mt-2 flex items-center gap-2">
					<p className="mr-auto text-xs text-muted-foreground" role="status">
						{saving ? 'Saving…' : dirty ? 'Unsaved · Ctrl+Enter to save · Esc cancels' : 'Esc to close'}
					</p>
					<Button type="button" variant="ghost" size="sm" disabled={saving} onClick={cancel}>
						Cancel
					</Button>
					<Button type="submit" size="sm" disabled={saving || !dirty}>
						Save note
					</Button>
				</div>
				<ConfirmAction
					open={confirmDiscard}
					onOpenChange={setConfirmDiscard}
					title="Discard changes to the resume note?"
					action="Discard"
					onConfirm={cancel}
				/>
			</form>
		);

	if (!hasNote) return null;
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						variant="ghost"
						className="mt-3 h-auto w-full flex-col items-stretch gap-0 rounded-md border-l-2 border-amber-400 bg-amber-50/40 px-2.5 py-1.5 text-left text-xs font-normal whitespace-normal hover:bg-amber-50 dark:border-amber-700 dark:bg-amber-950/10 dark:hover:bg-amber-950/30"
						aria-keyshortcuts="r"
						onClick={() => onOpenChange(true)}
					/>
				}
			>
				{issue.stopped.trim() && (
					<>
						<span className="font-medium text-amber-700 dark:text-amber-400">Where I stopped</span>
						<span className="line-clamp-3 break-words whitespace-pre-line text-muted-foreground">
							{issue.stopped.trim()}
						</span>
					</>
				)}
				{issue.nextAction.trim() && (
					<>
						<span className="mt-1.5 font-medium text-amber-700 dark:text-amber-400">Next action</span>
						<span className="line-clamp-3 break-words whitespace-pre-line text-muted-foreground">
							{issue.nextAction.trim()}
						</span>
					</>
				)}
			</TooltipTrigger>
			<TooltipContent>
				Edit resume note <Kbd>r</Kbd>
			</TooltipContent>
		</Tooltip>
	);
}
