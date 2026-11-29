import type { ReactElement, ReactNode } from 'react';
import {
	AlertDialog,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger
} from '@/components/ui/alert-dialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

/** Destructive action behind an alert dialog. `trigger` is the element that opens it; `tooltip` labels it. */
export function Confirm({
	trigger,
	tooltip,
	title,
	description,
	action = 'Delete',
	onConfirm
}: {
	trigger: ReactElement;
	tooltip?: ReactNode;
	title: ReactNode;
	description?: ReactNode;
	action?: string;
	onConfirm: () => unknown;
}) {
	return (
		<AlertDialog>
			{tooltip ? (
				<Tooltip>
					<TooltipTrigger render={<AlertDialogTrigger render={trigger} />} />
					<TooltipContent>{tooltip}</TooltipContent>
				</Tooltip>
			) : (
				<AlertDialogTrigger render={trigger} />
			)}
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>{title}</AlertDialogTitle>
					{description && <AlertDialogDescription>{description}</AlertDialogDescription>}
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>Cancel</AlertDialogCancel>
					<AlertDialogCancel
						variant="destructive"
						onClick={() => {
							Promise.resolve(onConfirm()).catch(() => {
								// api() already toasted the error
							});
						}}
					>
						{action}
					</AlertDialogCancel>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
