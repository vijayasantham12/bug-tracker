import { useState } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { StarIcon, TrashIcon } from '@primer/octicons-react';
import { Cancel01Icon } from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { Separator } from '@/components/ui/separator';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';
import { FIELD_LABEL, type Field } from './options';

const FIELDS: { field: Field; key: string }[] = [
	{ field: 'status', key: 's' },
	{ field: 'priority', key: 'p' },
	{ field: 'labels', key: 'l' },
	{ field: 'milestone', key: 'm' },
	{ field: 'app', key: 'a' }
];

/** Floating bar at the bottom while issues are selected; slides in and out. */
export function SelectionBar({
	count,
	onPick,
	onToday,
	onTrash,
	onClear
}: {
	count: number;
	onPick: (field: Field, el: Element) => void;
	onToday: () => void;
	onTrash: () => void;
	onClear: () => void;
}) {
	// keep the last count while sliding out
	const [shown, setShown] = useState(count);
	if (count && count !== shown) setShown(count);
	const open = count > 0;

	return (
		<div
			role="toolbar"
			aria-label="Selected issues"
			aria-hidden={!open}
			inert={!open}
			className={cn(
				'fixed bottom-6 left-1/2 z-40 flex max-w-[calc(100vw-2rem)] -translate-x-1/2 items-center gap-0.5 overflow-x-auto rounded-xl bg-popover p-1 text-[13px] text-popover-foreground shadow-lg ring-1 ring-foreground/10 transition-all duration-150 ease-out',
				open ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-4 opacity-0'
			)}
		>
			<span className="flex items-center gap-1 pr-1 pl-2 font-medium tabular-nums whitespace-nowrap">
				{shown} selected
				<Tooltip>
					<TooltipTrigger
						render={<Button variant="ghost" size="icon-xs" aria-label="Clear selection" className="text-muted-foreground" onClick={onClear} />}
					>
						<HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
					</TooltipTrigger>
					<TooltipContent>
						Clear <Kbd>Esc</Kbd>
					</TooltipContent>
				</Tooltip>
			</span>
			<Separator orientation="vertical" className="mx-1 h-5" />
			{FIELDS.map(({ field, key }) => (
				<Tooltip key={field}>
					<TooltipTrigger
						render={<Button variant="ghost" size="sm" className="font-normal" onClick={(e) => onPick(field, e.currentTarget)} />}
					>
						{FIELD_LABEL[field]}
					</TooltipTrigger>
					<TooltipContent>
						{FIELD_LABEL[field]} <Kbd>{key}</Kbd>
					</TooltipContent>
				</Tooltip>
			))}
			<Button variant="ghost" size="sm" className="font-normal" onClick={onToday}>
				<StarIcon data-icon="inline-start" />
				Today
			</Button>
			<Tooltip>
				<TooltipTrigger
					render={<Button variant="ghost" size="sm" className="font-normal text-destructive hover:text-destructive" onClick={onTrash} />}
				>
					<TrashIcon data-icon="inline-start" />
					Trash
				</TooltipTrigger>
				<TooltipContent>
					Move to Trash <Kbd>#</Kbd>
				</TooltipContent>
			</Tooltip>
		</div>
	);
}
