import { useState } from 'react';
import { toast } from 'sonner';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { DatePanel } from '@/components/date-picker';
import type { Bootstrap, Issue } from '@/lib/types';
import { OptionCommand } from './option-command';
import {
	appOptions,
	milestoneOptions,
	priorityOptions,
	sizeOptions,
	statusOptions,
	toPatch,
	typeOptions,
	FIELD_LABEL,
	type Option,
	type PatchField,
	type PickerRequest
} from './options';
import { patchIssues, toggleLabel } from './row-actions';

/** The single value the issues share for `field`, as an option key. */
function currentKey(field: PatchField, issues: Issue[]): string[] {
	const keys = new Set(
		issues.map((i) => {
			switch (field) {
				case 'status':
					return String(i.statusId);
				case 'priority':
					return String(i.priority);
				case 'type':
					return i.type;
				case 'app':
					return i.appId === null ? 'inbox' : String(i.appId);
				case 'milestone':
					return i.milestoneId === null ? 'none' : String(i.milestoneId);
				case 'size':
					return i.size ?? 'none';
			}
		})
	);
	return keys.size === 1 ? [...keys] : [];
}

const who = (ids: number[]) => (ids.length === 1 ? `#${ids[0]}` : `${ids.length} issues`);

/**
 * One small searchable picker for the whole list: opened by s/p/t/a/m/l/d, by clicking a row's
 * status/priority/… and by the selection bar. Anchored at the row (or centered).
 */
export function FieldPicker({
	request,
	onClose,
	issues,
	boot,
	labels
}: {
	request: PickerRequest | null;
	onClose: () => void;
	/** the visible issues; the request's ids are looked up here so labels stay current */
	issues: Issue[];
	boot: Pick<Bootstrap, 'statuses' | 'apps' | 'milestones'>;
	labels: string[];
}) {
	// keep the content while the popover animates out
	const [shown, setShown] = useState(request);
	if (request && request !== shown) setShown(request);
	const req = request ?? shown;
	const targets = req ? issues.filter((i) => req.ids.includes(i.id)) : [];
	const anchor = req?.anchor;
	const style: React.CSSProperties = anchor
		? { top: anchor.top, left: anchor.left, width: anchor.width, height: anchor.height }
		: { top: '22vh', left: '50%', width: 0, height: 0 };

	function pick(field: PatchField, key: string, options: Option[]) {
		const ids = req?.ids ?? [];
		onClose();
		void patchIssues(ids, toPatch(field, key)).then((ok) => {
			if (ok) toast(`${who(ids)} → ${options.find((o) => o.key === key)?.text ?? key}`);
		});
	}

	function setDue(day: string | null) {
		const ids = req?.ids ?? [];
		onClose();
		void patchIssues(ids, { dueDate: day }).then((ok) => {
			if (ok) toast(day ? `${who(ids)} due ${day}` : `Cleared due date of ${who(ids)}`);
		});
	}

	let body: React.ReactNode = null;
	if (req) {
		const f = req.field;
		const header = (
			<div className="px-2.5 pt-2 pb-1 text-xs text-muted-foreground">
				{FIELD_LABEL[f]}
				{req.ids.length > 1 && ` · ${req.ids.length} issues`}
			</div>
		);
		if (f === 'labels') {
			const all = [...new Set([...labels, ...targets.flatMap((i) => i.labels)])].sort();
			body = (
				<OptionCommand
					header={header}
					placeholder="Add or remove labels…"
					options={all.map((l) => ({ key: l, text: l }))}
					selected={all.filter((l) => targets.length > 0 && targets.every((i) => i.labels.includes(l)))}
					onSelect={(l) => void toggleLabel(targets, l)}
					onCreate={(l) => void toggleLabel(targets, l.toLowerCase().replace(/\s+/g, '-'))}
					createLabel="New label"
				/>
			);
		} else if (f === 'due') {
			const value = targets.length === 1 ? targets[0].dueDate : null;
			body = (
				<DatePanel
					header={header}
					value={value}
					onPick={setDue}
					clearText="Clear due date"
					canClear={targets.some((i) => i.dueDate)}
				/>
			);
		} else {
			const options =
				f === 'status'
					? statusOptions(boot.statuses)
					: f === 'priority'
						? priorityOptions()
						: f === 'type'
							? typeOptions()
							: f === 'app'
								? appOptions(boot.apps.filter((a) => !a.archived))
								: f === 'milestone'
									? milestoneOptions(boot.milestones.filter((m) => !m.done), boot.apps)
									: sizeOptions();
			body = (
				<OptionCommand
					header={header}
					placeholder={`Set ${FIELD_LABEL[f].toLowerCase()}…`}
					options={options}
					selected={currentKey(f, targets)}
					onSelect={(key) => pick(f, key, options)}
				/>
			);
		}
	}

	return (
		<Popover open={!!request} onOpenChange={(o) => !o && onClose()}>
			<PopoverTrigger
				nativeButton={false}
				tabIndex={-1}
				aria-hidden="true"
				render={<span className="pointer-events-none fixed" style={style} />}
			/>
			<PopoverContent
				align={anchor ? 'start' : 'center'}
				className={req?.field === 'due' ? 'w-auto gap-0 p-0' : 'w-60 gap-0 p-0'}
				finalFocus={false}
			>
				{body}
			</PopoverContent>
		</Popover>
	);
}
