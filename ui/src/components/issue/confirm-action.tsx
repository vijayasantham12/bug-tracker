import { useState, type ReactElement, type ReactNode } from 'react';
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger
} from '@/components/ui/alert-dialog';

/** A trigger that asks before running a destructive action. */
export function ConfirmAction({
	trigger,
	children,
	title,
	description,
	action = 'Delete',
	onConfirm,
	open: controlledOpen,
	onOpenChange
}: {
	trigger?: ReactElement;
	/** content of the trigger */
	children?: ReactNode;
	title: ReactNode;
	description?: ReactNode;
	action?: string;
	onConfirm: () => void;
	open?: boolean;
	onOpenChange?: (open: boolean) => void;
}) {
	const [ownOpen, setOwnOpen] = useState(false);
	const open = controlledOpen ?? ownOpen;
	const setOpen = onOpenChange ?? setOwnOpen;
	return (
		<AlertDialog open={open} onOpenChange={setOpen}>
			{trigger && <AlertDialogTrigger render={trigger}>{children}</AlertDialogTrigger>}
			<AlertDialogContent size="sm">
				<AlertDialogHeader>
					<AlertDialogTitle>{title}</AlertDialogTitle>
					{description && <AlertDialogDescription>{description}</AlertDialogDescription>}
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>Cancel</AlertDialogCancel>
					<AlertDialogAction
						variant="destructive"
						onClick={() => {
							setOpen(false);
							onConfirm();
						}}
					>
						{action}
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
