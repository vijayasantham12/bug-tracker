import { useEffect, useRef } from 'react';

/** True when focus is in a text field, where single-letter shortcuts must not fire. */
export function isTyping(e: Event) {
	const t = e.target as HTMLElement | null;
	return !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || !!t.closest('[role="dialog"] input, [role="combobox"]'));
}

/**
 * Global keydown listener. The handler gets every keydown not typed into a field
 * (unless `allowInInputs`), plus whether a dialog is open.
 *
 * `late`: run after every other listener has seen the event (next task), so a page's own binding
 * for the same key, which calls preventDefault, always wins over this one regardless of mount order.
 * `capture`: run before every bubbling listener (for chords that must not leak to the page).
 */
export function useKeydown(
	handler: (e: KeyboardEvent) => void,
	{ allowInInputs = false, late = false, capture = false } = {}
) {
	const ref = useRef(handler);
	ref.current = handler;
	useEffect(() => {
		const onKey = (e: KeyboardEvent) => {
			if (!allowInInputs && isTyping(e)) return;
			if (late) setTimeout(() => ref.current(e), 0);
			else ref.current(e);
		};
		window.addEventListener('keydown', onKey, capture);
		return () => window.removeEventListener('keydown', onKey, capture);
	}, [allowInInputs, late, capture]);
}

/** Is a modal (dialog/sheet/alert/command palette) currently open? */
export const modalOpen = () => !!document.querySelector('[role="dialog"], [role="alertdialog"]');

/** Is a menu, listbox or modal open (where letters belong to that popup)? */
export const popupOpen = () =>
	modalOpen() || !!document.querySelector('[role="menu"], [role="listbox"]:not([data-slot="command-list"])');
