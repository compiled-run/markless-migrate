/** The recorder's settings as its form holds them now, saved or not: a switch saves them too, as in the original. */
export function recorderValues(websiteId: string) {
	const values = Object.fromEntries(
		new FormData(document.getElementById(`recorder-${websiteId}`) as HTMLFormElement),
	) as Record<string, string>;
	return {
		sampleRate: Number(values.sampleRate),
		heatmapSampleRate: Number(values.heatmapSampleRate),
		maskLevel: values.maskLevel,
		maxDuration: Number(values.maxDuration) || 300000,
		blockSelector: values.blockSelector ?? '',
	};
}
