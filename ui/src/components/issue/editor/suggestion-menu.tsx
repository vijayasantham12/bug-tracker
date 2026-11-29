import { useEffect, useSyncExternalStore } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { Command, CommandEmpty, CommandGroup, CommandItem, CommandList, CommandShortcut } from '@/components/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import type { MenuItem, MenuStore } from './menu-store';

function groups(items: MenuItem[]) {
	const out = new Map<string, MenuItem[]>();
	for (const item of items) out.set(item.group ?? '', [...(out.get(item.group ?? '') ?? []), item]);
	return [...out];
}

/**
 * The `/` and `#` menus: a Command list in a Popover anchored at the caret. Focus stays in the
 * editor — the suggestion plugin forwards arrows/Enter/Esc to the store, which drives the
 * highlighted row through Command's controlled `value`.
 */
export function SuggestionMenu({ store }: { store: MenuStore }) {
	const s = useSyncExternalStore(store.subscribe, store.get);
	const current = s.items[s.index];

	// the anchor is fixed to the viewport: a scroll would leave the menu behind, so close it
	useEffect(() => {
		if (!s.open) return;
		const onScroll = () => store.close();
		window.addEventListener('scroll', onScroll, { capture: true, passive: true });
		return () => window.removeEventListener('scroll', onScroll, { capture: true });
	}, [s.open, store]);

	return (
		<Popover open={s.open && !!s.anchor} onOpenChange={(open) => !open && store.close()}>
			<PopoverTrigger
				nativeButton={false}
				tabIndex={-1}
				aria-hidden
				render={
					<span
						className="pointer-events-none fixed w-px"
						style={{ left: s.anchor?.left ?? 0, top: s.anchor?.top ?? 0, height: s.anchor?.height ?? 0 }}
					/>
				}
			/>
			<PopoverContent
				align="start"
				sideOffset={6}
				initialFocus={false}
				finalFocus={false}
				// keep focus (and the selection) in the editor when clicking a row
				onMouseDown={(e) => e.preventDefault()}
				className="w-64 p-0"
			>
				<Command
					shouldFilter={false}
					value={current?.id ?? ''}
					onValueChange={(id) => {
						const i = s.items.findIndex((it) => it.id === id);
						if (i >= 0) store.set({ index: i });
					}}
					className="rounded-lg!"
				>
					<CommandList className="max-h-80">
						<CommandEmpty className="py-3 text-xs text-muted-foreground">
							{s.kind === 'slash' ? 'No matching blocks' : 'No matching issues'}
						</CommandEmpty>
						{groups(s.items).map(([group, items]) => (
							<CommandGroup key={group} heading={s.kind === 'slash' ? group || undefined : undefined}>
								{items.map((item) => (
									<CommandItem
										key={item.id}
										value={item.id}
										onSelect={() => store.pick(item)}
										className="text-[13px]"
									>
										{s.kind === 'issue' ? (
											<>
												<span className="shrink-0 text-xs text-muted-foreground tabular-nums">{item.hint}</span>
												<span className="truncate">{item.label}</span>
												<CommandShortcut className="tracking-normal">{item.group}</CommandShortcut>
											</>
										) : (
											<>
												{item.icon && (
													<HugeiconsIcon icon={item.icon} strokeWidth={2} className="size-4 text-muted-foreground" />
												)}
												{item.label}
												{item.hint && <CommandShortcut className="font-mono tracking-normal">{item.hint}</CommandShortcut>}
											</>
										)}
									</CommandItem>
								))}
							</CommandGroup>
						))}
					</CommandList>
				</Command>
			</PopoverContent>
		</Popover>
	);
}
