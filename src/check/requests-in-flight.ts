import type { Frame, Page, Request } from 'playwright';

/**
 * The page's requests under way from now on: attach before the navigation or use it is asked about.
 *
 * A document that is replaced takes its requests with it, and the browser says nothing of the ones it had only queued (the
 * preloads of a page that loads itself again as it starts): they neither finish nor fail. Counted on, they held every wait for a
 * quiet page to its cap. They are forgotten once the next document is there.
 */
export function requestsInFlight(page: Page, changed: () => void = () => {}): ReadonlySet<Request> & { stop(): void } {
	const open = new Set<Request>();
	let next: Request | undefined;
	const sent = (request: Request) => {
		if (ofMainFrame(page, request)) next = request;
		open.add(request);
		changed();
	};
	const done = (request: Request) => {
		if (open.delete(request)) changed();
	};
	const arrived = (frame: Frame) => {
		if (!next || frame !== page.mainFrame()) return;
		// In the order they were sent: what stands before the document's own request is the last one's.
		for (const request of open) {
			if (request === next) break;
			done(request);
		}
		next = undefined;
	};
	page.on('request', sent);
	page.on('requestfinished', done);
	page.on('requestfailed', done);
	page.on('framenavigated', arrived);
	const stop = () => {
		page.off('request', sent);
		page.off('requestfinished', done);
		page.off('requestfailed', done);
		page.off('framenavigated', arrived);
	};
	return Object.assign(open, { stop });
}

const ofMainFrame = (page: Page, request: Request): boolean => {
	try {
		return request.isNavigationRequest() && request.frame() === page.mainFrame();
	} catch {
		// A request of a frame that is gone, or of a worker, has no frame to ask for.
		return false;
	}
};
