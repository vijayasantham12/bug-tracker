import { useRef, useState } from 'react';
import { HILL_PATH, hillPhase, hillPoint } from '@/lib/hill';
import { cn } from '@/lib/utils';
import type { HillScope } from '@/lib/types';

const clamp = (n: number) => Math.max(0, Math.min(100, n));

/**
 * The hill: draggable numbered dots (pointer, arrow keys, Shift+arrow for 10, Home/End).
 * Read-only when `onMove` is missing.
 */
export function HillPlot({
	scopes,
	selectedId = null,
	onMove,
	onSelect,
	label = 'Hill Chart'
}: {
	scopes: HillScope[];
	selectedId?: number | null;
	onMove?: (id: number, position: number) => void;
	onSelect?: (id: number) => void;
	label?: string;
}) {
	const svg = useRef<SVGSVGElement>(null);
	const [dragging, setDragging] = useState<number | null>(null);
	// the selected dot is drawn last so it sits on top of overlapping ones
	const ordered = [...scopes].sort((a, b) => Number(a.id === selectedId) - Number(b.id === selectedId));

	function move(e: React.PointerEvent) {
		if (dragging === null || !onMove) return;
		const matrix = svg.current?.getScreenCTM();
		if (!matrix) return;
		const point = new DOMPoint(e.clientX, e.clientY).matrixTransform(matrix.inverse());
		onMove(dragging, clamp(Math.round((point.x - 40) / 7.2)));
	}

	function start(e: React.PointerEvent<SVGGElement>, id: number) {
		if (!onMove || e.button !== 0) return;
		e.preventDefault();
		setDragging(id);
		onSelect?.(id);
		e.currentTarget.setPointerCapture(e.pointerId);
		e.currentTarget.focus();
	}

	function keydown(e: React.KeyboardEvent, scope: HillScope) {
		if (!onMove) return;
		const step = e.shiftKey ? 10 : 1;
		const positions: Record<string, number> = {
			ArrowLeft: scope.position - step,
			ArrowDown: scope.position - step,
			ArrowRight: scope.position + step,
			ArrowUp: scope.position + step,
			Home: 0,
			End: 100
		};
		if (!(e.key in positions)) return;
		e.preventDefault();
		onSelect?.(scope.id);
		onMove(scope.id, clamp(positions[e.key]));
	}

	return (
		<>
			<svg ref={svg} viewBox="0 0 800 215" className="block w-full overflow-visible" role="group" aria-label={label}>
				<path d={`${HILL_PATH} L760,205 L40,205 Z`} className="fill-muted/50" />
				<path d={HILL_PATH} fill="none" className="stroke-muted-foreground/70" strokeWidth={2.5} />
				<line x1={400} y1={26} x2={400} y2={205} className="stroke-border" strokeDasharray="4 5" />
				<line x1={40} y1={205} x2={760} y2={205} className="stroke-border" />
				{ordered.map((scope) => {
					const point = hillPoint(scope.position);
					const selected = scope.id === selectedId;
					const labelY =
						Math.min(
							...scopes
								.filter((s) => Math.abs(s.position - scope.position) < 20)
								.map((s) => hillPoint(s.position).y)
						) - 25;
					return (
						<g
							key={scope.id}
							role="slider"
							tabIndex={onMove ? 0 : undefined}
							aria-label={scope.name}
							aria-valuemin={0}
							aria-valuemax={100}
							aria-valuenow={scope.position}
							aria-valuetext={hillPhase(scope.position)}
							aria-disabled={!onMove}
							className={cn(
								'group/dot outline-none',
								onMove && 'cursor-grab touch-none active:cursor-grabbing'
							)}
							onPointerDown={(e) => start(e, scope.id)}
							onPointerMove={move}
							onPointerUp={() => setDragging(null)}
							onPointerCancel={() => setDragging(null)}
							onLostPointerCapture={() => setDragging(null)}
							onKeyDown={(e) => keydown(e, scope)}
							onFocus={() => onSelect?.(scope.id)}
						>
							<title>{`${scope.name} · ${hillPhase(scope.position)}`}</title>
							<circle cx={point.x} cy={point.y} r={22} fill="transparent" />
							<circle
								cx={point.x}
								cy={point.y}
								r={17}
								fill="none"
								stroke={scope.color}
								strokeWidth={2}
								className={cn(
									'group-focus-visible/dot:opacity-100 group-focus-visible/dot:[stroke-width:3]',
									selected ? 'opacity-45' : 'opacity-0'
								)}
							/>
							<circle cx={point.x} cy={point.y} r={12} fill={scope.color} className="stroke-card" strokeWidth={2} />
							<text
								x={point.x}
								y={point.y + 4}
								textAnchor="middle"
								className="pointer-events-none fill-white text-[11px] font-semibold"
							>
								{scopes.findIndex((s) => s.id === scope.id) + 1}
							</text>
							{selected && (
								<text
									x={point.x}
									y={labelY}
									textAnchor={scope.position < 15 ? 'start' : scope.position > 85 ? 'end' : 'middle'}
									className="pointer-events-none fill-foreground text-[13px] font-medium"
								>
									{scope.name.length > 34 ? `${scope.name.slice(0, 32)}…` : scope.name}
								</text>
							)}
						</g>
					);
				})}
			</svg>
			<div className="mb-4 flex justify-between gap-4 px-[5%] text-xs text-muted-foreground">
				<span>Figuring things out</span>
				<span className="text-right">Making it happen</span>
			</div>
		</>
	);
}
