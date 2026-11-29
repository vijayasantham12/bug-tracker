import { HugeiconsIcon } from '@hugeicons/react';
import { IssueClosedIcon, IssueOpenedIcon, IssueRelatesToIcon } from '@primer/octicons-react';
import { Cancel01Icon } from '@hugeicons/core-free-icons';
import { Button } from '@/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { IssueRef } from '@/components/issue-ref';
import { deleteLink, deleteRelation } from '@/lib/optimistic';
import { cn } from '@/lib/utils';
import { RELATION_KINDS, type IssueLink, type Relation, type RelationKind } from '@/lib/types';
import { RelationIcon } from './relation-icon';

const relationLabel = (kind: RelationKind) => RELATION_KINDS.find((k) => k.value === kind)?.label ?? kind;

function linkText(url: string) {
	try {
		const u = new URL(url);
		return (u.host + u.pathname).replace(/\/$/, '');
	} catch {
		return url;
	}
}

function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						variant="ghost"
						size="icon-xs"
						className="ml-auto shrink-0 text-muted-foreground opacity-0 group-hover:opacity-100 hover:text-destructive focus-visible:opacity-100"
						aria-label={label}
						onClick={onClick}
					/>
				}
			>
				<HugeiconsIcon icon={Cancel01Icon} strokeWidth={2} />
			</TooltipTrigger>
			<TooltipContent>{label}</TooltipContent>
		</Tooltip>
	);
}

/** Links and related issues: one compact list, the left column says what each row is. */
export function LinksAndRelations({
	issueId,
	links,
	relations
}: {
	issueId: number;
	links: IssueLink[];
	relations: Relation[];
}) {
	if (!links.length && !relations.length) return null;
	const ignore = () => {};
	return (
		<div className="mt-4">
			<h2 className="mb-1.5 flex items-center gap-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">
				<IssueRelatesToIcon className="size-3.5" aria-hidden />
				Links & related · {links.length + relations.length}
			</h2>
			<ul className="space-y-0.5 text-sm">
				{links.map((l) => (
					<li key={`l${l.id}`} className="group flex items-center gap-2">
						<span className="flex w-24 shrink-0 items-center gap-1 text-xs text-muted-foreground">
							<RelationIcon kind="link" />
							link
						</span>
						<Tooltip>
							<TooltipTrigger
								render={
									<a
										href={l.url}
										target="_blank"
										rel="noopener noreferrer"
										className="min-w-0 truncate text-blue-600 hover:underline dark:text-blue-400"
									/>
								}
							>
								{l.title || linkText(l.url)}
							</TooltipTrigger>
							<TooltipContent className="break-all">{l.url}</TooltipContent>
						</Tooltip>
						{l.title && <span className="hidden truncate text-xs text-muted-foreground sm:inline">{linkText(l.url)}</span>}
						<RemoveButton
							label="Remove link"
							// a just-added link (negative id) exists only locally until the refetch
							onClick={() => l.id > 0 && deleteLink(issueId, l.id).catch(ignore)}
						/>
					</li>
				))}
				{relations.map((r) => (
					<li key={`r${r.id}`} className="group flex items-center gap-2">
						<span
							className={cn(
								'flex w-24 shrink-0 items-center gap-1 text-xs',
								r.kind === 'blocked_by' && !r.otherClosed ? 'text-red-500' : 'text-muted-foreground'
							)}
						>
							<RelationIcon kind={r.kind} />
							{relationLabel(r.kind)}
						</span>
						<IssueRef
							id={r.otherId}
							className={cn(
								'flex min-w-0 items-center gap-1 font-normal',
								r.otherClosed && 'text-muted-foreground line-through decoration-muted-foreground/40'
							)}
						>
							{r.otherClosed ? (
								<IssueClosedIcon
									className="size-3.5 shrink-0 text-purple-600 dark:text-purple-400"
									aria-label="Closed"
								/>
							) : (
								<IssueOpenedIcon
									className="size-3.5 shrink-0 text-green-600 dark:text-green-400"
									aria-label="Open"
								/>
							)}
							<span className="text-xs text-muted-foreground">#{r.otherId}</span>
							<span className="truncate">{r.otherTitle}</span>
						</IssueRef>
						<RemoveButton
							label="Remove"
							onClick={() => deleteRelation(issueId, r).catch(ignore)}
						/>
					</li>
				))}
			</ul>
		</div>
	);
}
