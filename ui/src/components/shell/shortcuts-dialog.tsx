import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Kbd, KbdGroup } from '@/components/ui/kbd';
import { Separator } from '@/components/ui/separator';
import { modKey } from '@/components/shell/keys';
import { NAV_LINKS } from '@/components/shell/nav-links';

const GLOBAL: [string[], string][] = [
	[['C'], 'New issue'],
	[['N'], 'New issue'],
	[['M'], 'Meeting capture'],
	[[modKey, 'K'], 'Search / commands'],
	[[modKey, 'B'], 'Toggle sidebar'],
	[['?'], 'Show shortcuts']
];

function Row({ keys, what }: { keys: string[]; what: string }) {
	return (
		<div className="flex items-center justify-between gap-4 py-1">
			<dd className="text-muted-foreground">{what}</dd>
			<dt>
				<KbdGroup>
					{keys.map((k) => (
						<Kbd key={k}>{k}</Kbd>
					))}
				</KbdGroup>
			</dt>
		</div>
	);
}

/** Global `?` sheet: shell keys and `g` go-to chords (the list and issue pages show their own). */
export function GlobalShortcutsDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle>Keyboard shortcuts</DialogTitle>
					<DialogDescription>Press G, then a letter, to jump anywhere.</DialogDescription>
				</DialogHeader>
				<div className="grid gap-x-8 text-[13px] sm:grid-cols-2">
					<dl>
						<h3 className="mb-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">General</h3>
						{GLOBAL.map(([keys, what]) => (
							<Row key={keys.join('+')} keys={keys} what={what} />
						))}
					</dl>
					<Separator className="my-3 sm:hidden" />
					<dl>
						<h3 className="mb-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Go to</h3>
						{NAV_LINKS.filter((l) => l.chord).map((l) => (
							<Row key={l.href} keys={['G', l.chord!.toUpperCase()]} what={l.label} />
						))}
					</dl>
				</div>
			</DialogContent>
		</Dialog>
	);
}
