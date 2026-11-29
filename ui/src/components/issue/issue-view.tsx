import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { toast } from 'sonner';
import { Separator } from '@/components/ui/separator';
import { useBootstrap } from '@/hooks/use-bootstrap';
import { useKeydown } from '@/hooks/use-hotkey';
import { useIsMobile } from '@/hooks/use-mobile';
import { filesFrom, upload } from '@/lib/api';
import { nav } from '@/lib/nav';
import { attachmentKeys, issueKey, setToday, trashWithUndo } from '@/lib/optimistic';
import { queryClient } from '@/lib/query';
import { useUnsavedGuard } from '@/lib/unsaved';
import type { IssueDetail, IssuePatch } from '@/lib/types';
import { Activity } from './activity';
import { AddBar, type Adding } from './add-bar';
import { Attachments } from './attachments';
import { CommentBox } from './comment-box';
import { ConfirmAction } from './confirm-action';
import { Description } from './description';
import type { EditorHandle } from './editor/markdown-editor';
import { DirtyContext, useContainerWide, useDirtyRegistry } from './hooks';
import { LinksAndRelations } from './links';
import { patchIssue } from './mutations';
import { IssueDates, PropertiesDrawer, PropertyList, type FieldKey } from './properties';
import { ResumeNote } from './resume-note';
import { ShortcutsDialog } from './shortcuts-dialog';
import { Subtasks } from './subtasks';
import { TitleRow } from './title-row';
import { TopBar } from './top-bar';

const FIELD_KEYS: Record<string, FieldKey> = {
	s: 'status',
	p: 'priority',
	t: 'type',
	m: 'milestone',
	d: 'due',
	l: 'labels'
};
/** `@3xl` (48rem): from here the properties sit in a sidebar; below, as chips under the title */
const WIDE_PX = 768;

export interface IssueViewProps {
	detail: IssueDetail;
	/**
	 * Set when the view is embedded (e.g. in a sheet over the list): called instead of going back
	 * to the list after Trash, on Esc and by the back control.
	 */
	onClose?: () => void;
}

/** A dialog/sheet other than the one this view sits in (so shortcuts still work inside a sheet). */
function otherModalOpen(host: Element | null) {
	return [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].some((el) => el !== host);
}

/**
 * The issue page body, Linear-style: a document column (title, description, sub-issues, links,
 * attachments, activity) and a quiet properties sidebar. Keyed by issue id, so moving to another
 * issue starts fresh. Lays out by its own width, so it also fits the list's side sheet.
 */
export function IssueView({ detail, onClose }: IssueViewProps) {
	const boot = useBootstrap();
	const navigate = useNavigate();
	const isMobile = useIsMobile();
	const close = () => (onClose ? onClose() : navigate(nav.listUrl));
	const rootRef = useRef<HTMLDivElement>(null);
	const layoutRef = useRef<HTMLDivElement>(null);
	const wide = useContainerWide(layoutRef, WIDE_PX);
	const { issue } = detail;
	const status = boot.statuses.find((s) => s.id === issue.statusId);
	const inToday = boot.todayIds.includes(issue.id);

	const [anyDirty, reportDirty] = useDirtyRegistry();
	const [uploading, setUploading] = useState(0);
	const onUploading = (delta: number) => setUploading((n) => Math.max(0, n + delta));
	useUnsavedGuard(anyDirty || uploading > 0);

	const [adding, setAdding] = useState<Adding>(null);
	const [resumeOpen, setResumeOpen] = useState(false);
	const [openField, setOpenField] = useState<FieldKey | null>(null);
	const [showShortcuts, setShowShortcuts] = useState(false);
	const [confirmTrash, setConfirmTrash] = useState(false);
	const [dragging, setDragging] = useState(false);
	const [idCopied, setIdCopied] = useState(false);
	const titleRef = useRef<HTMLTextAreaElement>(null);
	const descriptionRef = useRef<EditorHandle>(null);
	const commentRef = useRef<EditorHandle>(null);
	const pickerRef = useRef<HTMLInputElement>(null);

	// every field edit on this page goes through here
	const save = (patch: IssuePatch) => patchIssue(issue.id, patch);

	useEffect(() => {
		const before = document.title;
		document.title = `#${issue.id} ${issue.title}`;
		// embedded: give the host page its title back
		return onClose ? () => void (document.title = before) : undefined;
	}, [issue.id, issue.title, onClose]);

	function copy(text: string, done: string, failed: string) {
		if (!navigator.clipboard) {
			toast.error(failed);
			return Promise.reject(new Error(failed));
		}
		return navigator.clipboard.writeText(text).then(
			() => void toast.success(done),
			(err: unknown) => {
				toast.error(failed);
				throw err;
			}
		);
	}
	function copyId() {
		copy(`#${issue.id}`, `Copied #${issue.id}`, 'Could not copy the ID').then(
			() => {
				setIdCopied(true);
				setTimeout(() => setIdCopied(false), 1500);
			},
			() => {}
		);
	}
	const issueUrl = `${location.origin}/issues/${issue.id}`;
	const copyLink = () => void copy(issueUrl, 'Link copied', 'Could not copy the link').catch(() => {});

	async function attach(files: File[]) {
		if (!files.length) return;
		if (!boot.attachmentsEnabled) {
			toast.error('Attachments need S3 — see README');
			return;
		}
		onUploading(files.length);
		try {
			await upload(issue.id, files, attachmentKeys(issue.id));
			toast.success(files.length === 1 ? `Attached ${files[0].name}` : `Attached ${files.length} files`);
		} catch {
			// upload() toasted
		} finally {
			onUploading(-files.length);
		}
	}

	function moveToTrash() {
		const id = issue.id;
		// leave at once; the rows disappear from the lists, and come back if the server says no
		void trashWithUndo([id], 'Moved to Trash · recover within 30 days', () => {
			queryClient.removeQueries({ queryKey: issueKey(id) });
			toast.success(`Restored #${id}`);
			navigate(`/issues/${id}`);
		});
		close();
	}

	function toggleToday() {
		if (status?.isClosed) return false;
		setToday(issue.id, !inToday).catch(() => {});
		return true;
	}

	function runShortcut(key: string): boolean {
		const field = FIELD_KEYS[key];
		if (field) {
			setOpenField(field);
			return true;
		}
		switch (key) {
			case 'e':
				descriptionRef.current?.focus();
				return true;
			case 'E':
				titleRef.current?.focus();
				titleRef.current?.select();
				return true;
			case 'r':
				setResumeOpen(true);
				document.getElementById('resume-stopped')?.focus();
				return true;
			case 'c':
				commentRef.current?.focus();
				return true;
			case 'S':
				if (issue.parentId) return false;
				setAdding('subtask');
				return true;
			case 'L':
				setAdding('link');
				return true;
			case 'R':
				setAdding('relation');
				return true;
			case 'a':
				pickerRef.current?.click();
				return !!pickerRef.current;
			case '*':
				return toggleToday();
			case 'i':
				copyId();
				return true;
			case 'y':
				copyLink();
				return true;
			case '?':
				setShowShortcuts(true);
				return true;
		}
		return false;
	}

	// single-key shortcuts; `?` lists them (n, Ctrl+K and g-chords are global)
	useKeydown((e) => {
		if (e.defaultPrevented) return;
		const target = e.target as Element | null;
		// inside a sheet, that sheet is "our" dialog; anything else open keeps its own keys
		const host = rootRef.current?.closest('[role="dialog"]') ?? null;
		const popup = target?.closest?.('[role="listbox"], [role="menu"], [role="dialog"]');
		if (otherModalOpen(host) || (popup && popup !== host)) return;
		if ((e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey && e.key.toLowerCase() === 'c') {
			e.preventDefault();
			copyLink();
			return;
		}
		if (e.metaKey || e.ctrlKey || e.altKey) return;
		if (e.key === 'Escape') {
			// a hosting sheet closes itself on Esc
			if (!host) close();
			return;
		}
		if (runShortcut(e.key)) e.preventDefault();
	});

	// paste a screenshot anywhere on the page, or drop files on it, to attach them (the editors
	// handle their own pastes and drops, inserting the file inline)
	const attachFiles = useEffectEvent((files: File[]) => void attach(files));
	useEffect(() => {
		const onPaste = (e: ClipboardEvent) => {
			if (e.defaultPrevented) return;
			const files = filesFrom(e.clipboardData);
			if (!files.length) return;
			e.preventDefault();
			attachFiles(files);
		};
		const onDragOver = (e: DragEvent) => {
			if (!e.dataTransfer?.types.includes('Files')) return;
			e.preventDefault();
			setDragging(true);
		};
		const onDragLeave = (e: DragEvent) => {
			if (!e.relatedTarget) setDragging(false);
		};
		const onDrop = (e: DragEvent) => {
			setDragging(false);
			if (e.defaultPrevented || !e.dataTransfer?.files.length) return;
			e.preventDefault();
			attachFiles(filesFrom(e.dataTransfer));
		};
		window.addEventListener('paste', onPaste);
		window.addEventListener('dragover', onDragOver);
		window.addEventListener('dragleave', onDragLeave);
		window.addEventListener('drop', onDrop);
		return () => {
			window.removeEventListener('paste', onPaste);
			window.removeEventListener('dragover', onDragOver);
			window.removeEventListener('dragleave', onDragLeave);
			window.removeEventListener('drop', onDrop);
		};
	}, []);

	const propertyProps = {
		issue,
		hasSubtasks: detail.subtasks.length > 0,
		statuses: boot.statuses,
		apps: boot.apps,
		milestones: boot.milestones,
		save
	};

	return (
		<DirtyContext.Provider value={reportDirty}>
			<div ref={rootRef} className="mx-auto w-full max-w-6xl px-4 pt-3 pb-16 md:px-8">
				{dragging && (
					<div className="pointer-events-none fixed inset-2 z-50 flex items-center justify-center rounded-lg border-2 border-dashed border-muted-foreground/50 bg-background/80 text-lg text-muted-foreground">
						Drop to attach to #{issue.id} — or onto the description to place it inline
					</div>
				)}

				<TopBar
					issue={issue}
					parent={detail.parent}
					embedded={!!onClose}
					closed={!!status?.isClosed}
					inToday={inToday}
					idCopied={idCopied}
					onCopyId={copyId}
					onCopyLink={copyLink}
					onShortcuts={() => setShowShortcuts(true)}
					onTrash={() => setConfirmTrash(true)}
				/>

				<div ref={layoutRef} className="@container mt-6">
					<div className={wide ? 'grid grid-cols-[minmax(0,1fr)_15rem] gap-x-10' : undefined}>
						<div className="mx-auto w-full max-w-[780px] min-w-0 space-y-8">
							<div className="space-y-4">
								<TitleRow issue={issue} save={save} titleRef={titleRef} />
								{!wide && (
									<div className="flex flex-wrap items-center gap-1.5">
										<PropertyList
											layout="chips"
											{...propertyProps}
											openField={openField}
											setOpenField={setOpenField}
										/>
										{isMobile && <PropertiesDrawer {...propertyProps} />}
									</div>
								)}
								<Description
									issue={issue}
									save={save}
									attachmentsEnabled={boot.attachmentsEnabled}
									editorRef={descriptionRef}
									onUploading={onUploading}
								/>
							</div>

							<div className="space-y-3">
								<ResumeNote issue={issue} open={resumeOpen} onOpenChange={setResumeOpen} />
								<AddBar
									issue={issue}
									adding={adding}
									setAdding={setAdding}
									resumeOpen={resumeOpen}
									setResumeOpen={setResumeOpen}
									attachmentsEnabled={boot.attachmentsEnabled}
									uploading={uploading}
									pickerRef={pickerRef}
									onFiles={(files) => void attach(files)}
								/>
							</div>

							<Subtasks
								issue={issue}
								subtasks={detail.subtasks}
								statuses={boot.statuses}
								adding={adding === 'subtask'}
								setAdding={(on) => setAdding(on ? 'subtask' : null)}
							/>
							<LinksAndRelations issueId={issue.id} links={detail.links} relations={detail.relations} />
							{boot.attachmentsEnabled && <Attachments issueId={issue.id} attachments={detail.attachments} />}

							<Separator className="opacity-60" />
							<Activity
								issue={issue}
								events={detail.events}
								statuses={boot.statuses}
								user={boot.user}
								composer={
									<CommentBox
										issueId={issue.id}
										attachmentsEnabled={boot.attachmentsEnabled}
										inputRef={commentRef}
										onUploading={onUploading}
									/>
								}
							/>
							{!wide && <IssueDates issue={issue} closed={!!status?.isClosed} />}
						</div>

						{wide && (
							<aside aria-label="Properties" className="sticky top-4 self-start border-l border-border/60 pl-5">
								<PropertyList layout="rows" {...propertyProps} openField={openField} setOpenField={setOpenField} />
								<Separator className="my-4 opacity-60" />
								<IssueDates issue={issue} closed={!!status?.isClosed} />
							</aside>
						)}
					</div>
				</div>

				<ShortcutsDialog open={showShortcuts} onOpenChange={setShowShortcuts} />
				<ConfirmAction
					open={confirmTrash}
					onOpenChange={setConfirmTrash}
					title={`Move #${issue.id} to Trash?`}
					description="It and its active sub-issues move to Trash. You can restore them for 30 days."
					action="Move to Trash"
					onConfirm={moveToTrash}
				/>
			</div>
		</DirtyContext.Provider>
	);
}
