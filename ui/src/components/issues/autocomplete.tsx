import { useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Command, CommandGroup, CommandItem, CommandList } from '@/components/ui/command';
import { Kbd } from '@/components/ui/kbd';
import { getJSON } from '@/lib/api';
import { applySuggestion, suggest, tokenAt, type Suggestion, type Token } from '@/lib/complete';

const HEADING = { '@': 'Apps', '^': 'Milestones', '+': 'Labels', '*': 'Due' } as const;

/**
 * Suggestions for quick-add tokens (`@app`, `^milestone`, `+label`, `*due`) in a controlled textarea.
 * Wire `onKeyDown` first in the textarea's keydown (returns true when it used the key: Tab/↑/↓/Esc),
 * call `update` on input/click/keyup/focus and `onBlur` on blur, and render `element` under it.
 */
export function useAutocomplete({
	inputRef,
	text,
	setText,
	apps,
	milestones,
	enterAccepts = false
}: {
	inputRef: RefObject<HTMLTextAreaElement | HTMLInputElement | null>;
	text: string;
	setText: (t: string) => void;
	apps: string[];
	milestones: string[];
	/** single-line inputs: Enter picks the highlighted suggestion instead of submitting */
	enterAccepts?: boolean;
}) {
	const [token, setToken] = useState<Token | null>(null);
	const [hidden, setHidden] = useState(false);
	const [active, setActive] = useState(0);
	const [focused, setFocused] = useState(false);
	const caret = useRef<number | null>(null);

	// labels aren't in bootstrap; fetch them while the box is focused, at most every 30 s
	const { data } = useQuery({
		queryKey: ['labels'],
		queryFn: () => getJSON<{ labels: string[] }>('/api/labels'),
		enabled: focused,
		staleTime: 30_000
	});
	const labels = data?.labels ?? [];
	const items: Suggestion[] = token && !hidden ? suggest(token, { apps, milestones, labels }) : [];
	const current = Math.min(active, Math.max(0, items.length - 1));

	// put the caret after an accepted suggestion once React has rendered the new text
	useLayoutEffect(() => {
		const el = inputRef.current;
		if (el && caret.current !== null) {
			el.setSelectionRange(caret.current, caret.current);
			caret.current = null;
		}
	}, [text, inputRef]);

	function update() {
		const el = inputRef.current;
		if (!el) return;
		setFocused(true);
		const next = el.selectionStart === el.selectionEnd ? tokenAt(el.value, el.selectionStart ?? el.value.length) : null;
		if (next?.start !== token?.start || next?.sigil !== token?.sigil) {
			setHidden(false);
			setActive(0);
		}
		setToken(next);
	}

	function accept(s: Suggestion) {
		const el = inputRef.current;
		if (!el || !token) return;
		const res = applySuggestion(el.value, token, s.value);
		caret.current = res.caret;
		setText(res.text);
		setToken(tokenAt(res.text, res.caret));
		el.focus();
	}

	function onKeyDown(e: React.KeyboardEvent): boolean {
		if (!items.length) return false;
		// Enter on a word that's already complete submits instead
		const enterPicks = enterAccepts && e.key === 'Enter' && items[current].value.toLowerCase() !== token?.partial;
		if ((e.key === 'Tab' && !e.shiftKey) || enterPicks) accept(items[current]);
		else if (e.key === 'ArrowDown') setActive((current + 1) % items.length);
		else if (e.key === 'ArrowUp') setActive((current - 1 + items.length) % items.length);
		else if (e.key === 'Escape') {
			setHidden(true);
			// keep a surrounding dialog open
			e.stopPropagation();
		} else return false;
		e.preventDefault();
		return true;
	}

	const onBlur = () => setTimeout(() => setToken(null), 150);

	const element =
		items.length && token ? (
			<Command
				shouldFilter={false}
				value={String(current)}
				onValueChange={(v) => setActive(Number(v))}
				className="rounded-none! border-t bg-transparent"
			>
				<CommandList className="max-h-48">
					<CommandGroup heading={HEADING[token.sigil]}>
						{items.map((s, i) => (
							<CommandItem
								key={s.value}
								value={String(i)}
								onMouseDown={(e) => e.preventDefault()}
								onSelect={() => accept(s)}
								className="py-1 text-xs"
							>
								<span>
									{token.sigil}
									{s.value}
								</span>
								{s.hint && <span className="text-muted-foreground">{s.hint}</span>}
							</CommandItem>
						))}
					</CommandGroup>
				</CommandList>
				<div className="px-2 pb-1 text-xs text-muted-foreground">
					<Kbd>Tab</Kbd> pick · <Kbd>↑</Kbd>/<Kbd>↓</Kbd> move · <Kbd>Esc</Kbd> hide
				</div>
			</Command>
		) : null;

	return { update, onKeyDown, onBlur, element };
}
