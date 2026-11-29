import { useState } from 'react';
import { useTheme } from 'next-themes';
import { DeviceDesktopIcon, MoonIcon, SunIcon } from '@primer/octicons-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { FieldDescription, FieldLegend, FieldSet } from '@/components/ui/field';
import { Progress } from '@/components/ui/progress';
import { Switch } from '@/components/ui/switch';
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';
import {
	ACCENTS,
	DEFAULT_APPEARANCE,
	loadAppearance,
	RADII,
	saveAppearance,
	type Accent,
	type Appearance,
	type Radius
} from '@/lib/theme';

const MODES = [
	{ value: 'light', label: 'Light', icon: SunIcon },
	{ value: 'dark', label: 'Dark', icon: MoonIcon },
	{ value: 'system', label: 'System', icon: DeviceDesktopIcon }
];

/** Light/dark/system, accent colour and corner radius. Stored in this browser. */
export function AppearanceSection() {
	const { theme, setTheme } = useTheme();
	const [appearance, setAppearance] = useState(loadAppearance);
	const update = (patch: Partial<Appearance>) => {
		const next = { ...appearance, ...patch };
		setAppearance(next);
		saveAppearance(next);
	};

	return (
		<div className="flex max-w-2xl flex-col gap-6">
			<FieldSet>
				<FieldLegend variant="label">Mode</FieldLegend>
				<ToggleGroup
					variant="outline"
					spacing={0}
					value={theme ? [theme] : []}
					onValueChange={(v) => v[0] && setTheme(v[0])}
					aria-label="Color mode"
				>
					{MODES.map((m) => (
						<ToggleGroupItem key={m.value} value={m.value} className="px-3">
							<m.icon data-icon="inline-start" />
							{m.label}
						</ToggleGroupItem>
					))}
				</ToggleGroup>
				<FieldDescription>System follows your device’s light or dark setting.</FieldDescription>
			</FieldSet>

			<FieldSet>
				<FieldLegend variant="label">Accent color</FieldLegend>
				<ToggleGroup
					variant="outline"
					className="flex-wrap"
					value={[appearance.accent]}
					onValueChange={(v) => v[0] && update({ accent: v[0] as Accent })}
					aria-label="Accent color"
				>
					{ACCENTS.map((a) => (
						<ToggleGroupItem
							key={a.value}
							value={a.value}
							className="px-3 aria-pressed:ring-2 aria-pressed:ring-ring/50"
						>
							<span
								className="size-3.5 rounded-full ring-1 ring-foreground/15"
								style={{ background: a.swatch }}
								aria-hidden
							/>
							{a.label}
						</ToggleGroupItem>
					))}
				</ToggleGroup>
				<FieldDescription>Used for buttons, links, focus rings and charts.</FieldDescription>
			</FieldSet>

			<FieldSet>
				<FieldLegend variant="label">Corner radius</FieldLegend>
				<ToggleGroup
					variant="outline"
					className="flex-wrap"
					value={[appearance.radius]}
					onValueChange={(v) => v[0] && update({ radius: v[0] as Radius })}
					aria-label="Corner radius"
				>
					{RADII.map((r) => (
						<ToggleGroupItem
							key={r}
							value={r}
							className="px-3 tabular-nums aria-pressed:ring-2 aria-pressed:ring-ring/50"
						>
							<span
								className="size-3.5 border-t-2 border-l-2 border-current"
								style={{ borderTopLeftRadius: `${Number(r) * 10}px` }}
								aria-hidden
							/>
							{r === DEFAULT_APPEARANCE.radius ? `${r} (default)` : r}
						</ToggleGroupItem>
					))}
				</ToggleGroup>
			</FieldSet>

			<div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed p-4" aria-label="Preview">
				<Button size="sm">Primary</Button>
				<Button size="sm" variant="outline">
					Outline
				</Button>
				<Badge>Badge</Badge>
				<Switch defaultChecked aria-label="Preview switch" />
				<Progress value={60} aria-label="Preview progress" className="w-32" />
			</div>
			<p className="text-xs text-muted-foreground">These settings are saved in this browser only.</p>
		</div>
	);
}
