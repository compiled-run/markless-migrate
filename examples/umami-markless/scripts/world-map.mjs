// The map's countries (public/datamaps.world.json, the original's file) drawn once as one picture, public/world.svg:
// a path per country, by its three-letter code. The original projects the same file in every visitor's browser.
import { readFileSync, writeFileSync } from 'node:fs';
import { geoMercator, geoPath } from 'd3-geo';

const { features } = JSON.parse(readFileSync('public/datamaps.world.json', 'utf8'));
const path = geoPath(geoMercator().translate([400, 300])).digits(1);
const countries = features
	.filter(({ id }) => id && id !== 'ATA')
	.map((feature) => `<path id="${feature.id}" d="${path(feature)}"/>`);
writeFileSync(
	'public/world.svg',
	`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">${countries.join('')}</svg>`,
);
writeFileSync(
	'src/generated/countries.json',
	JSON.stringify(features.map(({ id }) => id).filter((id) => id && id !== 'ATA')),
);
const [, y] = geoMercator().translate([400, 300])([0, 40]);
console.log(`${countries.length} countries; [0, 40] is at y ${y}`);
