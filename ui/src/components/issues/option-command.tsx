import { useState, type ReactNode } from 'react';
import { HugeiconsIcon } from '@hugeicons/react';
import { PlusSignIcon } from '@hugeicons/core-free-icons';
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
	CommandSeparator
} from '@/components/ui/command';
import { cn } from '@/lib/utils';
import { groupsOf, type Option } from './options';

/**
 * Searchable option list with checkmarks, for pickers and filter menus. Backspace in an empty
 * search calls `onBack` (filter menu: back to the property list).
 */
export function OptionCommand({
	options,
	selected = [],
	onSelect,
	placeholder,
	onBack,
	onCreate,
	createLabel = 'Create',
	header,
	className
}: {
	options: Option[];
	selected?: string[];
	onSelect: (key: string) => void;
	placeholder: string;
	onBack?: () => void;
	/** offers "Create “query”" when nothing matches exactly */
	onCreate?: (text: string) => void;
	createLabel?: string;
	header?: ReactNode;
	className?: string;
}) {
	const [query, setQuery] = useState('');
	const q = query.trim();
	const exact = options.some((o) => o.text.toLowerCase() === q.toLowerCase());
	const sel = selected.map((s) => s.toLowerCase());
	return (
		<Command className={cn('rounded-lg! bg-transparent', className)} loop>
			{header}
			<CommandInput
				autoFocus
				placeholder={placeholder}
				value={query}
				onValueChange={setQuery}
				onKeyDown={(e) => {
					if (e.key === 'Backspace' && !query && onBack) {
						e.preventDefault();
						onBack();
					}
				}}
			/>
			<CommandList>
				<CommandEmpty className="py-4 text-xs text-muted-foreground">No matches</CommandEmpty>
				{groupsOf(options).map((g, i) => (
					<div key={g.name ?? `g${i}`}>
						{i > 0 && g.name && <CommandSeparator />}
						<CommandGroup heading={g.name}>
							{g.options.map((o) => (
								<CommandItem
									key={o.key}
									value={o.key}
									keywords={[o.text]}
									data-checked={sel.includes(o.key.toLowerCase())}
									className={cn('text-[13px]', o.className)}
									onSelect={() => onSelect(o.key)}
								>
									{o.icon}
									<span className="truncate">{o.text}</span>
								</CommandItem>
							))}
						</CommandGroup>
					</div>
				))}
				{onCreate && q && !exact && (
					<CommandGroup forceMount>
						<CommandItem
							value={`__create ${q}`}
							forceMount
							className="text-[13px]"
							onSelect={() => {
								onCreate(q);
								setQuery('');
							}}
						>
							<HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} />
							{createLabel} “{q}”
						</CommandItem>
					</CommandGroup>
				)}
			</CommandList>
		</Command>
	);
}
