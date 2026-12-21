// Runs the original's in-browser demo generator (acrm/providers/fakerest/dataGenerator) once, deterministically:
// both faker instances it imports seeded, Math.random seeded, and the clock fixed at SEED_NOW. Prints the rows as JSON.
// Bundled with the original's own esbuild by seed/seed.sh; never edits the original.
import fakerEn from "faker/locale/en";
import fakerEnUS from "faker/locale/en_US";

export const SEED_NOW = Date.parse("2026-12-18T12:00:00.000Z");
const FAKER_SEED = 20261218;

// Clock: Date.now() and new Date() read SEED_NOW.
const RealDate = Date;
class FixedDate extends RealDate {
	constructor(...args: any[]) {
		if (args.length === 0) super(SEED_NOW);
		else super(...(args as [any]));
	}
	static now() {
		return SEED_NOW;
	}
}
(globalThis as any).Date = FixedDate;

// Math.random (faker's address module uses it): mulberry32.
let state = FAKER_SEED >>> 0;
Math.random = () => {
	state = (state + 0x6d2b79f5) >>> 0;
	let t = state;
	t = Math.imul(t ^ (t >>> 15), t | 1);
	t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
	return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};

fakerEn.seed(FAKER_SEED);
fakerEnUS.seed(FAKER_SEED);

const { default: generateData } = await import("../old/src/components/atomic-crm/providers/fakerest/dataGenerator/index.ts");
const db = generateData();
process.stdout.write(JSON.stringify({ now: new RealDate(SEED_NOW).toISOString(), ...db }));
