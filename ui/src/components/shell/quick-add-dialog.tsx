import { useRef, useState } from 'react';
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
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { QuickAdd } from '@/components/quick-add';
import { useIsMobile } from '@/hooks/use-mobile';

/**
 * Quick add in a popup (`n`, the mobile + button, `?new=1`, palette "New issue"): a dialog,
 * or a bottom sheet on phones. Closing with text typed asks first.
 */
export function QuickAddDialog({
	open,
	onOpenChange,
	inbox
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	inbox: boolean;
}) {
	const isMobile = useIsMobile();
	const box = useRef<HTMLDivElement>(null);
	const [confirming, setConfirming] = useState(false);

	function change(next: boolean) {
		if (!next && box.current?.querySelector('textarea')?.value.trim()) {
			setConfirming(true);
			return;
		}
		onOpenChange(next);
	}

	const content = (
		<div ref={box}>
			<QuickAdd inbox={inbox} autoFocus onCreated={() => onOpenChange(false)} />
		</div>
	);

	return (
		<>
			{isMobile ? (
				<Drawer open={open} onOpenChange={change} showSwipeHandle>
					<DrawerContent>
						<DrawerHeader>
							<DrawerTitle>Quick add</DrawerTitle>
							<DrawerDescription className="sr-only">Type one issue per line.</DrawerDescription>
						</DrawerHeader>
						<div className="overflow-y-auto p-4">{content}</div>
					</DrawerContent>
				</Drawer>
			) : (
				<Dialog open={open} onOpenChange={change}>
					<DialogContent className="top-[min(15vh,6rem)] translate-y-0 sm:max-w-2xl">
						<DialogHeader>
							<DialogTitle>Quick add</DialogTitle>
							<DialogDescription className="sr-only">Type one issue per line.</DialogDescription>
						</DialogHeader>
						{content}
					</DialogContent>
				</Dialog>
			)}
			<AlertDialog open={confirming} onOpenChange={setConfirming}>
				<AlertDialogContent size="sm">
					<AlertDialogHeader>
						<AlertDialogTitle>Discard quick add?</AlertDialogTitle>
						<AlertDialogDescription>What you typed hasn’t been added yet.</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Keep editing</AlertDialogCancel>
						<AlertDialogAction
							variant="destructive"
							onClick={() => {
								setConfirming(false);
								onOpenChange(false);
							}}
						>
							Discard
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}
