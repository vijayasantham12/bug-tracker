import { useRef } from 'react';
import { Input } from '@/components/ui/input';
import { useAutocomplete } from '@/components/issues/autocomplete';
import { cn } from '@/lib/utils';
import type { App } from '@/lib/types';

/**
 * Milestone name field that also takes the app like quick add: "Auth @matchouse".
 * `@` suggests apps (Tab or Enter picks one); parse the text with parseMilestoneInput.
 */
export function MilestoneNameInput({
	value,
	onChange,
	apps,
	className,
	ref: outerRef,
	...props
}: {
	value: string;
	onChange: (text: string) => void;
	apps: App[];
	className?: string;
} & Omit<React.ComponentProps<'input'>, 'value' | 'onChange'>) {
	const ref = useRef<HTMLInputElement>(null);
	const ac = useAutocomplete({
		inputRef: ref,
		text: value,
		setText: onChange,
		apps: apps.filter((a) => !a.archived).map((a) => a.name),
		milestones: [],
		enterAccepts: true
	});
	return (
		<div className={cn('relative', className)}>
			<Input
				{...props}
				ref={(el) => {
					ref.current = el;
					if (typeof outerRef === 'function') outerRef(el);
					else if (outerRef) outerRef.current = el;
				}}
				value={value}
				// milestone names are up to 40 characters; leave room for the @app token
				maxLength={80}
				onChange={(e) => {
					onChange(e.target.value);
					ac.update();
				}}
				onKeyDown={(e) => {
					if (ac.onKeyDown(e)) return;
					props.onKeyDown?.(e);
				}}
				onKeyUp={ac.update}
				onClick={ac.update}
				onFocus={ac.update}
				onBlur={ac.onBlur}
			/>
			{ac.element && (
				<div className="absolute top-full left-0 z-50 mt-1 w-full min-w-56 overflow-hidden rounded-lg border bg-popover shadow-md [&_[data-slot=command]]:border-t-0">
					{ac.element}
				</div>
			)}
		</div>
	);
}
