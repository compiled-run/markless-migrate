// /console/:websiteId: the tracker's own proving ground, there only with ENABLE_TEST_CONSOLE.
import { GET as pageviewsRoute } from '@/app/api/websites/[websiteId]/pageviews/route';
import { NO_CHART } from '../../lib/empty.ts';
import { chartOf } from '../charts.ts';
import { sectionOf } from '../section.ts';
import { eventsChart } from './events.ts';
import { loadHeader } from './overview.ts';

// One object for "off" too, not a list of none or one: in a row the charts lose what they are given (umami-LOG.md, 70)
const OFF = {
	isOn: false,
	websiteId: '',
	name: '',
	first: '',
	second: '',
	revenue: '',
	views: NO_CHART,
	events: NO_CHART,
};

export async function loadConsole(websiteId: string, search: string) {
	if (!process.env.ENABLE_TEST_CONSOLE) return OFF;
	const path = `/console/${websiteId}`;
	const section = sectionOf(websiteId, path, search);
	const [{ name }, views, events] = await Promise.all([
		loadHeader(websiteId, ''),
		section.get(pageviewsRoute, section.asked),
		eventsChart(section, undefined),
	]);
	return {
		isOn: true,
		websiteId,
		name,
		first: `${path}?page=1`,
		second: `${path}?page=2`,
		revenue: (Math.random() * 10000).toFixed(2),
		views: { ...chartOf(views, section.dates), opens: [] },
		events,
	};
}
export type ConsoleView = Awaited<ReturnType<typeof loadConsole>>;
