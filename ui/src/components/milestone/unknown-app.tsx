/** Inline note under a milestone name whose @app matches no app (or several). */
export function UnknownApp({ name }: { name: string | undefined }) {
	if (name === undefined) return null;
	return (
		<p className="w-full text-xs text-destructive" role="alert">
			No single app matches “@{name}”. Keep typing, or pick the app from the list.
		</p>
	);
}
