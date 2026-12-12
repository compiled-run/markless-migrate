import { chromium } from 'playwright';
import { defaultEnv, LAUNCH } from '../../src/check/browser.ts';
import { blocker } from '../../src/check/trackers.ts';
import { openSession } from '../../src/check/journeys.ts';
import { VIEWPORTS } from '../../src/check/types.ts';
const b = await chromium.launch({ ...LAUNCH, ignoreDefaultArgs: [...LAUNCH.ignoreDefaultArgs] });
const add = ['excalidraw.com', 'firebaseio.com', 'firebaseapp.com', 'appspot.com', 'cloudfunctions.net', 'googleapis.com', 'simpleanalyticscdn.com'];
for (const port of [4560, 4561, 4560, 4561]) {
	const s = await openSession(b as never, defaultEnv(`http://127.0.0.1:${port}`, { block: blocker({ add }) }), '/', VIEWPORTS[0]!);
	const st = () => s.page.evaluate(() => `html=${document.documentElement.style.overscrollBehaviorX || '-'} hover=${document.querySelector('.excalidraw')?.matches(':hover')}`);
	console.log(port, 'before step', await st());
	const r = await s.run({ action: 'click', target: { role: 'button', name: 'Minimap', nth: 0 } } as never);
	console.log(port, 'after step', await st(), JSON.stringify(r.reaction?.affected));
	await s.context.close();
}
await b.close();
