import { Kbd, KbdGroup } from '@/components/ui/kbd';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

/**
 * Tooltip for an icon button: `render` is the button (or a Popover/Menu trigger rendering one),
 * `keys` an optional shortcut shown as Kbd, e.g. `[modKey, 'K']`.
 */
export function HeaderTip({
	label,
	keys,
	render,
	children
}: {
	label: string;
	keys?: string[];
	render: React.ReactElement;
	children?: React.ReactNode;
}) {
	return (
		<Tooltip>
			<TooltipTrigger render={render}>{children}</TooltipTrigger>
			<TooltipContent side="bottom">
				{label}
				{keys && (
					<KbdGroup>
						{keys.map((k) => (
							<Kbd key={k}>{k}</Kbd>
						))}
					</KbdGroup>
				)}
			</TooltipContent>
		</Tooltip>
	);
}
