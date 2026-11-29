import type { IconSvgElement } from '@hugeicons/react';

/** One row of a suggestion menu (slash commands or `#` issue search). */
export interface MenuItem {
	id: string;
	label: string;
	/** muted text after the label */
	hint?: string;
	icon?: IconSvgElement;
	/** heading of the group the row is listed under */
	group?: string;
}

export interface MenuState {
	open: boolean;
	kind: 'slash' | 'issue';
	items: MenuItem[];
	index: number;
	/** caret position in viewport coordinates */
	anchor: { left: number; top: number; height: number } | null;
	select: ((item: MenuItem) => void) | null;
}

const CLOSED: MenuState = { open: false, kind: 'slash', items: [], index: 0, anchor: null, select: null };

/**
 * The open suggestion menu of one editor. Tiptap's suggestion plugin writes to it from outside React;
 * the menu component reads it with useSyncExternalStore.
 */
export class MenuStore {
	state: MenuState = CLOSED;
	/**
	 * The React side's latest handlers, read by the editor's keyboard shortcuts and the `/` menu
	 * (the editor is built once, the handlers change every render).
	 */
	handlers: { onSubmit?: () => void; pickImage?: () => void; openIssue?: (id: number) => void } = {};
	setHandlers(handlers: MenuStore['handlers']) {
		this.handlers = handlers;
	}
	private listeners = new Set<() => void>();

	subscribe = (l: () => void) => {
		this.listeners.add(l);
		return () => void this.listeners.delete(l);
	};
	get = () => this.state;

	set(next: Partial<MenuState>) {
		this.state = { ...this.state, ...next };
		this.listeners.forEach((l) => l());
	}
	close() {
		if (this.state.open) this.set({ open: false });
	}
	move(delta: number) {
		const n = this.state.items.length;
		if (n) this.set({ index: (this.state.index + delta + n) % n });
	}
	/** Runs the highlighted item (or `item`); false when there was nothing to pick. */
	pick(item?: MenuItem) {
		const chosen = item ?? this.state.items[this.state.index];
		if (!chosen || !this.state.select) return false;
		this.state.select(chosen);
		return true;
	}
}
