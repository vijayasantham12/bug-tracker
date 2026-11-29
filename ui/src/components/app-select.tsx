import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { AppDot } from '@/components/issue-icons';
import type { App } from '@/lib/types';

/** Picks one active app by id, e.g. the app a new milestone belongs to. */
export function AppSelect({
	apps,
	value,
	onChange,
	size = 'default',
	label = 'App',
	className
}: {
	apps: App[];
	value: number | null;
	onChange: (id: number) => void;
	size?: 'sm' | 'default';
	label?: string;
	className?: string;
}) {
	const items = apps.filter((a) => !a.archived).map((a) => ({ value: String(a.id), label: a.name, color: a.color }));
	return (
		<Select items={items} value={value === null ? null : String(value)} onValueChange={(v) => v && onChange(Number(v))}>
			<SelectTrigger size={size} aria-label={label} className={className}>
				<SelectValue placeholder="Pick an app" />
			</SelectTrigger>
			<SelectContent>
				{items.map((a) => (
					<SelectItem key={a.value} value={a.value}>
						<AppDot color={a.color} />
						{a.label}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}
