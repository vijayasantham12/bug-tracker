import { Bar, BarChart, CartesianGrid, LabelList, XAxis } from 'recharts';
import {
	ChartContainer,
	ChartLegend,
	ChartLegendContent,
	ChartTooltip,
	ChartTooltipContent,
	type ChartConfig
} from '@/components/ui/chart';

// theme chart slots, so the bars follow light/dark and the accent preset
const config = {
	created: { label: 'Created', color: 'var(--chart-2)' },
	closed: { label: 'Closed', color: 'var(--chart-4)' }
} satisfies ChartConfig;

const label = (week: string) =>
	new Date(`${week}T00:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

/** Created vs closed per week: grouped bars, hover tooltip per week, direct labels on the latest week. */
export function TrendChart({ weeks }: { weeks: { week: string; created: number; closed: number }[] }) {
	const last = weeks.length - 1;
	const data = weeks.map((w, i) => ({ ...w, label: i === last ? 'this week' : label(w.week) }));
	// direct labels on the latest week only
	const lastLabel = (props: { x?: unknown; y?: unknown; width?: unknown; value?: unknown; index?: number }) => {
		if (props.index !== last) return null;
		const x = Number(props.x) + Number(props.width) / 2;
		return (
			<text x={x} y={Number(props.y) - 3} textAnchor="middle" fontSize={11} className="fill-muted-foreground tabular-nums">
				{String(props.value)}
			</text>
		);
	};
	return (
		<ChartContainer
			config={config}
			className="aspect-auto h-44 w-full"
			role="img"
			aria-label={`Issues created and closed per week, last ${weeks.length} weeks: ${weeks
				.map((w) => `${label(w.week)} ${w.created} created, ${w.closed} closed`)
				.join('; ')}`}
		>
			<BarChart data={data} margin={{ top: 16, left: 4, right: 4 }} barGap={2}>
				<CartesianGrid vertical={false} strokeDasharray="2 4" stroke="var(--border)" />
				<XAxis
					dataKey="label"
					tickLine={false}
					axisLine={false}
					interval="preserveStartEnd"
					tickMargin={6}
					fontSize={11}
				/>
				<ChartTooltip
					cursor={{ fill: 'var(--muted)', opacity: 0.5 }}
					content={
						<ChartTooltipContent
							labelFormatter={(_, payload) => {
								const w = payload?.[0]?.payload as { week: string } | undefined;
								return w ? `Week of ${label(w.week)}` : '';
							}}
						/>
					}
				/>
				<ChartLegend verticalAlign="top" content={<ChartLegendContent />} />
				<Bar dataKey="created" fill="var(--color-created)" radius={[3, 3, 0, 0]} maxBarSize={8}>
					<LabelList dataKey="created" content={lastLabel} />
				</Bar>
				<Bar dataKey="closed" fill="var(--color-closed)" radius={[3, 3, 0, 0]} maxBarSize={8}>
					<LabelList dataKey="closed" content={lastLabel} />
				</Bar>
			</BarChart>
		</ChartContainer>
	);
}
