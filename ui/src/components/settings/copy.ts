import { toast } from 'sonner';

/** Copies to the clipboard with a toast. */
export function copy(text: string, message = 'Copied') {
	navigator.clipboard?.writeText(text).then(
		() => toast.success(message),
		() => {}
	);
}
