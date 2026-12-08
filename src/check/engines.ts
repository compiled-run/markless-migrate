// The behaviour stages again in Firefox and WebKit (`check --behaviour-engine`): each engine's port is compared with the
// same engine's original, and every row it finds names the engine. What a stage needs that an engine's automation lacks
// (Playwright's Firefox emulates no phone) is listed as not run in that engine, with why, never left out unsaid.
import type { Failure, Viewport } from './types.ts';

export type Engine = 'firefox' | 'webkit';
export type EngineName = 'Firefox' | 'WebKit';

export const ENGINES: readonly Engine[] = ['firefox', 'webkit'];
export const ENGINE_NAMES: Readonly<Record<Engine, EngineName>> = { firefox: 'Firefox', webkit: 'WebKit' };

/** The behaviour stages a route runs in each engine, in the order they run. */
export const ENGINE_STAGES = ['journeys', 'drawing', 'menus', 'shortcuts'] as const;
export type EngineStage = (typeof ENGINE_STAGES)[number];

/** What each engine's automation cannot give a stage: a phone viewport (isMobile, touch at a phone width). */
const LACKS: Readonly<Record<Engine, { readonly phone?: string }>> = {
	firefox: { phone: "Playwright's Firefox cannot emulate a phone (it has no isMobile), so nothing is tapped at a phone width in Firefox" },
	webkit: {},
};

/** One behaviour stage at one width in one engine: run, or not run and why. */
export interface EngineRow {
	readonly engine: EngineName;
	readonly stage: EngineStage;
	readonly viewport: string;
	readonly notRun?: string;
}

/** Why `engine` cannot run a stage at `viewport`, or undefined when it can. */
export function cannotRun(engine: Engine, viewport: Pick<Viewport, 'isMobile'>): string | undefined {
	return viewport.isMobile ? LACKS[engine].phone : undefined;
}

/** Every stage the route runs in Chromium (its widths by name), once per engine: run there, or not run with the reason. */
export function engineRows(engines: readonly Engine[], stages: Readonly<Partial<Record<EngineStage, readonly string[]>>>, viewports: readonly Pick<Viewport, 'name' | 'isMobile'>[]): EngineRow[] {
	return engines.flatMap((engine) =>
		ENGINE_STAGES.flatMap((stage) =>
			(stages[stage] ?? []).map((name): EngineRow => {
				const why = cannotRun(engine, viewports.find((v) => v.name === name) ?? { isMobile: false });
				return { engine: ENGINE_NAMES[engine], stage, viewport: name, ...(why ? { notRun: why } : {}) };
			}),
		),
	);
}

const sameFinding = (a: Failure, b: Failure) => a.dimension === b.dimension && a.check === b.check && a.viewport === b.viewport && a.expected === b.expected && a.actual === b.actual;

/**
 * What one engine's comparison found, each row naming the engine. A row Chromium's comparison already reports word for word
 * is the same difference, reported once, by Chromium.
 */
export function engineFailures(engine: Engine, found: readonly Failure[], chromium: readonly Failure[]): Failure[] {
	const name = ENGINE_NAMES[engine];
	return found.filter((f) => !chromium.some((c) => sameFinding(c, f))).map((f) => ({ ...f, engine: name, check: `in ${name}: ${f.check}` }));
}

/** The engines the behaviour stages run in besides Chromium: those `--behaviour-engine` names, or none with `--no-behaviour-engines` (which outranks the shard's settings that name them). */
export function wantedEngines(values: readonly string[] | undefined, off: boolean | undefined): Engine[] {
	return off ? [] : parseEngines(values ?? []);
}

/** The engines `--behaviour-engine` names, each once, in a fixed order; an unknown name is an error naming the choices. */
export function parseEngines(values: readonly string[]): Engine[] {
	for (const value of values) if (!ENGINES.includes(value as Engine)) throw new Error(`--behaviour-engine ${value}: the engine is ${ENGINES.join(' or ')} (Chromium always runs)`);
	return ENGINES.filter((engine) => values.includes(engine));
}
