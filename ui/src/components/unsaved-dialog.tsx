import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle
} from '@/components/ui/alert-dialog';
import { usePendingLeave } from '@/lib/unsaved';

/** The single "leave with unsaved changes?" dialog, driven by useUnsavedGuard. Mounted once in App. */
export function UnsavedDialog() {
	const { current, answer } = usePendingLeave();
	return (
		<AlertDialog open={!!current} onOpenChange={(open) => !open && answer(false)}>
			<AlertDialogContent size="sm">
				<AlertDialogHeader>
					<AlertDialogTitle>Leave this page?</AlertDialogTitle>
					<AlertDialogDescription>{current?.message}</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>Stay</AlertDialogCancel>
					<AlertDialogAction variant="destructive" onClick={() => answer(true)}>
						Leave
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
