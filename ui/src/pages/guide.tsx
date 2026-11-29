import { useEffect, type ReactNode } from 'react';
import { Link } from 'react-router';
import { toast } from 'sonner';
import { HugeiconsIcon } from '@hugeicons/react';
import { Copy01Icon } from '@hugeicons/core-free-icons';
import { RocketIcon } from '@primer/octicons-react';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { Separator } from '@/components/ui/separator';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

const SECTIONS = [
	{ id: 'rule', title: 'The one rule' },
	{ id: 'map', title: 'Map your work' },
	{ id: 'size', title: 'Size' },
	{ id: 'break-down', title: 'Break a module down' },
	{ id: 'subtasks', title: 'Sub-issues' },
	{ id: 'day', title: 'Your day' },
	{ id: 'board', title: 'The board' },
	{ id: 'week', title: 'Your week' },
	{ id: 'cycles', title: 'Why no cycles' }
];

const CAPTURE_EXAMPLE = `Clone repo into temp dir on push webhook
Run npm install && npm run build in a Docker container
Save build output to storage
Mark deployment as ready / failed
Logs page with auto-scroll
  - empty state
  - error state
  - copy button`;

const QUICK_ADD_EXAMPLE = `task: Clone repo into temp dir on push webhook ^deployments-v1 ~s
task: Run build in Docker container ^deployments-v1 ~m
feat: Stream build logs over SSE ^deployments-v1 ~s
feat: Logs page with auto-scroll ^deployments-v1 ~s`;

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
	return (
		<section id={id} className="scroll-mt-16">
			<h2 className="mb-3 text-base font-semibold">{title}</h2>
			<div className="flex flex-col gap-3 text-sm leading-relaxed text-foreground/90">{children}</div>
		</section>
	);
}

function Code({ children }: { children: string }) {
	return (
		<div className="group relative">
			<pre className="overflow-x-auto rounded-lg border bg-muted/50 p-3 font-mono text-xs leading-relaxed">
				{children}
			</pre>
			<Button
				variant="ghost"
				size="icon-xs"
				aria-label="Copy"
				className="absolute top-1.5 right-1.5 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
				onClick={() => void navigator.clipboard.writeText(children).then(() => toast.success('Copied'))}
			>
				<HugeiconsIcon icon={Copy01Icon} strokeWidth={2} />
			</Button>
		</div>
	);
}

function A({ to, children }: { to: string; children: ReactNode }) {
	return (
		<Link
			to={to}
			className="font-medium underline decoration-muted-foreground/40 underline-offset-2 hover:decoration-foreground"
		>
			{children}
		</Link>
	);
}

/** How to use this tracker to actually ship, alone. Static content; no data. */
export default function GuidePage() {
	useEffect(() => {
		document.title = 'Shipping guide · Bugs';
	}, []);

	return (
		<div className="mx-auto max-w-2xl pb-16">
			<div className="mb-5">
				<h1 className="flex items-center gap-1.5 text-lg font-semibold">
					<RocketIcon className="size-5 text-muted-foreground" />
					Shipping guide
				</h1>
				<p className="mt-1 text-sm text-muted-foreground">
					How to use this tracker so things close every day, not how to click buttons.
				</p>
				<nav aria-label="On this page" className="mt-3 flex flex-wrap gap-1.5">
					{SECTIONS.map((s) => (
						<Badge key={s.id} variant="outline" render={<a href={`#${s.id}`} />} className="font-normal">
							{s.title}
						</Badge>
					))}
				</nav>
			</div>

			<div className="flex flex-col gap-10">
				<Section id="rule" title="The one rule">
					<p>
						A big module isn't an issue. "Deployments" as one feature can't close for weeks, so you never get
						the finish signal and the list feels permanently open.
					</p>
					<Alert>
						<RocketIcon />
						<AlertTitle>
							A module is a milestone. An issue is something you can close in one sitting.
						</AlertTitle>
						<AlertDescription>
							A few hours, a day at most. If you can't close it today, split it.
						</AlertDescription>
					</Alert>
				</Section>

				<Section id="map" title="Map your work onto the app">
					<Table>
						<TableHeader>
							<TableRow>
								<TableHead>You think</TableHead>
								<TableHead>In the app</TableHead>
								<TableHead>Lives for</TableHead>
								<TableHead className="max-sm:hidden">Example</TableHead>
							</TableRow>
						</TableHeader>
						<TableBody>
							<TableRow>
								<TableCell>Big module</TableCell>
								<TableCell className="font-medium">
									<A to="/milestones">Milestone</A>
								</TableCell>
								<TableCell>1–3 weeks</TableCell>
								<TableCell className="text-muted-foreground max-sm:hidden">Deployments v1</TableCell>
							</TableRow>
							<TableRow>
								<TableCell>Part of the module</TableCell>
								<TableCell className="font-medium">Hill chart piece</TableCell>
								<TableCell>days</TableCell>
								<TableCell className="text-muted-foreground max-sm:hidden">Build pipeline</TableCell>
							</TableRow>
							<TableRow>
								<TableCell>A step you finish today</TableCell>
								<TableCell className="font-medium">Issue</TableCell>
								<TableCell>hours</TableCell>
								<TableCell className="text-muted-foreground max-sm:hidden">
									Stream build logs over SSE
								</TableCell>
							</TableRow>
							<TableRow>
								<TableCell>Checklist inside a step</TableCell>
								<TableCell className="font-medium">Sub-issue</TableCell>
								<TableCell>minutes</TableCell>
								<TableCell className="text-muted-foreground max-sm:hidden">Handle reconnect</TableCell>
							</TableRow>
						</TableBody>
					</Table>
					<p>
						The issue list then holds only small things that close every day. You feel the module's progress
						in the milestone's "12/20 closed" and its hill chart, not in one issue that never moves.
					</p>
					<p className="text-muted-foreground">
						Types: <strong className="text-foreground">feature</strong> is a slice a user can see,{' '}
						<strong className="text-foreground">task</strong> is work they never see (setup, refactor, infra),{' '}
						<strong className="text-foreground">improvement</strong> makes something existing better,{' '}
						<strong className="text-foreground">bug</strong> is broken. Don't agonise over type; size matters
						far more.
					</p>
				</Section>

				<Section id="size" title="Size: nothing bigger than M">
					<ul className="flex flex-col gap-1.5">
						<li>
							<Badge variant="secondary">XS</Badge> under an hour
						</li>
						<li>
							<Badge variant="secondary">S</Badge> about half a day
						</li>
						<li>
							<Badge variant="secondary">M</Badge> about a day
						</li>
						<li>
							<Badge variant="outline" className="line-through">
								L / XL
							</Badge>{' '}
							not allowed. If your gut says "this is big", that's the signal to split it.
						</li>
					</ul>
				</Section>

				<Section id="break-down" title="Break a module down">
					<p>
						<strong>1. Write what "v1 done" means in one sentence.</strong> "I can push a Next.js repo, see it
						build live, and open a URL." That sentence is the milestone; everything not needed for it goes to
						later.
					</p>
					<p>
						<strong>2. Find 3–6 pieces.</strong> They become the hill chart dots: Git connect · Build pipeline
						· Logs UI · Deploy URL · Deployment list.
					</p>
					<p>
						<strong>3. Slice each piece into closable steps,</strong> each starting with a verb. The thinnest
						end-to-end path comes first (ugly is fine); polish comes after.
					</p>
					<p>
						<strong>4. Paste them in one go.</strong> In <A to="/capture">Capture</A> (<Kbd>M</Kbd>), set the
						app, milestone and type, and paste. Each line becomes an issue; indented bullets become its
						sub-issues.
					</p>
					<Code>{CAPTURE_EXAMPLE}</Code>
					<p>
						Or use quick add (<Kbd>c</Kbd> on the list), one issue per line. <code>^deployments-v1</code> sets
						the milestone of the issue's app and creates it there if it's new (each app has its own milestones,
						so every project can have an "auth"), <code>~s</code> sets the size, <code>feat:</code> /{' '}
						<code>task:</code> the type.
					</p>
					<p>
						On the milestone page, write the "done when" sentence, add the pieces to the Hill Chart, and give each
						issue its piece. Each piece then shows "3/5 closed" next to where you put its dot. When you finish the
						milestone, any open issues move to the next one ("v2") instead of hiding in a finished milestone.
					</p>
					<Code>{QUICK_ADD_EXAMPLE}</Code>
					<p className="text-muted-foreground">
						One scary "Deployments" issue becomes about 15 small, closable ones under one finish line. Then
						close or delete the old big issue.
					</p>
				</Section>

				<Section id="subtasks" title="Sub-issues or separate issues?">
					<ul className="flex list-disc flex-col gap-1.5 pl-5">
						<li>
							<strong>Separate issues under a milestone</strong> are the default: each one is a real step
							you'd pick for Today.
						</li>
						<li>
							<strong>Sub-issues</strong> only for a short checklist inside one step ("Logs page" → empty
							state, error state, copy button). If a sub-issue would take a day, it should be an issue.
						</li>
						<li>
							<strong>Never</strong> make the module itself a parent issue with everything underneath. That's
							the never-closing issue again, with extra steps.
						</li>
					</ul>
				</Section>

				<Section id="day" title="Your day">
					<ul className="flex flex-col gap-2">
						<li>
							<strong>Morning:</strong> open the milestone and star the next 1–3 steps for Today (<Kbd>*</Kbd>{' '}
							on an issue). Prefer pieces still uphill on the hill chart: the risky unknowns.
						</li>
						<li>
							<strong>During the day:</strong> work from the <A to="/dashboard">Dashboard</A> and the list.
							Close 2–4 issues; each close is a visible win.
						</li>
						<li>
							<strong>New work mid-way</strong> (you'll find it constantly): <Kbd>c</Kbd>, add{' '}
							<code>^milestone</code>, keep going. Later decide: needed for v1, or move it on with{' '}
							<Kbd>m</Kbd>.
						</li>
						<li>
							<strong>Evening:</strong> the milestone says "9/15 closed" and a dot moved downhill. That's the
							progress you used to feel only in your head.
						</li>
					</ul>
					<Alert>
						<AlertTitle>The two questions that keep you shipping</AlertTitle>
						<AlertDescription>
							<ol className="list-decimal pl-5">
								<li>Can I close this today? If not, split it.</li>
								<li>
									Is this needed for the v1 sentence? If not, move it to the next milestone. Cutting scope is
									shipping.
								</li>
							</ol>
						</AlertDescription>
					</Alert>
				</Section>

				<Section id="board" title="The board is a mirror, not where you work">
					<p>
						Alone, dragging cards ships nothing, and 40 cards across five columns is the "everything feels
						open" feeling again. Work from Today and the list; open the board to <em>see</em>:
					</p>
					<ul className="flex list-disc flex-col gap-1.5 pl-5">
						<li>
							<strong>One milestone as a board</strong> (<Kbd>f</Kbd> → Milestone, then Board) to watch the
							Done column fill up at the end of a good day.
						</li>
						<li>
							<strong>Friday honesty check:</strong> more than 3 cards in In Progress means you're starting
							more than finishing. Drag the ones you're not touching back to Open.
						</li>
						<li>
							<strong>Planning:</strong> after pasting steps, one huge card among small ones means split it.
						</li>
					</ul>
					<p className="text-muted-foreground">
						Fewer statuses make a calmer board. Solo, "Testing" is usually part of In Progress, and Won't Fix
						can be a hidden column (<code>···</code> → Hide column). Statuses live in{' '}
						<A to="/settings">Settings</A>.
					</p>
				</Section>

				<Section id="week" title="Your week">
					<ul className="flex flex-col gap-1.5">
						<li>
							<strong>Daily:</strong> Dashboard → Today (1–3 issues) → list. No board.
						</li>
						<li>
							<strong>End of a good day:</strong> optionally, the milestone board.
						</li>
						<li>
							<strong>Friday:</strong> two minutes on the full board, then <A to="/done">Done</A> to see what
							shipped this week.
						</li>
					</ul>
				</Section>

				<Section id="cycles" title="Why there are no cycles">
					<p>
						Cycles mostly coordinate a team: shared sprint dates and velocity across people. Alone you'd
						mostly get the ritual. The useful parts are already here: <strong>Today</strong> for "what now",{' '}
						<strong>milestones</strong> with due dates for timeboxing, <strong>Done</strong> for "what did I
						ship", <strong>repeat</strong> for chores. If you start abusing Today or milestones as weekly
						lists, that's the signal a "This week" list is worth adding.
					</p>
				</Section>

				<Separator />
				<p className="text-sm text-muted-foreground">
					Start now: take the module that's been open for weeks, write its one v1 sentence, break it into
					steps in <A to="/capture">Capture</A>, and close the old big issue.
				</p>
			</div>
		</div>
	);
}
