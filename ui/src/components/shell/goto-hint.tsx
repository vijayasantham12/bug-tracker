import { Kbd } from '@/components/ui/kbd';
import { NAV_LINKS } from '@/components/shell/nav-links';

/** Small floating hint while a `g` chord waits for its second key. */
export function GotoHint({ show }: { show: boolean }) {
	if (!show) return null;
	return (
		<div
			role="status"
			className="pointer-events-none fixed bottom-4 left-1/2 z-50 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 flex-wrap items-center gap-x-3 gap-y-1 rounded-lg bg-popover px-3 py-2 text-xs text-popover-foreground shadow-lg ring-1 ring-foreground/10 duration-150 animate-in fade-in-0 slide-in-from-bottom-2"
		>
			<span className="flex items-center gap-1 font-medium">
				<Kbd>G</Kbd> then…
			</span>
			{NAV_LINKS.filter((l) => l.chord).map((l) => (
				<span key={l.href} className="flex items-center gap-1 text-muted-foreground">
					<Kbd>{l.chord!.toUpperCase()}</Kbd>
					{l.label}
				</span>
			))}
		</div>
	);
}
