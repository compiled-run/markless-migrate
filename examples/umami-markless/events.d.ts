// The events the port's own `attach` functions send to the element they are on, so that `onFollowed` and the like are known.
import type { Marker } from './lib/chart.ts';

declare global {
	interface GlobalEventHandlersEventMap {
		followed: CustomEvent<string>;
		dismissed: CustomEvent;
		settled: CustomEvent;
		moved: CustomEvent<string>;
		opened: CustomEvent<void>;
		stepped: CustomEvent<number>;
		escaped: CustomEvent<void>;
		now: CustomEvent<number>;
		token: CustomEvent<string>;
		markers: CustomEvent<readonly Marker[]>;
	}
}
