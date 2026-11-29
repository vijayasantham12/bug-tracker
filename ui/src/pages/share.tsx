import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Field, FieldGroup, FieldLabel } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Spinner } from '@/components/ui/spinner';
import { Textarea } from '@/components/ui/textarea';
import { useBootstrap } from '@/hooks/use-bootstrap';
import { api } from '@/lib/api';
import { CREATED_KEYS } from '@/lib/optimistic';
import { shareToIssue } from '@/lib/share';
import { TYPES, TYPE_LABEL, type IssueType } from '@/lib/types';
import { useUnsavedGuard } from '@/lib/unsaved';

const NONE = '*';

/**
 * New issue from something shared to the app: `/share?title=&text=&url=` (manifest share_target
 * with method GET). First line / page title becomes the title, the rest the description.
 */
export default function SharePage() {
	const boot = useBootstrap();
	const navigate = useNavigate();
	const [params] = useSearchParams();
	const [initial] = useState(() =>
		shareToIssue({ title: params.get('title') ?? '', text: params.get('text') ?? '', url: params.get('url') ?? '' })
	);
	const [title, setTitle] = useState(initial.title);
	const [description, setDescription] = useState(initial.description);
	const [app, setApp] = useState('');
	const [type, setType] = useState<IssueType>('bug');
	const [busy, setBusy] = useState(false);
	const [done, setDone] = useState(false);

	useEffect(() => {
		document.title = 'New issue from share · Bugs';
	}, []);

	useUnsavedGuard(!done && (!!title.trim() || !!description.trim()), 'Discard this shared issue?');

	const appItems = [
		{ value: NONE, label: 'Inbox (no app)' },
		...boot.apps.filter((a) => !a.archived).map((a) => ({ value: a.name, label: a.name }))
	];
	const typeItems = TYPES.map((t) => ({ value: t, label: TYPE_LABEL[t] }));

	async function add(e: React.FormEvent) {
		e.preventDefault();
		if (!title.trim() || busy) return;
		setBusy(true);
		try {
			const { ids } = await api<{ ids: number[] }>(
				'POST',
				'/api/issues',
				{
					items: [{ title: title.trim(), description, apps: app ? [app] : [], type }]
				},
				{ invalidate: CREATED_KEYS }
			);
			setDone(true);
			toast.success(`Added #${ids[0]}`);
			// let the guard see `done` before leaving
			setTimeout(() => navigate(`/issues/${ids[0]}`, { replace: true }));
		} catch {
			// api() showed the error; keep the form so nothing is lost
			setBusy(false);
		}
	}

	function discard() {
		setDone(true);
		setTimeout(() => navigate('/', { replace: true }));
	}

	return (
		<div className="mx-auto max-w-xl">
			<h1 className="mb-3 text-lg font-semibold max-md:hidden">New issue from share</h1>
			<form onSubmit={add}>
				<FieldGroup className="gap-4">
					<Field>
						<FieldLabel htmlFor="share-title">Title</FieldLabel>
						<Input
							id="share-title"
							value={title}
							onChange={(e) => setTitle(e.target.value)}
							required
							maxLength={200}
							enterKeyHint="next"
							autoFocus
						/>
					</Field>
					<Field>
						<FieldLabel htmlFor="share-description">Description</FieldLabel>
						<Textarea
							id="share-description"
							rows={5}
							className="min-h-28"
							value={description}
							onChange={(e) => setDescription(e.target.value)}
						/>
					</Field>
					<div className="flex gap-2">
						<Field className="min-w-0 flex-1">
							<FieldLabel>App</FieldLabel>
							<Select items={appItems} value={app || NONE} onValueChange={(v) => setApp(!v || v === NONE ? '' : String(v))}>
								<SelectTrigger className="w-full" aria-label="App">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{appItems.map((a) => (
										<SelectItem key={a.value} value={a.value}>
											{a.label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</Field>
						<Field className="min-w-0 flex-1">
							<FieldLabel>Type</FieldLabel>
							<Select items={typeItems} value={type} onValueChange={(v) => v && setType(v as IssueType)}>
								<SelectTrigger className="w-full" aria-label="Type">
									<SelectValue />
								</SelectTrigger>
								<SelectContent>
									{typeItems.map((t) => (
										<SelectItem key={t.value} value={t.value}>
											{t.label}
										</SelectItem>
									))}
								</SelectContent>
							</Select>
						</Field>
					</div>
					<div className="flex gap-2 pt-1">
						<Button type="button" variant="outline" className="flex-1" onClick={discard}>
							Discard
						</Button>
						<Button type="submit" className="flex-1" disabled={!title.trim() || busy}>
							{busy && <Spinner />}
							{busy ? 'Adding…' : 'Add issue'}
						</Button>
					</div>
				</FieldGroup>
			</form>
		</div>
	);
}
