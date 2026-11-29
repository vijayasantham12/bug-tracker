import { useEffect, useRef } from 'react';
import { Input } from '@/components/ui/input';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { cn } from '@/lib/utils';

/**
 * Text input that commits on blur or Enter (like a native `change` event) and resets on Escape.
 * `onCommit` gets the input element so it can rewrite or restore the shown text.
 */
export function CommitInput({
	value,
	onCommit,
	rewrite,
	className,
	...props
}: Omit<React.ComponentProps<'input'>, 'value' | 'defaultValue' | 'onChange'> & {
	value: string;
	onCommit: (next: string, input: HTMLInputElement) => void;
	/** rewrite the text while typing */
	rewrite?: (text: string) => string;
}) {
	const ref = useRef<HTMLInputElement>(null);
	useEffect(() => {
		if (ref.current && document.activeElement !== ref.current) ref.current.value = value;
	}, [value]);
	const commit = () => {
		const el = ref.current;
		if (el && el.value !== value) onCommit(el.value, el);
	};
	return (
		<Input
			ref={ref}
			defaultValue={value}
			className={cn('h-7', className)}
			onChange={rewrite ? (e) => (e.currentTarget.value = rewrite(e.currentTarget.value)) : undefined}
			onBlur={commit}
			onKeyDown={(e) => {
				if (e.key === 'Enter') {
					e.preventDefault();
					commit();
				} else if (e.key === 'Escape' && ref.current) {
					ref.current.value = value;
					ref.current.blur();
				}
			}}
			{...props}
		/>
	);
}

/** Native color well (as an shadcn Input) that reports only the final pick, not every drag step. */
export function ColorInput({
	value,
	onCommit,
	label
}: {
	value: string;
	onCommit: (color: string) => void;
	label: string;
}) {
	const ref = useRef<HTMLInputElement>(null);
	const latest = useRef(onCommit);
	useEffect(() => {
		latest.current = onCommit;
	});
	useEffect(() => {
		const el = ref.current;
		if (!el) return;
		const onChange = () => latest.current(el.value);
		el.addEventListener('change', onChange);
		return () => el.removeEventListener('change', onChange);
	}, []);
	useEffect(() => {
		if (ref.current) ref.current.value = value;
	}, [value]);
	return (
		<Input
			ref={ref}
			type="color"
			defaultValue={value}
			aria-label={label}
			className="h-7 w-9 cursor-pointer p-0.5"
		/>
	);
}

/** Tooltip for an icon-only button (keep its aria-label). */
export function IconTip({ tip, children }: { tip: React.ReactNode; children: React.ReactElement }) {
	return (
		<Tooltip>
			<TooltipTrigger render={children} />
			<TooltipContent>{tip}</TooltipContent>
		</Tooltip>
	);
}
