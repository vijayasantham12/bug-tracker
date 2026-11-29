import { useState } from 'react';
import { Link } from 'react-router';
import { HugeiconsIcon } from '@hugeicons/react';
import { BookmarkIcon } from '@primer/octicons-react';
import { Cancel01Icon, PlusSignIcon } from '@hugeicons/core-free-icons';
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { ButtonGroup } from '@/components/ui/button-group';
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { api } from '@/lib/api';
import type { SavedView } from '@/lib/types';

/** ★ chips for the user's saved list URLs; "+ Save view" names the current filters + sort. */
export function SavedViews({
	views,
	viewQuery,
	isFiltered
}: {
	views: SavedView[];
	viewQuery: string;
	isFiltered: boolean;
}) {
	const active = views.find((v) => v.query === viewQuery);
	const [saving, setSaving] = useState(false);
	const [name, setName] = useState('');
	const [deleting, setDeleting] = useState<SavedView | null>(null);

	if (!views.length && !isFiltered) return null;

	async function save(e: React.FormEvent) {
		e.preventDefault();
		const n = name.trim();
		if (!n) return;
		try {
			await api('POST', '/api/views', { name: n, query: viewQuery }, { invalidate: [['views']] });
			setSaving(false);
		} catch {
			// api() toasted
		}
	}

	return (
		<div className="no-scrollbar mb-2 flex flex-wrap items-center gap-1 text-[13px] max-md:-mx-4 max-md:flex-nowrap max-md:overflow-x-auto max-md:px-4 max-md:*:shrink-0">
			{views.map((v) =>
				v.id === active?.id ? (
					<ButtonGroup key={v.id}>
						<Button size="xs" variant="secondary" render={<Link to={`/${v.query}`} />} nativeButton={false}>
							<BookmarkIcon data-icon="inline-start" />
							{v.name}
						</Button>
						<Tooltip>
							<TooltipTrigger render={<Button size="icon-xs" variant="secondary" aria-label="Delete this view" onClick={() => setDeleting(v)} />}>
								<HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
							</TooltipTrigger>
							<TooltipContent>Delete this view</TooltipContent>
						</Tooltip>
					</ButtonGroup>
				) : (
					<Button key={v.id} variant="ghost" size="xs" className="font-normal text-muted-foreground" render={<Link to={`/${v.query}`} />} nativeButton={false}>
						<BookmarkIcon data-icon="inline-start" />
						{v.name}
					</Button>
				)
			)}
			{isFiltered && !active && (
				<Button
					variant="ghost"
					size="xs"
					className="text-muted-foreground"
					onClick={() => {
						setName('');
						setSaving(true);
					}}
				>
					<HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} data-icon="inline-start" />
					Save view
				</Button>
			)}

			<Dialog open={saving} onOpenChange={setSaving}>
				<DialogContent className="sm:max-w-sm">
					<form onSubmit={save} className="contents">
						<DialogHeader>
							<DialogTitle>Save view</DialogTitle>
							<DialogDescription>
								Saves the current filters and sort. Saving under an existing name replaces it.
							</DialogDescription>
						</DialogHeader>
						<Input autoFocus aria-label="View name" placeholder="Name this view" value={name} onChange={(e) => setName(e.target.value)} />
						<DialogFooter>
							<Button type="submit" disabled={!name.trim()}>
								Save
							</Button>
						</DialogFooter>
					</form>
				</DialogContent>
			</Dialog>

			<AlertDialog open={!!deleting} onOpenChange={(o) => !o && setDeleting(null)}>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Delete the view “{deleting?.name}”?</AlertDialogTitle>
						<AlertDialogDescription>The issues are not affected.</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Cancel</AlertDialogCancel>
						<AlertDialogAction
							variant="destructive"
							onClick={() => {
								if (deleting) void api('DELETE', `/api/views/${deleting.id}`, undefined, { invalidate: [['views']] }).catch(() => {});
								setDeleting(null);
							}}
						>
							Delete
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}
