import { useEffect, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils';

export interface SwipeAction {
	label: string;
	/** background class for the revealed strip */
	className: string;
	run: () => void;
}

const THRESHOLD = 88;

/**
 * Swipe a row sideways to reveal an action; let go past the threshold to run it.
 * `right` is revealed by swiping right, `left` by swiping left. Touch only: vertical
 * scrolling stays native (touch-action: pan-y), mice are ignored.
 */
export function SwipeRow({
	right,
	left,
	children,
	className
}: {
	right?: SwipeAction;
	left?: SwipeAction;
	children: ReactNode;
	className?: string;
}) {
	const rootRef = useRef<HTMLLIElement>(null);
	const contentRef = useRef<HTMLDivElement>(null);
	const stripRef = useRef<HTMLDivElement>(null);
	const actions = useRef({ right, left });
	useEffect(() => {
		actions.current = { right, left };
	}, [right, left]);

	useEffect(() => {
		const el = rootRef.current;
		const content = contentRef.current;
		const strip = stripRef.current;
		if (!el || !content || !strip) return;
		let x0 = 0;
		let y0 = 0;
		let dx = 0;
		let tracking: 'maybe' | 'x' | null = null;
		let id = -1;
		let stripCls = '';

		const set = (x: number, animate: boolean) => {
			content.style.transition = animate ? 'transform 180ms ease-out' : 'none';
			content.style.transform = x ? `translateX(${x}px)` : '';
			const action = x > 0 ? actions.current.right : x < 0 ? actions.current.left : undefined;
			strip.style.opacity = action ? String(Math.min(1, Math.abs(x) / THRESHOLD)) : '0';
			if (action) {
				if (stripCls) strip.classList.remove(...stripCls.split(' '));
				stripCls = action.className;
				strip.classList.add(...stripCls.split(' '));
				strip.style.justifyContent = x > 0 ? 'flex-start' : 'flex-end';
				strip.textContent = action.label;
			}
		};
		const down = (e: PointerEvent) => {
			if (e.pointerType === 'mouse' || tracking) return;
			x0 = e.clientX;
			y0 = e.clientY;
			dx = 0;
			id = e.pointerId;
			tracking = 'maybe';
		};
		const move = (e: PointerEvent) => {
			if (!tracking || e.pointerId !== id) return;
			const mx = e.clientX - x0;
			const my = e.clientY - y0;
			if (tracking === 'maybe') {
				if (Math.abs(my) > 10 && Math.abs(my) > Math.abs(mx)) return void (tracking = null);
				if (Math.abs(mx) < 10) return;
				tracking = 'x';
				el.setPointerCapture(id);
			}
			const { right: r, left: l } = actions.current;
			// only toward a side that has an action; rubber-band past the threshold
			if ((mx > 0 && !r) || (mx < 0 && !l)) dx = 0;
			else dx = Math.abs(mx) > THRESHOLD ? Math.sign(mx) * (THRESHOLD + (Math.abs(mx) - THRESHOLD) / 3) : mx;
			set(dx, false);
		};
		const up = () => {
			if (tracking === 'x') {
				const { right: r, left: l } = actions.current;
				const action = dx >= THRESHOLD ? r : dx <= -THRESHOLD ? l : undefined;
				if (action) {
					navigator.vibrate?.(10);
					action.run();
				}
				set(0, true);
			}
			tracking = null;
		};
		// a swipe must not also count as a tap on the link underneath
		const click = (e: MouseEvent) => {
			if (Math.abs(dx) > 10) {
				e.preventDefault();
				e.stopPropagation();
				dx = 0;
			}
		};
		el.addEventListener('pointerdown', down);
		el.addEventListener('pointermove', move);
		el.addEventListener('pointerup', up);
		el.addEventListener('pointercancel', up);
		el.addEventListener('click', click, true);
		return () => {
			el.removeEventListener('pointerdown', down);
			el.removeEventListener('pointermove', move);
			el.removeEventListener('pointerup', up);
			el.removeEventListener('pointercancel', up);
			el.removeEventListener('click', click, true);
		};
	}, []);

	return (
		<li ref={rootRef} className={cn('relative touch-pan-y overflow-hidden', className)}>
			<div
				ref={stripRef}
				aria-hidden="true"
				className="pointer-events-none absolute inset-0 flex items-center px-5 text-sm font-medium text-white opacity-0"
			/>
			<div ref={contentRef} className="relative">
				{children}
			</div>
		</li>
	);
}
