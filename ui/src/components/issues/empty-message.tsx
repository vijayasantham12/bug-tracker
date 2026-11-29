import { Link } from 'react-router';
import { HugeiconsIcon } from '@hugeicons/react';
import { FilterRemoveIcon, InboxIcon, IssueOpenedIcon, SearchIcon } from '@primer/octicons-react';
import { ArrowLeft01Icon, PlusSignIcon } from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Kbd } from '@/components/ui/kbd';

/** Why the list is empty: past the last page, clear Inbox, no matches, or no issues at all — with a way out. */
export function EmptyMessage({
	total,
	page,
	pages,
	pageUrl,
	inboxOnly,
	isFiltered,
	onClearFilters,
	onCreate
}: {
	total: number;
	page: number;
	pages: number;
	pageUrl: (n: number) => string;
	inboxOnly: boolean;
	isFiltered: boolean;
	onClearFilters: () => void;
	/** focuses quick add (desktop only; phones use the shell's + tab) */
	onCreate: () => void;
}) {
	const create = (
		<Button size="xs" variant="outline" className="max-md:hidden" onClick={onCreate}>
			<HugeiconsIcon icon={PlusSignIcon} strokeWidth={2} data-icon="inline-start" />
			New issue
			<Kbd>c</Kbd>
		</Button>
	);

	let Glyph = SearchIcon;
	let title: string;
	let body: React.ReactNode = null;
	let actions: React.ReactNode = null;
	if (total) {
		title = `Page ${page} is past the end`;
		body = `There are only ${pages} page${pages === 1 ? '' : 's'} of issues.`;
		actions = (
			<Button size="xs" variant="ghost" render={<Link to={pageUrl(pages)} />} nativeButton={false}>
				<HugeiconsIcon icon={ArrowLeft01Icon} strokeWidth={2} data-icon="inline-start" />
				Go to page {pages}
			</Button>
		);
	} else if (inboxOnly) {
		Glyph = InboxIcon;
		title = 'Inbox is clear';
		body = 'Capture an idea whenever you need to.';
		actions = create;
	} else if (isFiltered) {
		Glyph = FilterRemoveIcon;
		title = 'No issues match these filters';
		body = 'Try a different search, or clear the filters to see everything.';
		actions = (
			<>
				<Button size="xs" variant="ghost" onClick={onClearFilters}>
					<FilterRemoveIcon data-icon="inline-start" />
					Clear filters
				</Button>
				{create}
			</>
		);
	} else {
		Glyph = IssueOpenedIcon;
		title = 'No issues yet';
		body = (
			<>
				Add one with quick add (press <Kbd>n</Kbd>, or + on a phone).
			</>
		);
		actions = create;
	}
	return (
		<Empty className="gap-4 py-16">
			<EmptyHeader className="gap-1.5">
				<EmptyMedia variant="icon" className="bg-transparent text-muted-foreground">
					<Glyph />
				</EmptyMedia>
				<EmptyTitle className="text-sm font-medium">{title}</EmptyTitle>
				{body && <EmptyDescription className="text-[13px]">{body}</EmptyDescription>}
			</EmptyHeader>
			{actions && <EmptyContent className="flex-row flex-wrap justify-center">{actions}</EmptyContent>}
		</Empty>
	);
}
