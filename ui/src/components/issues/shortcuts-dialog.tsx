import { Fragment } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Kbd, KbdGroup } from '@/components/ui/kbd';
import { modKey } from '@/components/shell/keys';

const SECTIONS: { title: string; items: [string[][], string][] }[] = [
	{
		title: 'Navigate',
		items: [
			[[['j'], ['↓']], 'Next issue'],
			[[['k'], ['↑']], 'Previous issue'],
			[[['j'], ['k']], 'Next / previous issue inside the side panel'],
			[[['Enter'], ['o']], 'Open in side panel'],
			[[['⇧', 'Enter']], 'Open full page (from the list or the side panel)'],
			[[['Alt', 'click']], 'Open full page with the mouse (Ctrl/⌘ or middle-click the title: new tab)'],
			[[['/']], 'Search'],
			[[['f']], 'Filter'],
			[[['r']], 'Refresh'],
			[[['?']], 'This list']
		]
	},
	{
		title: 'Select',
		items: [
			[[['x']], 'Select issue'],
			[[['⇧', '↑'], ['⇧', '↓']], 'Extend selection'],
			[[['⇧', 'click']], 'Select a range'],
			[[['Esc']], 'Clear selection, then cursor']
		]
	},
	{
		title: 'Change (cursor or selection)',
		items: [
			[[['s']], 'Status'],
			[[['p']], 'Priority'],
			[[['l']], 'Labels'],
			[[['a']], 'App'],
			[[['m']], 'Milestone'],
			[[['t']], 'Type'],
			[[['d']], 'Due date'],
			[[[modKey, '⇧', 'C']], 'Copy link'],
			[[['#'], ['Delete']], 'Move to Trash']
		]
	},
	{
		title: 'Create',
		items: [
			[[['c'], ['n']], 'New issue'],
			[[['⇧', 'Enter']], 'New line = another issue (in quick add)']
		]
	}
];

/** `?` on the issue list. */
export function ShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-xl">
				<DialogHeader>
					<DialogTitle>Keyboard shortcuts</DialogTitle>
					<DialogDescription>On the issue list and board.</DialogDescription>
				</DialogHeader>
				<div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
					{SECTIONS.map((s) => (
						<section key={s.title}>
							<h3 className="mb-1.5 text-xs font-medium text-muted-foreground">{s.title}</h3>
							<dl className="space-y-1">
								{s.items.map(([combos, label]) => (
									<div key={label} className="flex items-center justify-between gap-3 text-[13px]">
										<dt>{label}</dt>
										<dd className="flex items-center gap-1 text-muted-foreground">
											{combos.map((keys, i) => (
												<Fragment key={i}>
													{i > 0 && <span className="text-xs">or</span>}
													<KbdGroup>
														{keys.map((k) => (
															<Kbd key={k}>{k}</Kbd>
														))}
													</KbdGroup>
												</Fragment>
											))}
										</dd>
									</div>
								))}
							</dl>
						</section>
					))}
				</div>
			</DialogContent>
		</Dialog>
	);
}
