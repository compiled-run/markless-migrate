import { computed } from '@markless/core';
import { Link } from '@markless/router';
import type { ConsoleView } from '../server/pages/console.ts';
import { sendEvents, sendIdentity, sendRevenue } from '../lib/test-events.ts';
import { button, card } from '../lib/ui.ts';
import { BarChart } from './charts/bar-chart.tsrx';
import { PageHeader } from './page.tsrx';
import { TrafficChart } from './website/traffic-chart.tsrx';

const HEAD = 'font-semibold tracking-tight text-2xl';
const PRESS = button('primary');

/** Links, elements and calls that make the tracker send something, over charts of what came in. */
export function TestConsole({ view }: { view: ConsoleView }) @{
	const first = computed(() => view.first as '/websites');
	const second = computed(() => view.second as '/websites');
	<div class="flex flex-col">
		<PageHeader title="Test console"><div class="flex flex-col">{view.name}</div></PageHeader>
		<div class="flex flex-col gap-6 py-6">
			<script async src="/script.js" data-website-id={view.websiteId} data-cache="true" data-performance="true"></script>
			<script async src="/recorder.js" data-website-id={view.websiteId}></script>
			<div class={card}>
				<div class="grid gap-[var(--zen-gap)]" style="grid-template-columns:1fr 1fr 1fr">
					<div class="flex flex-col gap-[var(--zen-gap)]">
						<h2 class={HEAD}>Page links</h2>
						<div><Link href={first}>page one</Link></div>
						<div><Link href={second}>page two</Link></div>
						<div><a href="https://www.google.com" data-umami-event="external-link-direct">external link (direct)</a></div>
						<div><a href="https://www.google.com" data-umami-event="external-link-tab" target="_blank" rel="noreferrer">external link (tab)</a></div>
					</div>
					<div class="flex flex-col gap-[var(--zen-gap)]">
						<h2 class={HEAD}>Click events</h2>
						<button type="button" class={PRESS} id="send-event-button" data-umami-event="button-click">Send event</button>
						<button type="button" class={PRESS} id="send-event-data-button" data-umami-event="button-click" data-umami-event-name="bob" data-umami-event-id="123">Send event with data</button>
						<button type="button" class={PRESS} id="generate-revenue-button" data-umami-event="checkout-cart" data-umami-event-revenue={view.revenue} data-umami-event-currency="USD">Generate revenue data</button>
						<button type="button" class={PRESS} id="button-with-div-button" data-umami-event="button-click" data-umami-event-name="bob" data-umami-event-id="123"><div>Button with div</div></button>
						<div data-umami-event="div-click">DIV with attribute</div>
						<div data-umami-event="div-click-one"><div data-umami-event="div-click-two"><div data-umami-event="div-click-three">Nested DIV</div></div></div>
					</div>
					<div class="flex flex-col gap-[var(--zen-gap)]">
						<h2 class={HEAD}>Javascript events</h2>
						<button type="button" class={PRESS} onClick={() => sendEvents()}>Run script</button>
						<button type="button" class={PRESS} onClick={() => sendIdentity()}>Run identify</button>
						<button type="button" class={PRESS} onClick={() => sendRevenue()}>Revenue script</button>
					</div>
				</div>
			</div>
			<h2 class={HEAD}>Pageviews</h2>
			<TrafficChart chart={view.views} onNotes={() => undefined} />
			<h2 class={HEAD}>Events</h2>
			<div class={card}><BarChart chart={view.events} /></div>
		</div>
	</div>
}
