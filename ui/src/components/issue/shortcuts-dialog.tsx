import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Kbd } from '@/components/ui/kbd';

const SHORTCUTS: [string, string][] = [
	['e', 'Focus description'],
	['E', 'Edit title'],
	['r', 'Resume note'],
	['c', 'Write a comment'],
	['s', 'Status'],
	['p', 'Priority'],
	['t', 'Type'],
	['m', 'Milestone'],
	['d', 'Due date'],
	['l', 'Labels'],
	['S', 'Add sub-issue'],
	['L', 'Add link'],
	['R', 'Add related issue'],
	['a', 'Attach files'],
	['*', 'Toggle Today'],
	['i', 'Copy issue ID'],
	['y', 'Copy link'],
	['Ctrl+Shift+C', 'Copy link'],
	['n', 'New issue'],
	['Ctrl+K', 'Search / commands'],
	['?', 'Show shortcuts'],
	['Esc', 'Back to issues']
];

const keyLabel = (key: string) => (key.length === 1 && key !== key.toLowerCase() ? `Shift+${key}` : key);

export function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-xs">
				<DialogHeader>
					<DialogTitle>Keyboard shortcuts</DialogTitle>
				</DialogHeader>
				<dl className="grid grid-cols-[6.5rem_1fr] gap-x-2 gap-y-1 text-sm">
					{SHORTCUTS.map(([key, what]) => (
						<div key={key} className="contents">
							<dt>
								<Kbd>{keyLabel(key)}</Kbd>
							</dt>
							<dd className="text-muted-foreground">{what}</dd>
						</div>
					))}
				</dl>
				<p className="text-xs text-muted-foreground">
					In text boxes: <Kbd>Ctrl+Enter</Kbd> save / send · <Kbd>Esc</Kbd> leave · <Kbd>/</Kbd> blocks ·{' '}
					<Kbd>#</Kbd> mention an issue
				</p>
			</DialogContent>
		</Dialog>
	);
}
