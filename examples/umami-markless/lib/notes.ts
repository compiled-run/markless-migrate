import type { NotesAnswer } from '../server/pages/notes.ts';

import type { ChartView } from '../server/pages/overview.ts';
import type { Marker } from './chart.ts';

/** The dots on the chart's axis: the notes of each bar that has any, and where a press on the dot goes. */
export function noteMarks({ marks, unit, opens, spans }: ChartView, markers: readonly Marker[]) {
	return markers.map(({ at, x, y }) => {
		const here = marks.filter((mark) => mark.at === at);
		const oneDay = here.every((mark) => mark.date === here[0]?.date);
		return {
			at,
			style: `left:${x}px;top:${y}px`,
			notes: here.slice(0, 3).map((mark, key) => ({ ...mark, key })),
			many: here.length > 1 ? String(here.length) : '',
			label: here.map((mark) => mark.text).join(', '),
			opens: oneDay ? (here[0]?.opens ?? '') : unit === 'month' ? (opens[at] ?? '') : '',
			span: spans[at] ?? '',
		};
	});
}

export async function loadNotes(params: Record<string, string>, signal?: AbortSignal): Promise<NotesAnswer> {
	const share = document.querySelector<HTMLElement>('[data-share-token]')?.dataset.shareToken;
	const response = await fetch(`/api/view/notes?${new URLSearchParams({ ...params, query: location.search })}`, { signal, headers: share ? { 'x-umami-share-token': share } : {} });
	if (!response.ok) throw new Error('Something went wrong');
	return response.json();
}
