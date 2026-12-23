// Drag and zoom for the map, by d3-zoom, and the name of the country under the pointer.
import { select } from 'd3-selection';
import { type D3ZoomEvent, zoom, zoomIdentity } from 'd3-zoom';
import { moveTip, showTip } from './tip.ts';
import { locale, t } from './i18n.ts';

let names: Promise<Record<string, string>> | undefined;
const load = () =>
	(names ??= fetch(`/intl/country/${locale()}.json`).then((answer) =>
		answer.ok ? answer.json() : fetch('/intl/country/en-US.json').then((english) => english.json()),
	));

export function worldMap(svg: SVGSVGElement): () => void {
	const land = svg.querySelector<SVGGElement>('[data-land]')!;
	const surface = select(svg);
	const moves = zoom<SVGSVGElement, unknown>()
		.extent([
			[0, 0],
			[800, 600],
		])
		.scaleExtent([0.7, 8])
		.filter((event: MouseEvent) => !event.ctrlKey && !event.button)
		.on('zoom', ({ transform }: D3ZoomEvent<SVGSVGElement, unknown>) =>
			land.setAttribute('transform', `translate(${transform.x} ${transform.y}) scale(${transform.k})`),
		);
	const [x = 0, y = 0, k = 1] = (land.getAttribute('transform')?.match(/-?[\d.]+/g) ?? []).map(Number);
	surface.call(moves).call(moves.transform, zoomIdentity.translate(x, y).scale(k));
	const over = async (event: PointerEvent) => {
		const country = (event.target as Element).closest<SVGElement>('[data-code]');
		if (!country) return showTip(null);
		const at = { x: event.clientX, y: event.clientY };
		const name = (await load())[country.dataset.code!] ?? t('label.unknown');
		if (country.matches(':hover'))
			showTip(
				{ text: `${name}: ${country.dataset.count} ${t('label.visitors').toLocaleLowerCase(locale())}` },
				at,
			);
	};
	const move = (event: PointerEvent) => moveTip({ x: event.clientX, y: event.clientY });
	const leave = () => showTip(null);
	svg.addEventListener('pointerover', over);
	svg.addEventListener('pointermove', move);
	svg.addEventListener('pointerleave', leave);
	return () => {
		surface.on('.zoom', null);
		leave();
	};
}
