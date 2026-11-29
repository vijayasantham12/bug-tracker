import { useState, type RefObject } from 'react';
import { toast } from 'sonner';
import {
	IssueRelatesToIcon,
	LinkIcon,
	NoteIcon,
	PaperclipIcon,
	TasklistIcon,
	type Icon
} from '@primer/octicons-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { addLink as postLink, addRelation as postRelation } from '@/lib/optimistic';
import { RELATION_KINDS, type Issue, type RelationKind } from '@/lib/types';
import { issueNumber, useReportDirty } from './hooks';

export type Adding = 'subtask' | 'link' | 'relation' | null;

function AddButton({
	label,
	icon: Glyph,
	active = false,
	disabled = false,
	shortcut,
	hint,
	onClick
}: {
	label: string;
	icon: Icon;
	active?: boolean;
	disabled?: boolean;
	shortcut: string;
	hint?: string;
	onClick: () => void;
}) {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						variant={active ? 'secondary' : 'ghost'}
						size="xs"
						className="text-muted-foreground"
						aria-keyshortcuts={shortcut}
						aria-pressed={active}
						disabled={disabled}
						onClick={onClick}
					/>
				}
			>
				<Glyph className="opacity-70" />
				{label}
			</TooltipTrigger>
			<TooltipContent>
				{hint ?? label} <Kbd>{shortcut}</Kbd>
			</TooltipContent>
		</Tooltip>
	);
}

/** Esc inside an inline form closes it (and must not go back to the list). */
function closeOnEscape(close: () => void) {
	return (e: React.KeyboardEvent) => {
		if (e.key === 'Escape') {
			e.stopPropagation();
			close();
		}
	};
}

/**
 * The quiet "+ Sub-issue · Link · Related · Resume note · Attach" bar under the description. Sub-issue
 * opens the inline input in the Sub-issues section; link and related open their forms here.
 */
export function AddBar({
	issue,
	adding,
	setAdding,
	resumeOpen,
	setResumeOpen,
	attachmentsEnabled,
	uploading,
	pickerRef,
	onFiles
}: {
	issue: Issue;
	adding: Adding;
	setAdding: (a: Adding) => void;
	resumeOpen: boolean;
	setResumeOpen: (open: boolean) => void;
	attachmentsEnabled: boolean;
	uploading: number;
	pickerRef: RefObject<HTMLInputElement | null>;
	onFiles: (files: File[]) => void;
}) {
	const toggle = (what: Adding) => setAdding(adding === what ? null : what);
	const close = () => setAdding(null);

	const [newLink, setNewLink] = useState({ url: '', title: '' });
	const [relKind, setRelKind] = useState<RelationKind>('relates');
	const [relTarget, setRelTarget] = useState('');
	useReportDirty('link', !!newLink.url.trim());

	async function addLink() {
		const link = newLink;
		if (!link.url.trim()) return;
		setNewLink({ url: '', title: '' });
		close();
		await postLink(issue.id, link.url.trim(), link.title.trim() || undefined).catch(() => {
			setNewLink((cur) => (cur.url.trim() ? cur : link));
			setAdding('link');
		});
	}

	async function addRelation() {
		const otherId = issueNumber(relTarget);
		if (!otherId) {
			toast.error('Enter an issue number, e.g. #12');
			return;
		}
		const target = relTarget;
		setRelTarget('');
		close();
		await postRelation(issue.id, relKind, otherId).catch(() => {
			setRelTarget((cur) => (cur.trim() ? cur : target));
			setAdding('relation');
		});
	}

	const hasNote = !!(issue.stopped.trim() || issue.nextAction.trim());

	return (
		<>
			<div className="-ml-2 flex flex-wrap items-center gap-0.5 text-xs text-muted-foreground">
				{!issue.parentId && (
					<AddButton
						label="Sub-issue"
						icon={TasklistIcon}
						active={adding === 'subtask'}
						shortcut="Shift+S"
						onClick={() => toggle('subtask')}
					/>
				)}
				<AddButton label="Link" icon={LinkIcon} active={adding === 'link'} shortcut="Shift+L" onClick={() => toggle('link')} />
				<AddButton
					label="Related"
					icon={IssueRelatesToIcon}
					active={adding === 'relation'}
					shortcut="Shift+R"
					onClick={() => toggle('relation')}
				/>
				{!hasNote && (
					<AddButton
						label="Resume note"
						icon={NoteIcon}
						active={resumeOpen}
						shortcut="r"
						onClick={() => setResumeOpen(!resumeOpen)}
					/>
				)}
				{attachmentsEnabled && (
					<>
						<AddButton
							label={uploading ? `Uploading ${uploading}…` : 'Attach'}
							icon={PaperclipIcon}
							disabled={uploading > 0}
							shortcut="a"
							hint="Attach files — or paste / drop them anywhere"
							onClick={() => pickerRef.current?.click()}
						/>
						<Input
							ref={pickerRef}
							type="file"
							multiple
							hidden
							onChange={(e) => {
								onFiles([...(e.currentTarget.files ?? [])]);
								e.currentTarget.value = '';
							}}
						/>
					</>
				)}
			</div>

			{adding === 'link' && (
				<form
					className="mt-1.5 flex gap-2"
					onSubmit={(e) => {
						e.preventDefault();
						void addLink();
					}}
				>
					<Input
						autoFocus
						type="url"
						onKeyDown={closeOnEscape(close)}
						value={newLink.url}
						onChange={(e) => setNewLink({ ...newLink, url: e.currentTarget.value })}
						placeholder="URL — PR, commit, Sentry, doc…"
						className="h-7 min-w-0 flex-[2]"
					/>
					<Input
						onKeyDown={closeOnEscape(close)}
						value={newLink.title}
						onChange={(e) => setNewLink({ ...newLink, title: e.currentTarget.value })}
						placeholder="Title (optional)"
						className="h-7 min-w-0 flex-1"
					/>
					<Button type="submit" size="sm" disabled={!newLink.url.trim()}>
						Add
					</Button>
				</form>
			)}
			{adding === 'relation' && (
				<form
					className="mt-1.5 flex items-center gap-2"
					onSubmit={(e) => {
						e.preventDefault();
						void addRelation();
					}}
				>
					<span className="text-sm text-muted-foreground">This issue</span>
					<Select
						value={relKind}
						onValueChange={(v) => v && setRelKind(v as RelationKind)}
						items={RELATION_KINDS.map((k) => ({ value: k.value, label: k.label }))}
					>
						<SelectTrigger size="sm" aria-label="Relation">
							<SelectValue />
						</SelectTrigger>
						<SelectContent>
							{RELATION_KINDS.map((k) => (
								<SelectItem key={k.value} value={k.value}>
									{k.label}
								</SelectItem>
							))}
						</SelectContent>
					</Select>
					<Input
						autoFocus
						onKeyDown={closeOnEscape(close)}
						value={relTarget}
						onChange={(e) => setRelTarget(e.currentTarget.value)}
						placeholder="#12"
						aria-label="Issue number"
						className="h-7 w-24"
					/>
					<Button type="submit" size="sm" disabled={!relTarget.trim()}>
						Add
					</Button>
				</form>
			)}
		</>
	);
}
