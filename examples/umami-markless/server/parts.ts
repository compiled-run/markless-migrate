// The parts a page asks for by itself once it is open: another tab, one property, one visitor. Each is what the page
// itself would have been given, for the same visitor (or the holder of the same share link), range and filters.
import { attributionPart } from './pages/attribution.ts';
import { breakdownPart } from './pages/breakdown.ts';
import { activityGrid, eventData, eventsPart } from './pages/events.ts';
import { loadProperty, propertyRows, type Wanted } from './pages/properties.ts';
import { loadSession, sessionData, sessionsPart } from './pages/sessions.ts';
import type { Section } from './section.ts';

type Asked = Record<string, string>;
const wanted = ({ source, event = '', name = '', type, filters = '' }: Asked): Wanted => ({ source: source === 'session' ? 'session' : 'event', event, name, type: Number(type), filters });

export const PARTS = {
	events: (section: Section, { tab = '' }: Asked) => eventsPart(section, tab),
	activity: (section: Section, { kind = 'all' }: Asked) => activityGrid(section, kind),
	'event-data': (section: Section, { id = '' }: Asked) => eventData(section, id),
	property: (section: Section, asked: Asked) => loadProperty(section, wanted(asked)),
	'property-rows': (section: Section, asked: Asked) => propertyRows(section, wanted(asked)),
	sessions: (section: Section, { tab = '' }: Asked) => sessionsPart(section, tab),
	session: (section: Section, { id = '' }: Asked) => loadSession(section, id),
	breakdown: (section: Section, { fields = '' }: Asked) => breakdownPart(section, fields),
	attribution: (section: Section, asked: Asked) => attributionPart(section, asked),
	'session-data': (section: Section, { id = '' }: Asked) => sessionData(section, id),
};
export type Parts = { readonly [Name in keyof typeof PARTS]: Awaited<ReturnType<(typeof PARTS)[Name]>> };
