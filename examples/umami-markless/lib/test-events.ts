// What the buttons of the test console send, as the original's do.
type Tracker = {
	track(what: string | ((props: object) => object), data?: object): unknown;
	identify(data: object): unknown;
};
const tracker = () => (window as unknown as { umami: Tracker }).umami;
const money = (most: number) => parseFloat((Math.random() * most).toFixed(2));
const nested = { test: 'test-data', number: 1, object: { test: 'test-data' } };
const now = () => new Date().toISOString();

export function sendEvents(): void {
	const { track } = tracker();
	track((props) => ({ ...props, url: '/page-view', referrer: 'https://www.google.com' }));
	track('track-event-no-data');
	track('track-event-with-data', {
		test: 'test-data',
		boolean: true,
		booleanError: 'true',
		time: now(),
		user: `user${Math.round(Math.random() * 10)}`,
		number: 1,
		number2: Math.random() * 100,
		time2: now(),
		nested,
		array: [1, 2, 3],
	});
}

export function sendRevenue(): void {
	const { track } = tracker();
	track((props) => ({ ...props, url: '/checkout-cart', referrer: 'https://www.google.com' }));
	for (const [name, currency] of [
		['checkout-cart', 'USD'],
		['affiliate-link', 'USD'],
		['promotion-link', 'USD'],
		['checkout-cart', 'EUR'],
		['promotion-link', 'EUR'],
	] as const)
		track(name, { revenue: money(1000), currency });
	track('affiliate-link', {
		item1: { productIdentity: 'ABC424', revenue: money(10000), currency: 'JPY' },
		item2: { productIdentity: 'ZYW684', revenue: money(10000), currency: 'JPY' },
	});
}

export function sendIdentity(): void {
	tracker().identify({
		userId: 123,
		name: 'brian',
		number: Math.random() * 100,
		test: 'test-data',
		boolean: true,
		booleanError: 'true',
		time: now(),
		time2: now(),
		nested,
		array: [1, 2, 3],
	});
}
