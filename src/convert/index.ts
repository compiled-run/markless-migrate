import { createHash, randomUUID } from 'node:crypto';
import { CONVERT_INPUTS, type ConvertInputs } from './inputs.ts';
import { WORKERS_COMPATIBILITY_DATE } from './workers.ts';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, relative } from 'node:path';
import type { Browser } from 'playwright';
import { chromium } from './seed-keys.ts';
import { copyAssets, copyStaticDir, MANAGED_ASSETS, pruneUnreferenced, readManaged, referencedAssets, resourcePaths, writeManaged } from './assets.ts';
import { capturePage, SCRIPTS_STILL_CAP_MS, type CapturedPage, type CapturedRef } from './capture.ts';
import { eachLimited, limiter } from './limit.ts';
import { Relauncher } from './relaunch.ts';
import { visiting, type Visitor } from './capture-env.ts';
import { fetchPageKey, pageStatus, recordingVersions, RecordDirs } from './record-key.ts';
import { expectedStatus } from '../check/expected-status.ts';
import { VIEWPORTS } from '../check/types.ts';
import { prefetchRecorder } from '../prefetch/convert.ts';
import { recordPrefetch } from '../prefetch/record.ts';
import { decidePrefetch, type PrefetchDecision, type PrefetchSetting } from '../prefetch/decide.ts';
import { prefetchConfig, writePrefetchModule } from './prefetch-config.ts';
import { atRest } from './at-rest.ts';
import { capturePhoneDrawerLayers, capturePhoneSwitchLayers, mountsBaseDrawer, captureRouteReveals, incompleteCapture, openDialogAtLoad, captureBaseSubmenus, captureNestedReveals, captureRacComboInputs, captureRacHovers, captureRacSubmenus, captureRadixSubmenus, type Reveal } from './reveal.ts';
import { captureChoices, copyBinding, markChosenHref, optionsShown, scrollBinding, type Choice } from './choices.ts';
import { parseFragment, serialize } from 'parse5';
import { capturePlatforms, platformTexts as recordedTexts, type PlatformCapture } from './platforms.ts';
import { holdsPlatformText, mergePlatformTexts, platformHead, platformText, platformWriting } from './platform-text.ts';
import { platformRoutes } from '../source/platform.ts';
import { captureDeclaredStates, readDeclaredStates, statesOn, type CapturedState } from './declared-states.ts';
import { valueBinding } from './pointer-values.ts';
import { captureDeclaredLists, listsOn, ListPlan, readDeclaredLists, type CapturedList } from './declared-lists.ts';
import { captureInserted, insertedOwners, insideChanges as insideIds, INSIDE, layerAtId, layersAt, LAYER_AT, markInserted, popoverChanges, type InsideChange, type PopoverMark } from './inserted.ts';
import { parse as parseCss } from 'yuku-css';
import { applyQwikFloating, captureQwikFloating, type QwikFloating } from './qwik-floating.ts';
import { cleanDocument, frameworkBuilds, lateHead, type Dropped, type QwikHandlers } from './clean.ts';
import { RuntimeScripts } from '../client/builds.ts';
import { attr, body, childrenOf, elementChildren, head, html, isElement, outer, parseDocument, setAttr, textContent, walk, type Document, type Element, type ParentNode } from './dom.ts';
import { factor, type Factored, type SharedComponent } from './factor.ts';
import { besideTrigger } from './beside-trigger.ts';
import { authorIdNames, hollowOf, layerIds, layerNames, renameAuthorIds } from './layer-ids.ts';
import { widthClassCss } from './width-classes.ts';
import { inPhoneCopy, learnBreakpoint, LiveCopies, phoneCopies, phoneOwnPaths, phoneRadioName, radioGroups, type Breakpoint, type PhoneCopies } from './viewport-copies.ts';
import { BaseTabsPlan, CheckablePlan, DeclaredStatePlan, gateInsertedRuns, RacTablePlan, DisclosurePlan, radixDisclosurePanel, holdsRadixDisclosure, insideBinding, InsertedDisclosurePlan, NotifyPlan, SelectPlan, SwitchPlan, TabsPlan, type TabChange } from './stateful.ts';
import { captureCharts, CHART_CSS, ChartPlan, type ChartFacts } from './charts.ts';
import { captureSliders, type SliderFacts } from './sliders.ts';
import { captureClock, DATED, type ClockMark } from './clock.ts';
import { captureScenes, type Scene } from './scenes.ts';
import { ScenePlan } from './scene-plan.ts';
import { bindScroller, captureScrollers, useScrollerOpenings, type ScrollerOpening } from './scrollers.ts';
import { captureAccordions, captureCarousels, restCarousel, captureComboboxEmpties, captureRacEmpties, type ComboboxEmpty, type EmptyReach, captureHoverDelays, captureForms, captureSwitches, captureToggles, unrecordedToggles, captureNotifications, type AccordionMode, type CarouselFacts, type FormCapture, type HoverDelay, type Notify, type Switch, type ToggleCapture, type ToggleGroup, type Dependent } from './toggles.ts';
import { QWIK_CONTEXT_PROPS, QWIK_HANDLER_MARKS, announced, triggerPorts, useMarkupLibraries, bindMount, bindParts, bodyHandlers, mountingPorts, registryPath, writeRegistries, candidatesOf, docsearchConfigured, docsearchShell, useDocSearch, handledBy, portAttributes, portFor, onRoute, renamedFrom, UNPORTED, useMeasuredProps, useMounts, useResolver, writeParts, type PartUse } from './parts.ts';
import { sourceSlotResolver, usageResolver, type PartResolver } from './usage.ts';
import { markCompositions, useCompositions, type CompositionFact } from './compositions.ts';
import { carriedBinding, carriesCall, markHandlers, notCarried, useHandlers, type HandlerFact, type PortedCall } from './handlers.ts';
import { ReactStatePlan, type CapturedRow } from './react-state.ts';
import { captureRows } from './state-rows.ts';
import type { StateComponent, StateNode } from '../library/types.ts';
import { captureFormLibraries, FormPlan, type CapturedForm } from './form-libraries.ts';
import { RadixFormPlan, radixFormSources } from './radix-form.ts';
import { cssModuleClasses } from './css-modules.ts';
import { formSources } from './form-schemas.ts';
import { captureTables, CELLS_PREFIX, mayHoldTable, SHARED_MODULE as TABLES_SHARED, SPEC_PREFIX, SPECS_MODULE as TABLE_SPECS, TablePlan, tablesShown, type CapturedTable } from './tanstack-table.ts';
import { captureDayPickers, CONFIG_PREFIX, CONFIGS_MODULE, DayPickerPlan, type CapturedPickers } from './day-picker.ts';
import { captureRacCalendars, RAC_CONFIG_PREFIX, RAC_CONFIGS_MODULE, racCalendarMessages, RacCalendarPlan, type CapturedCalendars } from './rac-calendar.ts';
import type { CalendarMessages } from '../../parts/react-aria/calendar.ts';
import { existsSync, readFileSync } from 'node:fs';
import { framesAsServed, nextImageWidths, pairImages, planImages, type ImagePlan, type Optimizer } from './images.ts';
import { nextThemesOptions, themeToggleOf } from './theme.ts';
import { applyLateFonts, swapFontPreloadsAfterStylesheets, fontPreloads, lateFaces, scriptFontFaces, withoutFontPreloads } from './fonts.ts';
import { classTokens, type Reached, usedStylesheets } from './used-css.ts';
import { oneCopyOf } from './one-copy.ts';
import { capturedWords, reachedTexts } from './reached-words.ts';
import { signatureText } from './signature-text.ts';
import { importIntoDocument, importStylesheets } from './stylesheet-imports.ts';
import { scrollSpyAsServed } from './served-marks.ts';
import { codeClasses, together as togetherIn, type Together } from './class-facts.ts';
import { type SharedRecord, shareStylesheets } from './shared-css.ts';
import { lateFontsConfig } from '../../parts/late-fonts.ts';
import { GUARDS_FOR, RADIX_FOCUS_GUARD } from '../../parts/reveal.ts';
import { match } from 'path-to-regexp';
import { readSource } from '../plan/inventory.ts';
import { keepRouting, nextPattern, writeRouting, type EndpointPort, type TrailingOutput } from './endpoints.ts';
import { bodyAfterModule, documentExtras, documentModule, extrasModule, HEAD_HELPER, LAYER_FILL, layerTable, pageBody, pagesWiring, SERVED_LAYER_BYTES, splitBody, trailingExtras, type LayerTable } from './document.ts';
import { captureOtps, OtpPlan, type OtpCapture } from './otp.ts';
import { useSiteInstanceProps, type InstanceSpec } from './instance-props.ts';
import { componentImport, componentName, inPageComponent, layersName, pageComponentOf, readSiteComponents, siteComponentOf, siteImportedParts, withSiteImports, type SiteComponent } from './site-components.ts';
import { fragmentPath } from '../cache/apply.ts';
import { queryVariants, variantValue, VARIANT_DECLARATIONS, variantPick, VARIANT_TABLE, type QueryVariants } from './query-variants.ts';
import { writeMigratedReadme } from './readme.ts';
import { appUrlDeclaration, emitChildren, emitElement, emitHtmlChildren, withOriginToken, lit, mergeBindings, useOrigin, type Binding } from './tsrx.ts';

// The rules the document's shared stylesheets hold, so a partial convert keeps them for the pages it does not write.
const SHARED_CSS = 'shared-css.json';
const PHONE = VIEWPORTS.find((v) => v.isMobile)!;

// Markless wires no handler written in document.tsui, so each page's root carries the delegating handlers.
const ROOT_HANDLERS = '__MM_ROOT_HANDLERS__';
const PAGE_SHOWN = 'PAGE_SHOWN';
const NOT_FOUND = '/_markless-migrate/not-found';

/** Waits for every task, then throws the first failure: none is left running when one fails. */
async function allSettled(tasks: readonly unknown[]): Promise<void> {
	const failure = (await Promise.allSettled(tasks)).find((r) => r.status === 'rejected');
	if (failure) throw failure.reason;
}

/** The registries under `lib/parts/` a module's calls of the parts runtime import: its pages' ports, and the ports that mount. */
interface Registries {
	readonly behave: () => string;
	readonly mount: () => string;
}

// The site's own functions a listing names (a toast template's text): lib/site/parts.ts exports them.
let siteFunctions: readonly string[] = [];

/** Imports the parts runtime's functions a generated module calls, after its first line. */
function withPartImports(source: string, dir: string, registries: Registries): string {
	const used = ['behave', 'listen'].filter((name) => source.includes(`=> ${name}(`));
	let out = used.length ? source.replace('\n', `\nimport { ${used.join(', ')} } from '${dir}/${registries.behave()}';\n`) : source;
	if (source.includes('=> mount(')) out = out.replace('\n', `\nimport { mount } from '${dir}/${registries.mount()}';\n`);
	const rovingNames = ['roving', 'tabValue'].filter((name) => new RegExp(`\\b${name}\\(event\\)`).test(out));
	if (rovingNames.length) out = out.replace('\n', `\nimport { ${rovingNames.join(', ')} } from '${dir}/radix/roving.ts';\n`);
	if (/\baccordionKeys\(/.test(out)) out = out.replace('\n', `\nimport { accordionKeys } from '${dir}/radix/disclosure-motion.ts';\n`);
	const motion = ['panelEnter', 'panelExit'].filter((name) => new RegExp(`\\b${name}\\(`).test(out));
	if (motion.length) out = out.replace('\n', `\nimport { ${motion.join(', ')} } from '${dir}/panel-motion.ts';\n`);
	const toggleNames = ['radioKeys', 'submitForm', 'focusControl'].filter((name) => new RegExp(`\\b${name}\\(event`).test(out));
	if (toggleNames.length) out = out.replace('\n', `\nimport { ${toggleNames.join(', ')} } from '${dir}/toggle.ts';\n`);
	const own = siteFunctions.filter((name) => new RegExp(`\\b${name}\\(`).test(out));
	if (own.length) out = out.replace('\n', `\nimport { ${own.join(', ')} } from '${dir}/../site/parts.ts';\n`);
	const sonnerNames = ['sonnerAdd', 'sonnerList', 'SONNER_EMPTY', 'sonnerToast'].filter((name) => new RegExp(`\\b${name}\\b`).test(out));
	if (sonnerNames.length) out = out.replace('\n', `\nimport { ${sonnerNames.join(', ')} } from '${dir}/sonner.ts';\n`);
	const baseToastNames = ['baseToastAdd', 'baseToastViewport', 'BASE_TOAST_EMPTY'].filter((name) => new RegExp(`\\b${name}\\b`).test(out));
	if (baseToastNames.length) out = out.replace('\n', `\nimport { ${baseToastNames.join(', ')} } from '${dir}/base-ui/toast.ts';\n`);
	if (/\bscrollToMessage\(/.test(out)) out = out.replace('\n', `\nimport { scrollToMessage } from '${dir}/shadcn/message-scroller.ts';\n`);
	if (/\bwriteCookies\(/.test(out)) out = out.replace('\n', `\nimport { writeCookies } from '${dir}/switch.ts';\n`);
	if (/\bplayScene\(event/.test(out)) out = out.replace('\n', `\nimport { playScene } from '${dir}/scene.ts';\n`);
	const dayPicker = ['dayPickerView', 'dayPickerModel', 'dayPickerEvent', 'dayPickerWake', 'dayPickerSet', 'dayPickerLabel', 'dayPickerClose', 'dayPickerField', 'dayPickerTyped', 'dayPickerRead', 'dayPickerFieldKey'].filter((name) => new RegExp(`\\b${name}\\(`).test(out));
	const sharedPickers = [...new Set(out.match(/\bdpShared\d+(?=\(\))/g) ?? [])];
	if (sharedPickers.length) out = out.replace('\n', `\nimport { ${sharedPickers.join(', ')} } from '${dir}/../../components/converted/day-pickers.tsui';\n`);
	if (dayPicker.length) out = out.replace('\n', `\nimport { computed } from '@markless/core';\nimport { ${dayPicker.join(', ')} } from '${dir}/day-picker.ts';\n`);
	const chronoNames = ['chronoDate', 'loadChrono'].filter((name) => new RegExp(`\\b${name}\\(`).test(out));
	if (chronoNames.length) out = out.replace('\n', `\nimport { ${chronoNames.join(', ')} } from '${dir}/chrono-date.ts';\n`);
	const configs = [...new Set(out.match(new RegExp(`\\b${CONFIG_PREFIX}[0-9a-f]{10}\\b`, 'g')) ?? [])];
	if (configs.length) out = out.replace('\n', `\nimport { ${configs.join(', ')} } from '${dir}/${CONFIGS_MODULE.replace(/\.ts$/, '')}.ts';\n`);
	const racCalendar = ['racCalendarView', 'racCalendarModel', 'racCalendarEvent', 'racCalendarWake', 'racDateLabel'].filter((name) => new RegExp(`\\b${name}\\(`).test(out));
	if (racCalendar.length) out = out.replace('\n', `\n${dayPicker.length ? '' : "import { computed } from '@markless/core';\n"}import { ${racCalendar.join(', ')} } from '${dir}/react-aria/calendar.ts';\n`);
	const racConfigs = [...new Set(out.match(new RegExp(`\\b${RAC_CONFIG_PREFIX}[0-9a-f]{10}\\b`, 'g')) ?? [])];
	if (racConfigs.length) out = out.replace('\n', `\nimport { ${racConfigs.join(', ')} } from '${dir}/${RAC_CONFIGS_MODULE.replace(/\.ts$/, '')}.ts';\n`);
	const table = ['ttView', 'ttAct'].filter((name) => new RegExp(`\\b${name}\\(`).test(out));
	if (table.length) out = out.replace('\n', `\n${/import \{[^}]*\bcomputed\b[^}]*\} from '@markless\/core'/.test(out) ? '' : "import { computed } from '@markless/core';\n"}import { ${table.join(', ')} } from '${dir}/tanstack-table.ts';\n`);
	const tableData = [...new Set(out.match(new RegExp(`\\b(?:${SPEC_PREFIX}|${CELLS_PREFIX})[0-9a-f]{10}\\b`, 'g')) ?? [])];
	if (tableData.length) out = out.replace('\n', `\nimport { ${tableData.join(', ')} } from '${dir}/${TABLE_SPECS}';\n`);
	const sharedTables = [...new Set(out.match(/\bttShared\d+(?=\(\))/g) ?? [])];
	if (sharedTables.length) out = out.replace('\n', `\nimport { ${sharedTables.join(', ')} } from '${dir}/../../components/converted/${TABLES_SHARED}';\n`);
	return out;
}

// The packages the ported handlers import are traced into the server output as Next.js leaves node_modules
// external: bundled, a CommonJS package that reads __filename (TypeScript, under ts-morph) stops the server at start.
// TypeScript's compiler is one self-contained 9 MB file: copied whole with its package, never parsed by the tracer.
const TYPESCRIPT_BUNDLES: Readonly<Record<string, { readonly pkg: string; readonly file: string }>> = {
	'ts-morph': { pkg: '@ts-morph/common', file: '@ts-morph/common/dist/typescript.js' },
	typescript: { pkg: 'typescript', file: 'typescript/lib/typescript.js' },
};
const traceConfig = (packages: readonly string[]): string => {
	if (!packages.length) return '';
	const bundles = packages.flatMap((p) => (TYPESCRIPT_BUNDLES[p] ? [TYPESCRIPT_BUNDLES[p]] : []));
	const deps = [...packages, ...bundles.map((b) => `${b.pkg}*`)];
	const ignore = bundles.length ? `\n\t\ttraceOpts: { nft: { ignore: (path: string) => ${JSON.stringify(bundles.map((b) => b.file))}.some((file) => path.endsWith(file)) } },` : '';
	return `\n\t\ttraceDeps: ${JSON.stringify(deps)},${ignore}`;
};
// Keeps one of each entry in the Nitro lists the config sets: doubled, every handler ran twice per request and \`vp dev\` stopped at a server asset directory's second mount.
const NITRO_ONCE = `(options) => {
	for (const list of ['handlers', 'serverAssets', 'traceDeps']) {
		const entries = options[list];
		if (!Array.isArray(entries)) continue;
		const seen = new Set();
		options[list] = entries.filter((entry) => !seen.has(JSON.stringify(entry)) && Boolean(seen.add(JSON.stringify(entry))));
	}
	const vercel = Object(Object(options.vercel).config);
	if (!Array.isArray(vercel.routes)) return;
	const routes = new Map();
	for (const route of vercel.routes) routes.set(JSON.stringify(route), route);
	vercel.routes = [...routes.values()];
}`;
// Writes the lines first in the build's _redirects, once though the router runs the module twice; the app's own lines follow.
const cloudflareRedirects = (lines: readonly string[]) => `(nitro) => {
	nitro.hooks.hook('compiled', () => {
		if (!String(nitro.options.preset).startsWith('cloudflare')) return;
		const file = join(nitro.options.output.publicDir, '_redirects');
		const own = ${JSON.stringify(lines.map((l) => `${l}\n`).join(''))};
		const kept = existsSync(file) ? readFileSync(file, 'utf8') : '';
		if (!kept.startsWith(own)) writeFileSync(file, own + kept);
	});
}`;
// A head tag naming a file the build makes (a stylesheet, a script, a preload) that the build output does not hold fails the
// build: the page would load without it, unstyled or inert, and every check of it would read that page. Icons, manifests and
// the like are left out, as a route of the app may answer them, and so is what the platform serves itself under /_vercel/
// (Web Analytics, Speed Insights: never the build's, as check's ship key counts it).
export const BUILT_RELS = ['stylesheet', 'modulepreload', 'preload'];
export const HEAD_ASSETS = `(nitro) => {
	nitro.hooks.hook('compiled', () => {
		const missing = TAGS.map((tag) => {
			const rels = String(tag.attrs.rel ?? '').split(' ');
			const path = (tag.tag === 'script' ? tag.attrs.src : tag.tag === 'link' && rels.some((rel) => ${JSON.stringify(BUILT_RELS)}.includes(rel)) ? tag.attrs.href : undefined) ?? '';
			if (!path.startsWith('/') || path.startsWith('//') || path.startsWith('/_vercel/')) return '';
			return existsSync(join(nitro.options.output.publicDir, decodeURIComponent(new URL(path, 'http://app.invalid').pathname))) ? '' : path;
		}).filter((path) => path);
		if (missing.length) throw new Error(\`the pages' heads name \${missing.length === 1 ? 'a file' : 'files'} the build output does not hold: \${missing.join(', ')} (commit what convert wrote under public/)\`);
	});
}`;
export const viteConfig = (packages: readonly string[], trailing: TrailingOutput = { vercel: [] }, prefetch?: PrefetchSetting) => `// Generated by markless-migrate convert; change the converter, not this file.
import { existsSync${trailing.cloudflare ? ', readFileSync, writeFileSync' : ''} } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { markless } from '@markless/core/vite';
import { router } from '@markless/router/vite';
${prefetchConfig(prefetch).imports}import { defineConfig } from 'vite-plus';
import { TAGS } from './heads.ts';

// A stylesheet, script or preload a page's head names must be in the build output (convert's public/ files committed with the pages).
const headAssets: (nitro: { options: { output: { publicDir: string } }; hooks: { hook(name: 'compiled', run: () => void): unknown } }) => void = ${HEAD_ASSETS};
// Markless's router hands Vite this nitro config again, and Vite's merge doubles its lists.
const nitroOnce: (options: Record<string, unknown>) => void = ${NITRO_ONCE};
${trailing.cloudflare ? `\n// Cloudflare's static assets answer a prerendered page's file before the Worker: these redirect its other trailing-slash form first.\nconst cloudflareRedirects: (nitro: { options: { preset?: string; output: { publicDir: string } }; hooks: { hook(name: 'compiled', run: () => void): unknown } }) => void = ${cloudflareRedirects(trailing.cloudflare.redirects)};\n` : ''}
export default defineConfig({
	nitro: {
		modules: [{ name: 'markless-migrate:once', setup: (nitro: { options: Record<string, unknown> }) => nitroOnce(nitro.options) }, { name: 'markless-migrate:head-assets', setup: headAssets }${trailing.cloudflare ? ", { name: 'markless-migrate:cloudflare-redirects', setup: cloudflareRedirects }" : ''}],
		// The old app's redirects, rewrites and route handlers answer before the pages.
		handlers: [{ middleware: true, handler: fileURLToPath(new URL('./server/routing.ts', import.meta.url)) }],
		serverAssets: [{ baseName: 'built', dir: fileURLToPath(new URL('./server/built', import.meta.url)) }],
		// A build names the runtime date the deploy names, not its build day, which a local workerd may not know yet.
		compatibilityDate: '${WORKERS_COMPATIBILITY_DATE}',${traceConfig(packages)}${trailing.vercel.length ? `\n\t\t// The old site's trailing-slash redirect, ahead of Vercel's static files.\n\t\tvercel: { config: { routes: ${JSON.stringify(trailing.vercel)} } },` : ''}
	},
	// \`markless-migrate dev\` turns off the dev server's execution log: it writes <html> attributes on every interaction.
	plugins: [markless(process.env.MARKLESS_MIGRATE_DEV ? { executionLog: 'never' } : {}), router(${prefetchConfig(prefetch).args})],
});
`;

export const GENERATED = '// Generated by markless-migrate convert from the old site; change the converter, not this file.';

export interface ConvertOptions {
	/** The old site's origin. */
	readonly old: string;
	/** The Markless app to write into. */
	readonly app: string;
	/** The old app's source, when its framework serves a static directory as it is (Next.js's `public/`). */
	readonly source?: string;
	readonly concurrency?: number;
	readonly log?: (line: string) => void;
	/** Only these routes (for iterating on one page); the generated route table still lists every route. */
	readonly only?: readonly string[];
	/** For a preview of some pages: the old deployment that answers every page not converted. */
	readonly fallthrough?: string;
	/** A deployment of the old site whose sitemap orders the content collection's pages (search ties), when it lists them. */
	readonly pageOrderFrom?: string;
	/** Which library part renders each element, from the old source; by default plan's libraries.json. */
	readonly resolver?: PartResolver;
	/** Use every control that holds content back on the old pages, to carry that content (default on). */
	readonly reveal?: boolean;
	/** Take every capture of the old pages into .migrate/convert and stop there: no page is written. */
	readonly captureOnly?: boolean;
	/** For `markless-migrate dev`: the app already holds this convert's static files and server; only what is missing is fetched, and the server only learns the pages. */
	readonly reuse?: boolean;
	/** Each route's recording key as one earlier request made it (the pipeline's prepare), so every job of a run keys a route alike. */
	readonly recordKeys?: ReadonlyMap<string, string>;
	/** Who the old site is visited as (`--auth` and `--role`, `--header`, `--cookie`, `--user-agent`): every capture, and each page's key, is made as this visitor. */
	readonly visitor?: Visitor;
}

export interface HeadTag {
	readonly tag: 'meta' | 'link' | 'title' | 'script' | 'base';
	readonly attrs: Readonly<Record<string, string>>;
	readonly text?: string;
	/** Attribute values that named the old origin, by attribute, as the path after it: the new page writes its own origin there. */
	readonly self?: Readonly<Record<string, string>>;
}

export interface ConvertedRoute {
	readonly route: string;
	readonly page: string;
	readonly bytes: number;
	readonly parts: readonly PartUse[];
	/** The port modules (under `parts/`) its page's registry loads: a change to one can break this route. */
	readonly ports?: readonly string[];
}

export interface ConvertReport {
	readonly routes: readonly ConvertedRoute[];
	readonly dropped: Readonly<Record<string, number>>;
	readonly shared: readonly { readonly component: string; readonly pages: number; readonly bytes: number }[];
	readonly assets: { readonly copied: number; readonly missing: readonly string[] };
	readonly styles: number;
	readonly unconverted: readonly { readonly route: string; readonly reason: string }[];
	/** Of `unconverted`, the pages whose capture failed (the browser died under it twice, or the capture threw). */
	readonly failedCaptures?: number;
	readonly endpoints: readonly EndpointPort[];
	/** Library parts the source renders that no port implements yet, with how many routes show them (only where a route renders the part itself, not in a shared region). */
	readonly unported: readonly { readonly part: string; readonly routes: number }[];
	/** Where the app's code builds a class with no fixed start (`${size}-text`, `[a, b].join('-')`): the stylesheet cut cannot see those classes, so their rules may be cut. */
	readonly unseenClassBuilders?: readonly string[];
	/**
	 * The cut stylesheets' bytes summed over the pages that link them: `before` the cut, `kept` after it, and of `kept`
	 * what the page's markup and code can match (`markup`), what more the old page showed at another viewport or under
	 * reduced motion (`viewports`), and what more only a control's use showed (`uses`).
	 */
	readonly stylesheetBytes?: { readonly before: number; readonly kept: number; readonly markup: number; readonly viewports: number; readonly uses: number };
	/** Recorded recharts charts convert could not place on their route: that route ships the chart without its tooltip, so the run fails. */
	readonly unplacedCharts: readonly { readonly route: string; readonly chart: string }[];
	/** Pages still drawing when capture's wait for their scripts ran out, by viewport: written from a mid-frame document. */
	readonly stillCapped: readonly { readonly route: string; readonly viewports: readonly string[] }[];
	/** The port's prefetch setting, chosen from how the original fetched pages ahead, and whether vite.config.ts carries it; `fromLastConvert` names the pages whose facts the last convert recorded from the same old page, and why this convert did not. */
	readonly prefetch?: PrefetchDecision & { readonly applied: boolean; readonly notApplied?: string; readonly fromLastConvert: readonly { readonly route: string; readonly why: string }[] };
}

/** Whether the run fails: no page written, a capture that failed loudly, or a recorded chart that is not on its page. */
export const convertFailed = (report: ConvertReport): boolean => !report.routes.length || Boolean(report.failedCaptures) || report.unplacedCharts.length > 0;

/** The page file a route is served from: `/` is `pages/index.tsui`, a path with routes under it is its folder's index. */
export function pageFile(pathname: string, folders: ReadonlySet<string>): string {
	const clean = pathname.replace(/\/+$/, '') || '/';
	if (clean === '/') return 'pages/index.tsui';
	const segments = clean.slice(1).split('/').map((s) => decodeURIComponent(s).replace(/[^\w.-]/g, '_'));
	return folders.has(clean) ? `pages/${segments.join('/')}/index.tsui` : `pages/${segments.join('/')}.tsui`;
}

function folderSet(pathnames: readonly string[]): Set<string> {
	const out = new Set<string>();
	for (const p of pathnames) {
		const parts = p.split('/').filter(Boolean);
		for (let i = 1; i < parts.length; i++) out.add(`/${parts.slice(0, i).join('/')}`);
	}
	return out;
}

function attrsOf(el: Element): Record<string, string> {
	return Object.fromEntries(el.attrs.map((a) => [a.prefix ? `${a.prefix}:${a.name}` : a.name, a.value]));
}

function selfReferences(attrs: Record<string, string>, origin: string): Record<string, string> | undefined {
	const out: Record<string, string> = {};
	for (const [name, value] of Object.entries(attrs)) if (value.startsWith(origin) && /^(\/|$|\?|#)/.test(value.slice(origin.length))) out[name] = value.slice(origin.length);
	return Object.keys(out).length ? out : undefined;
}

const hash = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 12);

export interface Prepared {
	/** The same-origin resources the page loads, for the byte-for-byte copy. */
	readonly resources: readonly string[];
	readonly htmlAttrs: Record<string, string>;
	readonly bodyAttrs: Record<string, string>;
	readonly head: HeadTag[];
	/** The body child the page renders; the others are the document's or the page's extras. */
	readonly root: Element;
	readonly before: Element[];
	readonly after: Element[];
	/** Templates of what controls reveal, by the element they go in. */
	readonly appends: Map<Element, string>;
	/** What controls portal to the end of the body, rendered hidden by the Document. */
	readonly layers: readonly PageLayer[];
	/** The page site components on the page that render their own layers, with the page's layers (their `Layers` export). */
	readonly siteLayers: readonly SiteComponent[];
	/** What copy controls write, by signature and occurrence. */
	readonly clipboard: Readonly<Record<string, string>>;
	/** The label a copy control took once it had copied, by the same key. */
	readonly copyLabels: Readonly<Record<string, string>>;
	/** Where the text a copy control wrote was shown (`Revealed.from` as `up tag nth`), by the same key: read again on each copy. */
	readonly copyFrom: Readonly<Record<string, string>>;
	/** The file each listed download control saved on the old page, by its signature#nth, as JSON ({ name, type, text }). */
	readonly downloads: Readonly<Record<string, string>>;
	/** The styles the old page's scripts injected after load, linked after the page so they never block its first paint. */
	readonly late: readonly string[];
	/** The paths of the web fonts only text below every first screen draws, whose faces wait for the page's scripts. */
	readonly lateFontPaths: readonly string[];
	/** The CSS of the page's own body <style> elements, in order, appended to its last head stylesheet instead of fetched apart. */
	readonly bodyCss: string[];
	/** The phone document's body and the written element each of its elements is, when the page holds phone copies. */
	readonly phone?: Pick<PhoneCopies, 'phone' | 'desktopOf' | 'widths'>;
}

// What a library's runtime adds around revealed content for focus handling; its Markless port adds its own.
const FOCUS_GUARD = /^data-[\w-]*focus-guard$|^aria-owns$/;

function elementAt(root: Element, path: readonly number[]): Element | undefined {
	let el: Element | undefined = root;
	for (const i of path) el = el ? elementChildren(el)[i] : undefined;
	return el;
}

// A use's own additions at the start of the body (Radix's focus guard) shift its recorded paths one along; a use made with
// another's content open was recorded after that one's.
function loadedInto(reveal: Reveal, into: readonly number[], opener?: Reveal): readonly number[] {
	const at = (r: Reveal) => r.added.flatMap((a) => (a.into === 'body' && a.before >= 0 ? [a.before] : []));
	const before = at(reveal).length || !opener ? at(reveal) : at(opener);
	if (!before.length || !into.length) return into;
	for (let at = 0; at <= into[0]!; at++) if (at + before.filter((b) => b <= at).length === into[0]) return [at, ...into.slice(1)];
	return into;
}

function templateMarkup(reveal: Reveal, added: Reveal['added'][number], dropped: (what: string) => void): string {
	if (added.into === 'download') return '';
	if (added.into === 'clipboard') return `<template data-mm-reveal=${JSON.stringify(reveal.key)} data-mm-into="clipboard">{${JSON.stringify(added.html)}}</template>`;
	const fragment = parseFragment(added.html);
	const kept = childrenOf(fragment as unknown as Element).filter((n): n is Element => isElement(n) && !n.attrs.some((a) => FOCUS_GUARD.test(a.name)));
	if (!kept.length) return '';
	const inner = kept.map((el) => emitElement(el, { dropped, bind: (e) => bindParts(e, templatePorts) })).join('');
	const placed = placement(kept);
	return `<template${placed} data-mm-reveal=${JSON.stringify(reveal.key)} data-mm-into=${JSON.stringify(typeof added.into === 'string' ? added.into : 'self')} data-mm-before="${added.before}" data-mm-action="${reveal.action}" data-mm-viewport="${reveal.viewport}">${inner}</template>`;
}

let placementResolver: PartResolver | undefined;
const dayPickerIn = (binding: Binding | undefined) => {
	if (binding) templatePorts.add('day-picker');
	return binding;
};
/**
 * The ports the converted markup uses, and which routes each is for: what is emitted for some routes (a page, the layers
 * it portals, a region pages share) is theirs; what a plan puts on Markless state is the routes whose markup that plan
 * binds; anything else (the document, the body's shared children) is every page's.
 */
export class RoutedPorts extends Set<string> {
	/** The routes the markup being emitted is for; none while emitting what every page renders. */
	routes: readonly string[] | undefined;
	private readonly own = new Map<string, Set<string>>();
	private readonly everywhere = new Set<string>();
	private readonly planned = new Set<string>();
	override add(module: string): this {
		super.add(module);
		if (this.routes) for (const route of this.routes) this.give(route, module);
		else this.everywhere.add(module);
		return this;
	}
	/** A port a plan needs: it is the routes' whose markup the plan's binding is emitted for, or every page's if none. */
	plan(module: string): void {
		super.add(module);
		this.planned.add(module);
	}
	/** The ports these routes' pages can use. */
	of(routes: readonly string[]): Set<string> {
		const given = new Set([...this.own.values()].flatMap((s) => [...s]));
		const unplaced = [...this.planned].filter((m) => !given.has(m));
		return new Set([...this.everywhere, ...unplaced, ...routes.flatMap((r) => [...(this.own.get(r) ?? [])])]);
	}
	override clear(): void {
		super.clear();
		this.own.clear();
		this.everywhere.clear();
		this.planned.clear();
		this.routes = undefined;
	}
	private give(route: string, module: string): void {
		(this.own.get(route) ?? this.own.set(route, new Set()).get(route)!).add(module);
	}
}
// Ports the parts inside revealed content need (a command palette exists only in its template).
const templatePorts = new RoutedPorts();
const isRadixTab = (el: Element) => attr(el, 'role') === 'tab' && portFor(el) === 'radix/roving';
const isRadixDisclosure = (el: Element) => portFor(el) === 'radix/disclosure-motion';
// Tabs that render only the chosen panel: Base UI's, and React Aria's (whose markup carries data-rac).
const isBaseTab = (el: Element) => attr(el, 'role') === 'tab' && (/^base-ui-/.test(attr(el, 'id') ?? '') || attr(el, 'data-rac') !== undefined);
// The panel each Base UI tab showed when chosen on the old page (Base UI renders only the chosen one).
const basePanels = new Map<Element, { attrs: Record<string, string>; inner: string }>();
// What the old page put in a Radix tab panel when its tab was chosen, as tsrx, by panel id (TabsPlan renders it on state).
const panelContent = new Map<Element, string>();
// The attributes elsewhere on the page each Radix tab's use set, by tab (TabsPlan binds those that follow its value).
const tabChanges = new Map<Element, TabChange[]>();

// The offsets a positioned part gets from the source (Radix's sideOffset and alignOffset), written on its template; the
// side and alignment are the content's own data-side and data-align.
function placement(kept: readonly Element[]): string {
	if (!placementResolver) return '';
	for (const root of kept) {
		for (const el of [root, ...walkAll(root)]) {
			if ((attr(el, 'data-trigger') !== undefined || attr(el, 'role') === 'tooltip') && attr(el, 'data-rac') !== undefined) return racPlacement(el, placementResolver);
			const slot = attr(el, 'data-slot');
			if (!slot || attr(el, 'data-side') === undefined) continue;
			// The offsets of the library whose markup the element carries: Base UI's tooltip popup and Radix's tooltip
			// content share a data-slot, with defaults of 4 and 0.
			const own = candidatesOf(el, placementResolver);
			for (const c of own.length ? own : placementResolver.candidates(slot)) {
				// A slot a wrapper renders another wrapper with (a submenu's content) has that site's offsets.
				const side = placementResolver.forwardedProp?.(slot, 'sideOffset', c.library) ?? placementResolver.prop(c.library, c.export, 'sideOffset');
				const align = placementResolver.forwardedProp?.(slot, 'alignOffset', c.library) ?? placementResolver.prop(c.library, c.export, 'alignOffset');
				if (side === undefined && align === undefined) continue;
				return `${side !== undefined ? ` data-mm-side-offset="${side}"` : ''}${align !== undefined ? ` data-mm-align-offset="${align}"` : ''}`;
			}
		}
	}
	return '';
}

// React Aria's Popover and Tooltip: the side is the content's own data-placement; the alignment along it is where the
// trigger's anchor point sat (--trigger-anchor-point: at the start, the middle or the end of --trigger-width); the
// offsets are the source's where it renders the part with this element's data-slot.
export function racPlacement(el: Element, resolver: PartResolver): string {
	// What this instance was given (convert's instance props): taken off the element, written on its layer.
	const given = (name: string) => {
		const value = attr(el, name);
		el.attrs = el.attrs.filter((a) => a.name !== name);
		return value;
	};
	const ownPlacement = given('data-mm-placement');
	const ownOffset = given('data-mm-offset');
	const ownCross = given('data-mm-cross-offset');
	const style = attr(el, 'style') ?? '';
	const side = attr(el, 'data-placement') ?? 'bottom';
	const [x = 0, y = 0] = (/--trigger-anchor-point:\s*(-?[\d.]+)px\s+(-?[\d.]+)px/.exec(style) ?? []).slice(1).map(Number);
	const width = Number(/--trigger-width:\s*([\d.]+)px/.exec(style)?.[1] ?? NaN);
	const along = side === 'top' || side === 'bottom' ? (Math.abs(x) < 1 ? ' left' : !Number.isNaN(width) && Math.abs(x - width / 2) < 1 ? '' : !Number.isNaN(width) && Math.abs(x - width) < 1 ? ' right' : '') : Math.abs(y) < 1 ? ' top' : '';
	const slot = attr(el, 'data-slot');
	const own = candidatesOf(el, resolver).filter((c) => c.library === 'react-aria-components');
	const read = (prop: string) => {
		for (const c of own) {
			const value = (slot ? resolver.slotProp?.(c.library, c.export, slot, prop) : undefined) ?? resolver.prop(c.library, c.export, prop);
			if (value !== undefined && /^-?\d+(\.\d+)?$/.test(value)) return value;
		}
		return undefined;
	};
	const number = (v: string | undefined) => (v !== undefined && /^-?\d+(\.\d+)?$/.test(v) ? v : undefined);
	const offset = number(ownOffset) ?? read('offset');
	const cross = number(ownCross) ?? read('crossOffset');
	if (ownPlacement && /^(top|bottom|left|right|start|end)( (top|bottom|left|right|start|end|center))?$/.test(ownPlacement)) return ` data-mm-placement="${ownPlacement}"${offset !== undefined ? ` data-mm-offset="${offset}"` : ''}${cross !== undefined ? ` data-mm-cross-offset="${cross}"` : ''}`;
	return ` data-mm-placement="${side}${along}"${offset !== undefined ? ` data-mm-offset="${offset}"` : ''}${cross !== undefined ? ` data-mm-cross-offset="${cross}"` : ''}`;
}

// Every element under `root` in document order, `root` not among them, into one list (not a list per level, copied up).
function walkAll(root: Element): Element[] {
	const out: Element[] = [];
	const under = (el: Element) => {
		for (const child of childrenOf(el)) {
			if (!isElement(child)) continue;
			out.push(child);
			under(child);
		}
	};
	under(root);
	return out;
}

// The same signature as the capture computes in the page: tag, data-slot and text.
function sigOf(el: Element, skip?: ReadonlySet<Element>): string {
	return `${el.tagName}|${attr(el, 'data-slot') ?? ''}|${signatureText(el, skip)}`;
}

function textOf(node: Element, skip?: ReadonlySet<Element>): string {
	return childrenOf(node)
		.map((n) => (n.nodeName === '#text' ? (n as unknown as { value: string }).value : isElement(n) && n.tagName !== 'template' && !skip?.has(n) ? textOf(n, skip) : ''))
		.join('');
}

// What convert put into a closed panel of the page from a reveal (content holding a Collapsible of its own): the old page as
// it loaded had none of it, so an element is found by the text it had then too.
const insertedContent = new Set<Element>();

// What the old page portaled to the end of the body on use (a dialog, a menu, a select), for the page being prepared:
// rendered by Markless, hidden and in its closed state, marked with the control's key.
interface PageLayer {
	readonly key: string;
	readonly markup: string;
	readonly shell: string;
	readonly fill: string;
	readonly declare?: readonly string[];
	readonly imports?: readonly string[];
	/** Its top elements, and its markup written again with another plan's bindings (an app component's state that reaches it). */
	readonly tops?: readonly Element[];
	readonly again?: (declarations: string[], bind: (el: Element) => Binding | undefined) => string;
}
let currentLayers: PageLayer[] = [];
// A layer's texts, one copy of each: a layer every page writes alike (a palette in the header) is held once until the pages are written, not once per page.
let oneCopy = oneCopyOf();
// A layer's elements are kept for the React state plan only when some app component's state reaches a Portal.
let keepLayerTrees = false;
const holdsLayer = (nodes: readonly StateNode[]): boolean => nodes.some((n) => n.kind === 'layer' || (n.kind === 'element' && holdsLayer(n.children ?? [])) || (n.kind === 'if' && holdsLayer([...n.then, ...n.else])));
let siteComponents: readonly SiteComponent[] = [];
// What a carried handler's library calls become on the page being emitted (set once the notification plan has placed its toasters).
let portedCall: (el: Element, port: string) => PortedCall | undefined = () => undefined;
let currentRoute = '';
let layerPickers: ((route: string, reveal: Reveal, kept: readonly Element[]) => { readonly bind: (el: Element) => Binding | undefined; readonly declare: readonly string[] } | undefined) | undefined;
// What declared states change inside the popovers they open on the route being prepared, by the popover's reveal key.
let popoverEdits: { readonly marks: ReadonlyMap<string, readonly PopoverMark[]>; readonly bind: (el: Element, inPage: boolean) => Binding | undefined } | undefined;
// The TanStack tables whose visibility menus are layers (convert's TablePlan): their items bind the table's shared state.
let layerTables: TablePlan | undefined;
// The React Aria calendars the popovers of the route being prepared show (convert's RacCalendarPlan, set per route).
let racLayer: { readonly plan: RacCalendarPlan; readonly captured: ReadonlyMap<string, CapturedCalendars>; readonly messages: (locale: string) => CalendarMessages | undefined; route: string } | undefined;
// What choosing each option of a control's layer did (Base UI Select's hidden input value, the text its trigger showed),
// by page and layer key, and option text.
let optionValues: Record<string, Record<string, Choice>> = {};
// What choosing each option of a control's layer did (where it went, what it copied), by layer key and option text.
let layerChoices: Record<string, Record<string, Choice>> = {};
// What the old page's copy controls wrote, by the control's signature and occurrence.
let currentClipboard: Record<string, string> = {};
// The label each copy control took once it had copied, where it changed (a message's Copy reads Copied).
let currentCopyLabels: Record<string, string> = {};
// Where the text each copy control wrote was shown, where it was an element's text.
let currentCopyFrom: Record<string, string> = {};
let currentDownloads: Record<string, string> = {};
// Routes with a block that waits for the load event to render (its web font is fetched after the load).
const lateFontPages = new Set<string>();
let fontPreloadCount = 0;
// Containers a control replaces its content in (View Code): the content it then shows, rendered hidden beside.
const replaced = new Map<Element, { key: string; trigger: Element; markup: string }>();
const replacedParts = new Map<Element, Binding>();
const unplaced: string[] = [];
const triggerKeys = new Map<Element, string>();
// By route, a control inside inserted markup whose layer is another's alike, by its reveal's key: the key of the layer written.
const withinAliases = new Map<string, Map<string, string>>();
// Layers the old page mounted inside markup a state inserted, beside their control (a popover rendered in its panel), by route
// and LAYER_AT id: written where that markup is, in place.
const insertedLayers = new Map<string, { markup: string; declare: readonly string[] }>();
const insertedLayersUsed = new Set<string>();
// Layers the old page mounted inside the page (a menu not portaled), by the element it mounted them in.
const inPlaceLayers = new Map<Element, { before: Element | null; markup: string; declare: readonly string[] }[]>();
const withInPlace = (el: Element, binding: Binding | undefined): Binding | undefined => {
	const opened = inPlaceLayers.get(el);
	return opened ? mergeBindings(binding, { inserts: opened.map((o) => ({ before: o.before, markup: o.markup })), declare: opened.flatMap((o) => o.declare) }) : binding;
};
// Content disclosures mounted inside the page on opening, by trigger: rendered by Markless in an arm where they went.
const inserted: { trigger: Element; parent: Element; before: Element | null; markup: string; nodes?: readonly Element[]; panelId?: string; panelDepth?: number }[] = [];

/**
 * Radix Select mounts the indicator only in the checked option: every other option of a captured listbox gets a hidden
 * copy where its own indicator would go (the option's empty first span), so choosing one only switches `hidden`.
 */
function selectIndicators(top: Element): void {
	for (const listbox of [top, ...walkAll(top)]) {
		if (attr(listbox, 'role') !== 'listbox' || attr(listbox, 'data-slot') !== 'select-content') continue;
		const optionsOf = walkAll(listbox).filter((o) => attr(o, 'role') === 'option');
		const holder = (o: Element) => elementChildren(o).find((c) => c.tagName === 'span' && !attr(c, 'id'));
		const checked = optionsOf.find((o) => attr(o, 'data-state') === 'checked');
		const indicator = checked && holder(checked) && elementChildren(holder(checked)!)[0];
		if (!indicator) continue;
		indicator.attrs = [...indicator.attrs, { name: 'data-mm-indicator', value: '' }];
		for (const o of optionsOf) {
			const h = holder(o);
			if (o === checked || !h || elementChildren(h).length) continue;
			const copy = parseFragment(outer(indicator)).childNodes[0] as unknown as Element;
			copy.attrs = [...copy.attrs, { name: 'hidden', value: '' }];
			copy.parentNode = h as never;
			h.childNodes.push(copy as never);
		}
	}
}

/**
 * Base UI Combobox mounts an item's indicator only while it is selected: every other item of a captured list gets a
 * hidden copy of a selected one's, so choosing one only switches `hidden`.
 */
const comboboxIndicatorOf = (o: Element) => elementChildren(o).find((c) => c.tagName === 'span' && attr(c, 'aria-hidden') === 'true');
/** A selected Base UI Combobox item's indicator from any captured list: shadcn's ComboboxItem renders the same one in every list. */
export function comboboxIndicatorIn(tops: readonly Element[]): Element | undefined {
	for (const top of tops) for (const list of [top, ...walkAll(top)]) if (attr(list, 'data-slot') === 'combobox-list') for (const o of walkAll(list)) if (attr(o, 'role') === 'option' && comboboxIndicatorOf(o)) return comboboxIndicatorOf(o);
	return undefined;
}
let comboboxIndicatorFallback: Element | undefined;

export function comboboxIndicators(top: Element, fallback: Element | undefined = comboboxIndicatorFallback): void {
	for (const list of [top, ...walkAll(top)]) {
		if (attr(list, 'data-slot') !== 'combobox-list') continue;
		const items = walkAll(list).filter((o) => attr(o, 'role') === 'option');
		const indicatorOf = comboboxIndicatorOf;
		// A list no item was selected in when captured takes the indicator another list of the site showed.
		const template = items.map(indicatorOf).find((i) => i !== undefined) ?? fallback;
		if (!template) continue;
		for (const o of items) {
			const own = indicatorOf(o);
			if (own) {
				own.attrs = [...own.attrs.filter((a) => a.name !== 'data-mm-indicator'), { name: 'data-mm-indicator', value: '' }];
				continue;
			}
			const copy = parseFragment(outer(template)).childNodes[0] as unknown as Element;
			copy.attrs = [...copy.attrs.filter((a) => a.name !== 'data-selected' && a.name !== 'hidden' && a.name !== 'data-mm-indicator'), { name: 'hidden', value: '' }, { name: 'data-mm-indicator', value: '' }];
			copy.parentNode = o as never;
			o.childNodes.push(copy as never);
		}
	}
}

const textNodes = (el: Element) => el.childNodes.filter((n) => n.nodeName === '#text') as unknown as { value: string }[];

/**
 * Base UI Combobox with several values shows a chip per chosen item, mounted as it is chosen: the chips container gets a
 * hidden chip for every item of the list its input opens (from the old page's own chip), named by the item's text
 * (data-mm-chip), so choosing and removing only switch `hidden`.
 */
function comboboxChips(doc: Document, reveals: readonly Reveal[]): void {
	for (const chips of walk(body(doc))) {
		if (attr(chips, 'data-slot') !== 'combobox-chips') continue;
		const input = walkAll(chips).find((e) => attr(e, 'role') === 'combobox');
		const reveal = input && reveals.find((r) => r.key === attr(input, 'id'));
		const own = elementChildren(chips).filter((c) => attr(c, 'data-slot') === 'combobox-chip');
		const template = own[0];
		if (!reveal || !template) continue;
		const named = (chip: Element) => textNodes(chip).map((t) => t.value).join('').trim();
		const options = new Set<string>();
		for (const a of reveal.added) for (const o of walkAll(parseFragment(a.html) as unknown as Element)) if (attr(o, 'role') === 'option') options.add(textOf(o).trim());
		const shown = new Set(own.map(named));
		for (const chip of own) chip.attrs = [...chip.attrs.filter((a) => a.name !== 'data-mm-chip'), { name: 'data-mm-chip', value: named(chip) }];
		let after = own[own.length - 1]!;
		for (const text of options) {
			if (shown.has(text)) continue;
			const copy = parseFragment(outer(template)).childNodes[0] as unknown as Element;
			const first = textNodes(copy)[0];
			if (!first) continue;
			first.value = text;
			copy.attrs = [...copy.attrs.filter((a) => a.name !== 'data-mm-chip' && a.name !== 'hidden'), { name: 'hidden', value: '' }, { name: 'data-mm-chip', value: text }];
			copy.parentNode = chips as never;
			chips.childNodes.splice(chips.childNodes.indexOf(after as never) + 1, 0, copy as never);
			after = copy;
		}
	}
}

// React Aria renders a selectable item's check only while it is selected: a listbox option's in its last span, a
// menu checkbox or radio item's in its *-indicator span; Radix's and Base UI's menus render a checkbox or radio item's
// indicator only while it is checked too, in the same span. Each empty one gets a hidden copy of a selected sibling's, so
// the port only shows it (data-mm-indicator) when the item is chosen.
export function selectionIndicators(top: Element): void {
	for (const collection of [top, ...walkAll(top)]) {
		const role = attr(collection, 'role');
		if (role !== 'menu' && (role !== 'listbox' || attr(collection, 'data-rac') === undefined)) continue;
		const kinds = role === 'listbox' ? ['option'] : ['menuitemcheckbox', 'menuitemradio'];
		for (const kind of kinds) {
			const items = walkAll(collection).filter((o) => attr(o, 'role') === kind);
			const holder = (o: Element) => {
				const spans = elementChildren(o).filter((c) => c.tagName === 'span');
				return role === 'listbox' ? spans[spans.length - 1] : spans.find((c) => /-indicator$/.test(attr(c, 'data-slot') ?? ''));
			};
			const on = (o: Element) => (role === 'listbox' ? attr(o, 'aria-selected') === 'true' : attr(o, 'aria-checked') === 'true');
			const checked = items.find((o) => on(o) && holder(o) && elementChildren(holder(o)!).length);
			const indicator = checked && elementChildren(holder(checked)!)[0];
			if (!indicator) continue;
			const mark = (el: Element) => {
				if (attr(el, 'data-mm-indicator') === undefined) el.attrs = [...el.attrs, { name: 'data-mm-indicator', value: '' }];
			};
			const html = outer(indicator);
			for (const o of items) {
				const h = holder(o);
				if (!h) continue;
				if (on(o)) {
					for (const c of elementChildren(h)) mark(c);
					continue;
				}
				if (elementChildren(h).length) continue;
				const copy = parseFragment(html).childNodes[0] as unknown as Element;
				mark(copy);
				copy.attrs = [...copy.attrs.filter((a) => a.name !== 'hidden'), { name: 'hidden', value: '' }];
				copy.parentNode = h as never;
				h.childNodes.push(copy as never);
			}
		}
	}
}

/** A portal's nodes in their closed state: data-state="closed", data-closed for data-open, hidden, and the control's key. */
/** A React Aria listbox's markup with what it renders when empty appended, hidden and marked data-mm-empty. */
function withEmptyState(html: string, empty: string): string {
	const frag = parseFragment(html) as unknown as Element;
	const listbox = [...walk(frag)].find((e) => (attr(e, 'role') === 'listbox' || attr(e, 'role') === 'menu') && attr(e, 'data-rac') !== undefined);
	if (!listbox) return html;
	appendEmptyState(listbox, empty);
	return serialize(frag as never);
}

/** Appends what a React Aria collection renders when empty, hidden and marked data-mm-empty. */
function appendEmptyState(collection: Element, empty: string): void {
	if (childrenOf(collection).some((c) => isElement(c) && attr(c, 'data-mm-empty') !== undefined)) return;
	for (const node of childrenOf(parseFragment(empty) as unknown as Element).filter(isElement)) {
		node.attrs = [...node.attrs.filter((a) => a.name !== 'hidden'), { name: 'hidden', value: '' }, { name: 'data-mm-empty', value: '' }];
		node.parentNode = collection as never;
		collection.childNodes.push(node as never);
	}
}

/**
 * A multiple-selection React Aria ComboBox's chips (a TagGroup of what is chosen): one per option, in the options'
 * order, those not chosen hidden, so choosing shows a chip rather than inserting one. New chips copy the first.
 */
function racChips(page: Element, reveal: Reveal): void {
	const html = reveal.added.find((a) => a.html.includes('data-trigger="ComboBox"') && a.html.includes('aria-multiselectable="true"'))?.html;
	const input = html && locator(page)(reveal.sig!, reveal.nth ?? 0);
	if (!input || input.tagName !== 'input') return;
	const options = [...walk(parseFragment(html) as unknown as Element)].filter((e) => attr(e, 'role') === 'option' && attr(e, 'data-key') !== undefined).map((o) => ({ key: attr(o, 'data-key')!, text: textOf(o).trim() }));
	let scope = input.parentNode as Element | undefined;
	let grid: Element | undefined;
	for (; scope && isElement(scope as never) && !grid; scope = scope.parentNode as Element | undefined) grid = [...walk(scope)].find((e) => attr(e, 'role') === 'grid' && attr(e, 'data-rac') !== undefined);
	if (!grid || !options.length) return;
	const chips = elementChildren(grid).filter((e) => attr(e, 'role') === 'row');
	const model = chips[0];
	if (!model || chips.some((c) => !options.some((o) => o.key === attr(c, 'data-key')))) return;
	const modelKey = attr(model, 'data-key')!;
	const modelText = options.find((o) => o.key === modelKey)!.text;
	const rows = options.map((o, i) => {
		const own = chips.find((c) => attr(c, 'data-key') === o.key);
		if (own) return own;
		const copy = childrenOf(parseFragment(outer(model)) as unknown as Element).find(isElement)!;
		for (const el of [copy, ...walkAll(copy)]) {
			el.attrs = el.attrs.map((a) => (a.name === 'data-key' ? { ...a, value: o.key } : a.name === 'id' || a.name === 'aria-labelledby' ? { ...a, value: a.value.split(/(\s+)/).map((t) => (t.trim() ? `${t}-${i}` : t)).join('') } : a));
			for (const c of childrenOf(el)) if (c.nodeName === '#text' && (c as unknown as { value: string }).value.trim() === modelText) (c as unknown as { value: string }).value = (c as unknown as { value: string }).value.replace(modelText, o.text);
		}
		copy.attrs = [...copy.attrs, { name: 'hidden', value: '' }];
		return copy;
	});
	const others = childrenOf(grid).filter((c) => !(isElement(c) && attr(c, 'role') === 'row'));
	grid.childNodes = [...others, ...rows].map((n) => ((n as { parentNode: unknown }).parentNode = grid, n)) as never;
}

// What each page's React Aria Autocomplete collections show once nothing matches, by the input's signature.
const racPageEmpties = new Map<string, readonly ComboboxEmpty[]>();

/** Replaces every whitespace-separated token of every attribute that `rename` names. */
function renameIds(els: readonly Element[], rename: ReadonlyMap<string, string>): void {
	if (!rename.size) return;
	for (const el of els)
		for (const a of el.attrs) {
			if (!a.value) continue;
			if (a.name === 'id' && rename.has(a.value)) renamedFrom(el, a.value);
			a.value = a.value.split(/(\s+)/).map((t) => rename.get(t) ?? t).join('');
		}
}

/**
 * The element of an inserted disclosure its motion runs from: a root with an id, else the element its trigger names
 * (Radix NavigationMenu's content inside its viewport), with how many ancestors up to the root close with it.
 */
function panelOf(kept: readonly Element[], controls: string | undefined): { panelId?: string; panelDepth?: number } {
	const own = kept.map((e) => attr(e, 'id')).find(Boolean);
	if (own) return { panelId: own };
	for (const top of kept) {
		const named = controls ? walkAll(top).find((el) => attr(el, 'id') === controls) : undefined;
		if (!named) continue;
		let depth = 0;
		for (let n = named; n !== top && n.parentNode; n = n.parentNode as Element) depth++;
		return { panelId: controls!, panelDepth: depth };
	}
	return {};
}

const layerElements = (added: Reveal['added'][number]) => childrenOf(parseFragment(added.html) as unknown as Element).filter((n): n is Element => isElement(n) && !n.attrs.some((a) => FOCUS_GUARD.test(a.name)));

// A page rule or the element's own style that sets a closed layer's display (through its ancestors' copies or not), or the display of what a state hides inside a layer, outranks the browser's [hidden]; an ancestor copy with no open layer in it is out of the accessibility tree.
const HIDDEN_LAYER_CSS = '[data-mm-layer][hidden], [data-mm-shown-with][hidden], [data-mm-shown-in][hidden] { display: none !important; }\n[data-mm-ancestor]:not(:has([data-mm-layer]:not([hidden]))) { display: none !important; }';

// Copies keep what a selector matches and the role and name that place the open layer in its region, but no id or focus of their own, and make no box: the layer places itself.
const ANCESTOR_ARIA = new Set(['aria-label', 'aria-labelledby', 'aria-roledescription']);
const ancestorKeeps = (name: string) => name !== 'id' && name !== 'tabindex' && (!name.startsWith('aria-') || ANCESTOR_ARIA.has(name));

/** A body layer that mounted inside markup a state inserted, in copies of the elements it mounted under (data-mm-ancestor), so rules scoped to them still match. */
function underAncestors(markup: string, ancestors: readonly string[] | undefined, dropped: (what: string) => void): string {
	if (!markup || !ancestors?.length) return markup;
	return ancestors.reduceRight((inner, html) => {
		const el = elementChildren(parseFragment(html) as unknown as Element)[0];
		if (!el) return inner;
		const style = attr(el, 'style')?.trim();
		el.attrs = [...el.attrs.filter((a) => ancestorKeeps(a.name) && a.name !== 'style'), { name: 'style', value: style ? `${style}${style.endsWith(';') ? '' : ';'} display: contents` : 'display: contents' }, { name: 'data-mm-ancestor', value: '' }];
		return emitElement(el, { dropped, bind: (x) => (x === el ? { children: inner } : undefined) });
	}, markup);
}

/**
 * A layer as tsrx; its shell (the same with its largest content emptied and marked with LAYER_FILL); and that content as
 * HTML, for a layer served as a file: the shell renders at once on use, the content when the file lands.
 */
/**
 * A switcher menu (its items recorded as changing their trigger): what each choice shows that is not text, as markup
 * the page already holds, hidden until chosen. The trigger's SVGs that differ between choices (a team's logo) get each
 * variant after them, and each item names the variants it shows; the check mark only the current item has is put in
 * every item, hidden but on that one. The menu part shows and hides them; Markless's nodes stay where it rendered them.
 */
function switcherVariants(menu: Element, values: Readonly<Record<string, Choice>> | undefined, trigger: Element | undefined): void {
	const items = [menu, ...walkAll(menu)].filter((el) => attr(el, 'role') === 'menuitem' && values?.[textContent(el).trim()]?.trigger);
	if (items.length < 2) return;
	const shown = items.map((el) => values![textContent(el).trim()]!.trigger!);
	const marks = items.map((el) => childrenOf(el).filter(isElement).filter((c) => c.tagName === 'svg'));
	const marked = marks.map((m) => m.length).filter((n, _, all) => n > Math.min(...all));
	if (marked.length === 1) {
		const at = marks.findIndex((m) => m.length > Math.min(...marks.map((x) => x.length)));
		const mark = marks[at]!.at(-1)!;
		mark.attrs = [...mark.attrs, { name: 'data-mm-chosen-mark', value: '' }];
		items.forEach((item, i) => {
			if (i === at) return;
			const copy = (childrenOf(parseFragment(outer(mark)) as unknown as Element).filter(isElement)[0])!;
			copy.attrs = [...copy.attrs.filter((a) => a.name !== 'hidden'), { name: 'hidden', value: '' }];
			copy.parentNode = item as never;
			item.childNodes.push(copy as never);
		});
	}
	const inSvg = (e: Element) => {
		for (let p = e.parentNode as Element | null; p && 'tagName' in p; p = p.parentNode as Element | null) if (p.tagName === 'svg') return true;
		return false;
	};
	const own = trigger ? [...walk(trigger)].filter((e) => e.tagName === 'svg' && !inSvg(e)) : [];
	if (!trigger || shown.some((t) => t.svg.length !== own.length)) return;
	const picks = items.map(() => [] as [number, number][]);
	own.forEach((svg, i) => {
		const variants = [...new Set(shown.map((t) => t.svg[i]!))];
		if (variants.length < 2) return;
		svg.attrs = [...svg.attrs, { name: 'data-mm-variant-of', value: String(i) }, { name: 'data-mm-variant', value: 'own' }];
		const parent = svg.parentNode as Element;
		const at = parent.childNodes.indexOf(svg as never) + 1;
		const nodes = variants.map((markup, n) => {
			const el = (childrenOf(parseFragment(markup) as unknown as Element).filter(isElement)[0])!;
			el.attrs = [...el.attrs.filter((a) => a.name !== 'hidden'), { name: 'hidden', value: '' }, { name: 'data-mm-variant-of', value: String(i) }, { name: 'data-mm-variant', value: String(n) }];
			el.parentNode = parent as never;
			return el;
		});
		parent.childNodes.splice(at, 0, ...(nodes as never[]));
		shown.forEach((t, k) => picks[k]!.push([i, variants.indexOf(t.svg[i]!)]));
	});
	items.forEach((item, k) => {
		if (picks[k]!.length) item.attrs = [...item.attrs, { name: 'data-mm-trigger-svg', value: JSON.stringify(picks[k]) }];
	});
}

/**
 * cmdk mounts what a Command in a layer holds each time the layer opens. The part tells the page when that unmounts and when
 * it may mount again (mmunmount, mmmount on the root), so each opening shows a new input and list, at the top, nothing selected.
 */
function remountedCommand(own: Binding | undefined, n: number): Binding | undefined {
	if (own?.replace !== undefined) return own;
	const mounted = `commandMounted${n}`;
	return mergeBindings(own, { declare: [`let ${mounted} = state(true);`], extra: [`onMmunmount={() => (${mounted} = false)}`, `onMmmount={() => (${mounted} = true)}`], wrap: (children) => `@if (${mounted}) { <>${own?.wrap ? own.wrap(children) : children}</> }` });
}

function layerMarkup(reveal: Reveal, added: Reveal['added'][number], dropped: (what: string) => void, rename: ReadonlyMap<string, string> = new Map(), kept: Element[] = layerElements(added), trigger?: Element, inside?: (el: Element) => Binding | undefined): { markup: string; shell: string; fill: string; declare: string[]; site?: SiteComponent; again?: PageLayer['again'] } {
	// A calendar in the layer is bound on the view its opener shares (DayPickerPlan.layer): read before ids are renamed.
	const pickers = layerPickers?.(currentRoute, reveal, kept);
	const tableMenu = layerTables?.layer(currentRoute, reveal, kept);
	markCompositions(kept);
	markHandlers(kept);
	const placed = placement(kept);
	for (const top of kept) renameIds([top, ...walkAll(top)], rename);
	const key = rename.get(reveal.key) ?? reveal.key;
	const extra = placed ? placed.trim().split(/\s+(?=data-)/) : [];
	const values = optionValues[`${currentRoute}|${reveal.key}`];
	for (const top of kept) {
		for (const el of [top, ...walkAll(top)]) {
			atRest(el);
			const text = attr(el, 'role') === 'option' ? textContent(el).trim() : undefined;
			const chosen = values && text !== undefined ? values[text] : undefined;
			if (chosen?.value !== undefined) el.attrs = [...el.attrs.filter((a) => a.name !== 'data-mm-value'), { name: 'data-mm-value', value: chosen.value }];
			if (chosen?.shown !== undefined && chosen.shown !== text) el.attrs = [...el.attrs.filter((a) => a.name !== 'data-mm-text'), { name: 'data-mm-text', value: chosen.shown }];
			const shows = values && attr(el, 'role') === 'menuitem' ? values[textContent(el).trim()]?.trigger : undefined;
			if (shows !== undefined) el.attrs = [...el.attrs.filter((a) => a.name !== 'data-mm-trigger-text'), { name: 'data-mm-trigger-text', value: JSON.stringify(shows.text) }];
			markChosenHref(el, values);
		}
		switcherVariants(top, values, trigger);
		selectIndicators(top);
		comboboxIndicators(top);
		selectionIndicators(top);
		top.attrs = [...top.attrs.filter((a) => a.name !== 'hidden'), { name: 'hidden', value: '' }, { name: 'data-mm-layer', value: key }, ...(reveal.viewport !== 'desktop' ? [{ name: 'data-mm-viewport', value: reveal.viewport }] : [])];
	}
	// A calendar the popover shows is Markless state of the layer's own component, which is then never a served file.
	const captured = racLayer && reveal.sig ? racLayer.captured.get(racLayer.route) : undefined;
	if (racLayer && captured && reveal.sig && racLayer.plan.addLayer(racLayer.route, captured, racLayer.messages, { sig: reveal.sig, nth: reveal.nth ?? 0 }, kept)) templatePorts.add('react-aria/calendar');
	for (const port of triggerPorts(kept)) templatePorts.add(port);
	const declarations: string[] = [];
	const hollow = hollowOf(kept);
	const copies = layerChoices[reveal.key];
	const copying = kept.some((top) => [top, ...walkAll(top)].some((x) => copyBinding(x, copies) || scrollBinding(x, copies)));
	// A Command whose items a state plan binds (a table's facet filter) reads that state from inside the @if, which Markless cannot render again.
	const stateBound = (x: Element) => [x, ...walkAll(x)].some((d) => racLayer?.plan.bind(d) || pickers?.bind(d) || tableMenu?.bind(d));
	const commands = kept.flatMap((top) => [top, ...walkAll(top)]).filter((x) => attr(x, 'cmdk-root') !== undefined && !siteComponentOf(x, siteComponents) && !stateBound(x));
	const emit = (shell: boolean, into = declarations, more?: (el: Element) => Binding | undefined) =>
		kept
			.map((top) =>
				emitElement(top, {
					dropped,
					declarations: into,
					bind: (x) => {
						const own = mergeBindings(mergeBindings(mergeBindings(mergeBindings(mergeBindings(racLayer?.plan.bind(x), mergeBindings(x === top ? mergeBindings(bindParts(x, templatePorts), extra.length ? { extra } : undefined) : bindParts(x, templatePorts), dayPickerIn(pickers?.bind(x)))), mergeBindings(tableMenu?.bind(x), mergeBindings(copyBinding(x, copies), scrollBinding(x, copies)))), carriedBinding(x, announced, false, portedCall)), inside?.(x)), more?.(x));
						const command = commands.indexOf(x);
						const bound = withInPlace(x, command < 0 ? own : remountedCommand(own, command));
						return shell && x === hollow ? mergeBindings(bound, { children: '', extra: [`data-mm-layer-fill="${LAYER_FILL}"`] }) : bound;
					},
				}),
			)
			.join('');
	const markup = emit(false);
	const sited = kept.flatMap((top) => [top, ...walkAll(top)]).flatMap((el) => {
		const site = siteComponentOf(el, siteComponents);
		return site ? [{ el, site }] : [];
	})[0];
	if (sited) {
		if (declarations.length || copying || !hollow || !walkAll(sited.el).includes(hollow)) throw new Error(`${currentRoute}: ${sited.site.component} stands in for an element of a layer that does not hold the layer's largest content, or holds state`);
		// Markless renders this shell, so the component in it runs: the page holds it, and the file only the content.
		const shell = kept
			.map((top) =>
				emitElement(top, {
					dropped,
					bind: (x) => {
						if (x === sited.el) return { replace: `<${componentName(sited.site)} fill="${LAYER_FILL}" />` };
						const own = x === top ? mergeBindings(bindParts(x, templatePorts), { extra: [...extra, `data-mm-served="${LAYER_FILL}"`] }) : bindParts(x, templatePorts);
						return mergeBindings(racLayer?.plan.bind(x), mergeBindings(own, pickers?.bind(x)));
					},
				}),
			)
			.join('');
		return { markup, shell, fill: emitHtmlChildren(hollow), declare: declarations, site: sited.site };
	}
	const again = (into: string[], more: (el: Element) => Binding | undefined) => emit(false, into, more);
	// A layer with handlers of its own is a component, never a served file (whose content is HTML).
	if (declarations.length || copying) return { markup, shell: '', fill: '', declare: declarations, again };
	// The shell goes into a <template>, whose content Markless never resumes: its origin is the token, like the file's.
	return { markup, shell: withOriginToken(() => emit(true)), fill: hollow ? emitHtmlChildren(hollow) : '', declare: declarations, again };
}

/** A resolver that asks `first`, and `then` for what `first` does not know. */
function combined(first: PartResolver, then: PartResolver): PartResolver {
	return {
		name: `${first.name}, then ${then.name}`,
		// The second adds what the first does not know: a slot a wrapper passes on to another library's part.
		candidates: (slot) => {
			const own = first.candidates(slot);
			return [...own, ...then.candidates(slot).filter((c) => !own.some((o) => o.library === c.library && o.export === c.export))];
		},
		libraries: () => new Map([...then.libraries(), ...first.libraries()]),
		prop: (library, exportName, prop) => first.prop(library, exportName, prop) ?? then.prop(library, exportName, prop),
		slotProp: (library, exportName, slot, prop) => first.slotProp?.(library, exportName, slot, prop) ?? then.slotProp?.(library, exportName, slot, prop),
		forwardedProp: (slot, prop, library) => first.forwardedProp?.(slot, prop, library) ?? then.forwardedProp?.(slot, prop, library),
		renders: (library, exportName) => first.renders?.(library, exportName) === true || then.renders?.(library, exportName) === true,
	};
}

// A timed delay includes the old page's render after its timer fired (10 to 30 ms): the round delay at or below it.
const ROUND_DELAYS = [0, 10, 50, 100, 150, 200, 250, 300, 400, 500, 600, 700, 800, 1000, 1500, 2000];
const delayOf = (ms: number) => ROUND_DELAYS.filter((d) => d <= ms).at(-1) ?? 0;

/** Finds an element of a page by its signature and occurrence, as reveals and toggles were captured. */
// A chart's [data-slot="chart"] container, else its wrapper's parent: what holds its SVGs and tooltip.
function chartRegion(wrapper: Element | undefined): Element | undefined {
	for (let el = wrapper?.parentNode as Element | undefined; el && isElement(el); el = el.parentNode as Element | undefined) if (attr(el, 'data-slot') === 'chart') return el;
	return wrapper?.parentNode && isElement(wrapper.parentNode as Element) ? (wrapper.parentNode as Element) : undefined;
}

function locator(root: Element, copies = false): (sig: string, nth: number) => Element | undefined {
	const bySig = new Map<string, Element[]>();
	const asLoaded = new Map<string, Element[]>();
	// The desktop page as captured held no phone copy, nor its text.
	const others = copies ? new Set<Element>() : new Set([...walk(root)].filter((x) => inPhoneCopy(x) && !inPhoneCopy(x.parentNode as Element)));
	const loadedSkip = others.size ? new Set([...insertedContent, ...others]) : insertedContent;
	const index = (el: Element) => {
		for (const child of childrenOf(el)) {
			if (!isElement(child) || child.tagName === 'template' || (!copies && inPhoneCopy(child))) continue;
			const sig = sigOf(child, others.size ? others : undefined);
			(bySig.get(sig) ?? bySig.set(sig, []).get(sig)!).push(child);
			if (insertedContent.size && !insertedContent.has(child)) {
				const loaded = sigOf(child, loadedSkip);
				if (loaded !== sig) (asLoaded.get(loaded) ?? asLoaded.set(loaded, []).get(loaded)!).push(child);
			}
			index(child);
		}
	};
	index(root);
	return (sig, nth) => bySig.get(sig)?.[nth] ?? asLoaded.get(sig)?.[nth];
}

/** Whether a render has a list whose rows are the old page's own markup. */
const takesRows = (nodes: readonly StateNode[]): boolean => nodes.some((n) => (n.kind === 'for' ? n.row !== undefined : n.kind === 'element' ? takesRows(n.children ?? []) : n.kind === 'if' && (takesRows(n.then) || takesRows(n.else))));

/** Each element's place as the capture names it in the page as loaded: its signature and how many before it share it. */
function placesIn(root: Element): (el: Element) => { sig: string; nth: number } | undefined {
	const places = new Map<Element, { sig: string; nth: number }>();
	const counts = new Map<string, number>();
	const index = (el: Element) => {
		for (const child of childrenOf(el)) {
			if (!isElement(child) || child.tagName === 'template') continue;
			const sig = sigOf(child);
			const nth = counts.get(sig) ?? 0;
			counts.set(sig, nth + 1);
			places.set(child, { sig, nth });
			index(child);
		}
	};
	index(root);
	return (el) => places.get(el);
}

// A desktop state's elements are named in the desktop document, another viewport's in the document written from it.
function viewportLocator(p: Prepared): (sig: string, nth: number, viewport?: string) => Element | undefined {
	const desktop = locator(p.root.parentNode as Element);
	const phone = p.phone && locator(p.phone.phone, true);
	return (sig, nth, viewport) => (viewport === undefined ? desktop(sig, nth) : phone && ((el) => el && p.phone!.desktopOf(el))(phone(sig, nth)));
}

function declarationsOf(style: string): { property: string; text: string }[] {
	const { ast } = parseCss(style, { context: 'declarationList', parseValue: false });
	return ast.type === 'DeclarationList' ? ast.children.flatMap((d) => (d.type === 'Declaration' ? [{ property: d.property, text: style.slice(d.start, d.end) }] : [])) : [];
}

// A declaration that differs between the viewport captures and not between the states was set for the window, not by the control.
function withoutViewportStyles(groups: readonly ToggleGroup[], settled: Readonly<Record<string, string>>): readonly ToggleGroup[] {
	const styled = groups.flatMap((g) => g.dependents ?? []).filter((d) => Object.values(d.states).some((s) => s.attrs['style'] !== undefined));
	const docs = Object.values(settled);
	if (!styled.length || docs.length < 2) return groups;
	const locate = docs.map((doc) => locator(body(parseDocument(doc))));
	const sized = new Map<Dependent, Set<string>>();
	for (const d of styled) {
		const atViewports = locate.map((l) => l(d.sig, d.nth)).map((el) => new Map(declarationsOf((el && attr(el, 'style')) ?? '').map((x) => [x.property, x.text])));
		const inStates = Object.values(d.states).map((s) => new Map(declarationsOf(s.attrs['style'] ?? '').map((x) => [x.property, x.text])));
		const props = new Set(atViewports.flatMap((m) => [...m.keys()]));
		const drop = [...props].filter((p) => new Set(atViewports.map((m) => m.get(p))).size > 1 && inStates.every((m) => m.has(p)) && new Set(inStates.map((m) => m.get(p))).size === 1);
		if (drop.length) sized.set(d, new Set(drop));
	}
	if (!sized.size) return groups;
	const trimmed = (d: Dependent, drop: ReadonlySet<string>): Dependent => ({
		...d,
		states: Object.fromEntries(Object.entries(d.states).map(([k, s]) => [k, s.attrs['style'] === undefined ? s : { ...s, attrs: { ...s.attrs, style: declarationsOf(s.attrs['style']).filter((x) => !drop.has(x.property)).map((x) => `${x.text};`).join(' ') } }])),
	});
	return groups.map((g) => (g.dependents?.some((d) => sized.has(d)) ? { ...g, dependents: g.dependents.map((d) => (sized.has(d) ? trimmed(d, sized.get(d)!) : d)) } : g));
}

/** How a reveal's recorded paths, signatures and ids find the elements the port writes. */
interface RevealView {
	at(path: readonly number[]): Element | undefined;
	bySig(sig: string, nth: number): Element | undefined;
	byId(id: string): Element | undefined;
	/** The child at `i` of a written element, as the recording counted its children: what to place before. */
	before(parent: Element, i: number): Element | null;
}

function phoneRevealView(phone: PhoneCopies, desktop: RevealView): RevealView {
	const root = phone.phone;
	const written = (el: Element | undefined) => (el ? phone.desktopOf(el) : undefined);
	const bySig = new Map<string, Element[]>();
	const byId = new Map<string, Element>();
	const phoneOf = new Map<Element, Element>();
	for (const el of walk(root)) {
		if (el !== root && el.tagName !== 'template') {
			const sig = sigOf(el);
			(bySig.get(sig) ?? bySig.set(sig, []).get(sig)!).push(el);
		}
		const id = attr(el, 'id');
		if (id && !byId.has(id)) byId.set(id, el);
		const w = phone.desktopOf(el);
		if (w && !phoneOf.has(w)) phoneOf.set(w, el);
	}
	return {
		at: (path) => written(elementAt(root, path)),
		bySig: (sig, nth) => written(bySig.get(sig)?.[nth]),
		byId: (id) => written(byId.get(id)),
		before: (parent, i) => {
			const from = phoneOf.get(parent);
			if (!from || i < 0) return desktop.before(parent, i);
			const at = written(elementChildren(from)[i]);
			return at?.parentNode === parent ? at : null;
		},
	};
}

function resolveReveals(doc: Document, reveals: readonly Reveal[], dropped: (what: string) => void, phone?: PhoneCopies): { appends: Map<Element, string>; hides: boolean } {
	const appends = new Map<Element, string>();
	const root = body(doc);
	const add = (el: Element, markup: string) => markup && appends.set(el, (appends.get(el) ?? '') + markup);
	const bySig = new Map<string, Element[]>();
	const index = (el: Element) => {
		for (const child of childrenOf(el)) {
			if (!isElement(child) || child.tagName === 'template') continue;
			const sig = sigOf(child);
			(bySig.get(sig) ?? bySig.set(sig, []).get(sig)!).push(child);
			index(child);
		}
	};
	index(root);
	const byId = new Map<string, Element>();
	for (const el of walk(root)) {
		const id = attr(el, 'id');
		if (id) byId.set(id, el);
	}
	const desktopView: RevealView = { at: (path) => elementAt(root, path), bySig: (sig, nth) => bySig.get(sig)?.[nth], byId: (id) => byId.get(id), before: (parent, i) => (i >= 0 ? (elementChildren(parent)[i] ?? null) : null) };
	const phoneView = phone && phoneRevealView(phone, desktopView);
	// A use recorded at the phone's width names elements of the phone document: found there, then where the port writes them.
	const viewOf = (reveal: Reveal): RevealView => (phoneView && reveal.viewport === PHONE.name ? phoneView : desktopView);
	const pendingLayers: { reveal: Reveal; added: Reveal['added'][number]; trigger: Element | undefined; kept: Element[]; at?: { parent: Element; before: Element | null }; inserted?: string }[] = [];
	const withinLayers = new Map<string, string>();
	const aliases = new Map<string, string>();
	withinAliases.set(currentRoute, aliases);
	const companions: { parent: Element; before: Element | null; kept: Element[]; key: string; entry: number }[] = [];
	// Radix's focus guards (useFocusGuards): the pair a layer's content put at the body's edges while it was open. One pair per
	// page, written at the page's edges, hidden, and shown while any layer it was seen with is open (the layer port reads GUARDS_FOR).
	const guards = new Map<string, { el: Element; start: boolean; keys: Set<string> }>();
	// A body entry's elements, parsed once: the guards are told apart and the layer kept from the same parse.
	const parsedBody = new Map<Reveal['added'][number], Element[]>();
	const bodyElements = (added: Reveal['added'][number]): Element[] => parsedBody.get(added) ?? parsedBody.set(added, childrenOf(parseFragment(added.html) as unknown as Element).filter(isElement)).get(added)!;
	const bodyLayer = (added: Reveal['added'][number]): Element[] => bodyElements(added).filter((n) => !n.attrs.some((a) => FOCUS_GUARD.test(a.name)));
	const guardsOf = (reveal: Reveal, added: Reveal['added'][number]): boolean => {
		if (added.into !== 'body') return false;
		const els = bodyElements(added);
		if (!els.length || !els.every((e) => attr(e, RADIX_FOCUS_GUARD) !== undefined && !elementChildren(e).length)) return false;
		for (const el of els) {
			const at = `${added.before === 0}|${outer(el)}`;
			(guards.get(at) ?? guards.set(at, { el, start: added.before === 0, keys: new Set() }).get(at)!).keys.add(reveal.key);
		}
		return true;
	};
	const byKey = new Map(reveals.map((r) => [r.key, r]));
	// What each layer written in place holds, by its reveal's key, with where the use put it (`index` among that parent's
	// children). A body layer is not: a served one's file is written from its content alone.
	const heldBy = new Map<string, { into: readonly number[]; index: number; node: Element }[]>();
	const hold = (reveal: Reveal, added: Reveal['added'][number], kept: readonly Element[], parent: Element) => {
		const index = added.before >= 0 ? added.before : elementChildren(parent).length;
		heldBy.set(reveal.key, [...(heldBy.get(reveal.key) ?? []), ...kept.map((node) => ({ into: added.into as readonly number[], index, node }))]);
	};
	// A path recorded with a layer open, inside what that layer holds: the element there, one with the signature first.
	const heldAt = (key: string, path: readonly number[], sig?: string): Element | undefined => {
		let first: Element | undefined;
		for (const h of heldBy.get(key) ?? []) {
			if (path.length <= h.into.length || !h.into.every((v, i) => path[i] === v) || path[h.into.length] !== h.index) continue;
			const el = elementAt(h.node, path.slice(h.into.length + 1));
			if (el && (sig === undefined || sigOf(el) === sig)) return el;
			first ??= el;
		}
		return first;
	};
	for (const reveal of reveals) {
		const view = viewOf(reveal);
		// Its control is in inserted markup, not this tree: the layer goes where it mounted, opened by the key marked on the control.
		if (reveal.within) {
			for (const added of reveal.added) guardsOf(reveal, added);
			// Alike content from alike places (each tool's stroke picker) is one layer: only one panel shows at a time.
			const alike = JSON.stringify(
				reveal.added.map((a) => {
					const copy = besideTrigger(a.html);
					const names = layerIds(reveal.key, copy);
					for (const top of copy) renameIds([top, ...walkAll(top)], names);
					return [a.into, a.before, copy.map((e) => outer(e)).join('')];
				}),
			);
			const first = withinLayers.get(alike);
			if (first !== undefined) {
				aliases.set(reveal.key, first);
				continue;
			}
			withinLayers.set(alike, reveal.key);
			for (const added of reveal.added) {
				const parent = Array.isArray(added.into) ? view.at(added.into as readonly number[]) : undefined;
				const kept = added.into === 'body' ? bodyLayer(added) : besideTrigger(added.html);
				if (!kept.length) continue;
				// Mounted inside the markup that holds its control: written there, where convert marked it (LAYER_AT).
				if (added.into === 'body' && added.mounted) pendingLayers.push({ reveal, added, trigger: undefined, kept, inserted: layerAtId(reveal.key, reveal.added.indexOf(added)) });
				else if (added.into === 'body') pendingLayers.push({ reveal, added, trigger: undefined, kept });
				else if (parent) pendingLayers.push({ reveal, added, trigger: undefined, kept, at: { parent, before: view.before(parent, added.before) } });
				else unplaced.push(`${reveal.key}: the container it mounted in is not on the converted page`);
			}
			continue;
		}
		const opener = reveal.from !== undefined ? byKey.get(reveal.from) : undefined;
		// A control captured inside a layer's content is found there: the page as it loaded does not hold it.
		const inLayer = reveal.from !== undefined && heldBy.has(reveal.from) && reveal.path.length > 0 && reveal.path.every((i) => i >= 0);
		const placeOf = (into: readonly number[]) => (inLayer ? heldAt(reveal.from!, into) : undefined) ?? view.at(loadedInto(reveal, into, opener));
		const atPath = inLayer ? heldAt(reveal.from!, reveal.path, reveal.sig) : view.at(reveal.path);
		const trigger = !inLayer && reveal.sig !== undefined && (!atPath || sigOf(atPath) !== reveal.sig) ? (view.bySig(reveal.sig, reveal.nth ?? 0) ?? atPath) : atPath;
		// What a control a page site component renders opens is that component's own.
		if (trigger && inPageComponent(trigger, siteComponents)) continue;
		const controlled = trigger ? view.byId(attr(trigger, 'aria-controls') ?? '') : undefined;
		const panel = trigger && (isRadixTab(trigger) || isRadixDisclosure(trigger) || (controlled && attr(trigger, 'aria-expanded') !== undefined && radixDisclosurePanel(controlled))) ? controlled : undefined;
		if (trigger && isRadixTab(trigger) && reveal.changed) tabChanges.set(trigger, reveal.changed.flatMap((c) => { const el = view.at(c.path); return el ? [{ el, name: c.name, value: c.value }] : []; }));
		if (trigger && isBaseTab(trigger)) {
			const shown = reveal.added.filter((a) => typeof a.into !== 'string').flatMap((a) => childrenOf(parseFragment(a.html) as unknown as Element).filter(isElement)).find((e) => attr(e, 'role') === 'tabpanel');
			if (shown) basePanels.set(trigger, { attrs: Object.fromEntries(shown.attrs.map((a) => [a.name, a.value])), inner: childrenOf(shown).map((n) => outer(n)).join('') });
			continue;
		}
		if (panel) {
			// Content holding controls revealed in turn (a file tree's nested folders) goes into the page, so those are bound too.
			const into = reveal.added.find((a) => typeof a.into !== 'string' && view.at(a.into) === panel)?.into as readonly number[] | undefined;
			// So does content holding a Collapsible of its own (a Manual tab's long code block), which nothing reveals.
			const holds = into && (reveals.some((o) => o !== reveal && o.path.length > into.length && into.every((v, i) => o.path[i] === v)) || holdsRadixDisclosure(reveal.added.filter((a) => typeof a.into !== 'string' && view.at(a.into) === panel).flatMap((a) => childrenOf(parseFragment(a.html) as unknown as Element).filter(isElement))));
			if (holds) {
				for (const a of reveal.added) {
					if (typeof a.into === 'string' || view.at(a.into) !== panel) continue;
					for (const el of childrenOf(parseFragment(a.html) as unknown as Element).filter(isElement)) {
						el.parentNode = panel as never;
						panel.childNodes.push(el as never);
						insertedContent.add(el);
						for (const x of [el, ...walkAll(el)]) {
							const id = attr(x, 'id');
							if (id) byId.set(id, x);
						}
					}
				}
				continue;
			}
			// Only what went into this panel: a tab that also switches its page's other lists (shadcn's package manager
			// choice) fills their panels in the same use.
			const markup = reveal.added
				.filter((a) => typeof a.into !== 'string' && view.at(a.into) === panel)
				.map((a) => childrenOf(parseFragment(a.html) as unknown as Element).filter(isElement).map((e) => emitElement(e, { dropped, bind: (x) => bindParts(x, templatePorts) })).join(''))
				.join('');
			if (markup) panelContent.set(panel, markup);
			continue;
		}
		for (const added of reveal.added) {
			if (guardsOf(reveal, added)) continue;
			if (added.into === 'body') {
				pendingLayers.push({ reveal, added, trigger, kept: bodyLayer(added) });
			} else if (added.into === 'clipboard') {
				if (reveal.sig !== undefined) currentClipboard[`${reveal.sig}#${reveal.nth ?? 0}`] = added.html;
				if (reveal.sig !== undefined && added.label !== undefined) currentCopyLabels[`${reveal.sig}#${reveal.nth ?? 0}`] = added.label;
				if (reveal.sig !== undefined && added.from) currentCopyFrom[`${reveal.sig}#${reveal.nth ?? 0}`] = `${added.from.up} ${added.from.tag} ${added.from.nth}`;
			} else if (added.into === 'download') {
				if (reveal.sig !== undefined) currentDownloads[`${reveal.sig}#${reveal.nth ?? 0}`] = added.html;
			} else if (added.into === 'replace') {
				let container: Element | null = trigger ?? null;
				for (let depth = added.before; depth > 0 && container; depth--) container = container.parentNode as Element | null;
				// One swap per control: a control captured twice (two passes, two keys) keeps the first.
				if (container && trigger && ![...replaced.values()].some((r) => r.trigger === trigger) && !replaced.has(container)) {
					const after = childrenOf(parseFragment(added.html) as unknown as Element).filter(isElement);
					const markup = after.map((top) => emitElement(top, { dropped, bind: (x) => (x === top ? mergeBindings(bindParts(x, templatePorts), { extra: ['hidden', `data-mm-after=${JSON.stringify(reveal.key)}`] }) : bindParts(x, templatePorts)) })).join('');
					replaced.set(container, { key: reveal.key, trigger, markup });
				}
			} else {
				const kept = besideTrigger(added.html);
				const withGuards = besideTrigger(added.html, true);
				if (!withGuards.length) continue;
				const entry = reveal.added.indexOf(added);
				if (!kept.length) {
					const parent = trigger && attr(trigger, 'aria-haspopup') !== undefined ? placeOf(added.into) : undefined;
					if (parent) companions.push({ parent, before: view.before(parent, added.before), kept: withGuards, key: reveal.key, entry });
					continue;
				}
				if (!trigger) {
					unplaced.push(`${reveal.key}: its control is not on the converted page`);
					continue;
				}
				const parent = placeOf(added.into);
				// A Radix popper not portaled to the body (a menu, or a popover portaled into a container) stays where it mounted: its
				// rules match nothing at the end of the body.
				if (attr(trigger, 'aria-haspopup') !== undefined && kept.every((e) => attr(e, 'data-radix-popper-content-wrapper') !== undefined)) {
					if (parent) hold(reveal, added, kept, parent);
					pendingLayers.push({ reveal, added, trigger, kept, ...(parent ? { at: { parent, before: view.before(parent, added.before) } } : {}) });
					continue;
				}
				// A disclosure that mounts its content where it opens (Base UI Collapsible and Accordion, a Radix
				// Collapsible whose content leaves while closed): a layer's trigger (aria-haspopup) is a portal's.
				// Radix NavigationMenu mounts its viewport, with the trigger's content, beside the list: a layer of the trigger's.
				const menu = trigger !== undefined && attr(trigger, 'data-slot') === 'navigation-menu-trigger';
				const inPlace = !menu && attr(trigger ?? ({ attrs: [] } as unknown as Element), 'data-slot') !== 'scroll-area' && trigger && parent && attr(trigger, 'aria-expanded') === 'false' && attr(trigger, 'aria-haspopup') === undefined && !reveal.added.some((a) => a.into === 'body');
				const panel = panelOf(kept, attr(trigger!, 'aria-controls'));
				const into = Array.isArray(added.into) ? (added.into as readonly number[]) : undefined;
				// Content holding controls captured in turn (a Base UI file tree's nested folders) goes into the page, hidden while closed.
				const holds = inPlace && into && reveals.some((o) => o !== reveal && o.path.length > into.length && into.every((v, i) => o.path[i] === v));
				if (holds) {
					const before = view.before(parent!, added.before);
					const at = before ? parent!.childNodes.indexOf(before as never) : parent!.childNodes.length;
					for (const el of kept) el.parentNode = parent as never;
					parent!.childNodes.splice(at, 0, ...(kept as never[]));
					for (const el of kept) for (const x of [el, ...walkAll(el)]) if (attr(x, 'id')) byId.set(attr(x, 'id')!, x);
					inserted.push({ trigger: trigger!, parent: parent!, before, markup: '', nodes: kept, ...panel });
				} else if (inPlace) inserted.push({ trigger: trigger!, parent: parent!, before: view.before(parent!, added.before), markup: kept.map((e) => emitElement(e, { dropped, bind: (x) => bindParts(x, templatePorts) })).join(''), ...panel });
				// What opening a layer also puts beside its trigger (Base UI's visually hidden Dismiss button): rendered hidden
				// there, shown with the layer (data-mm-shown-with names the trigger's key).
				else if (trigger && parent && (menu || attr(trigger, 'aria-haspopup') !== undefined || attr(trigger, 'data-slot') === 'scroll-area')) companions.push({ parent, before: view.before(parent, added.before), kept: withGuards, key: reveal.key, entry });
				else unplaced.push(`${reveal.key}: content shown inside the page by a control no Markless state drives yet`);
			}
		}
	}
	// A submenu captured on hover as a body layer, which its trigger's own use inside a layer placed where it mounted, is that
	// one: it is left out with what only it held, and the trigger loses the mark naming it.
	const hovered = (key: string) => pendingLayers.some((o) => o.reveal.key === key && !o.at && !o.trigger);
	const superseded = new Set<string>();
	for (const l of pendingLayers) {
		const mark = l.at && l.trigger && heldBy.has(l.reveal.from ?? '') ? attr(l.trigger, 'data-mm-key') : undefined;
		if (!mark || mark === l.reveal.key || !hovered(mark)) continue;
		superseded.add(mark);
		l.trigger!.attrs = l.trigger!.attrs.filter((a) => a.name !== 'data-mm-key');
	}
	for (const key of superseded) for (const o of pendingLayers.filter((p) => p.reveal.key === key)) for (const top of o.kept) for (const el of [top, ...walkAll(top)]) if (attr(el, 'data-mm-key') && hovered(attr(el, 'data-mm-key')!)) superseded.add(attr(el, 'data-mm-key')!);
	for (let i = pendingLayers.length - 1; i >= 0; i--) if (superseded.has(pendingLayers[i]!.reveal.key)) pendingLayers.splice(i, 1);
	// Two triggers the old page gave one id (shadcn's React Aria date pickers): each later one takes the id its key names, or both would open one layer.
	for (const l of pendingLayers) {
		const id = l.trigger && attr(l.trigger, 'id');
		if (!id || id === l.reveal.key || !l.reveal.key.startsWith(`${id}-`) || !/^\d+$/.test(l.reveal.key.slice(id.length + 1))) continue;
		l.trigger!.attrs = l.trigger!.attrs.map((a) => (a.name === 'id' ? { ...a, value: l.reveal.key } : a));
		for (const top of l.kept) for (const el of [top, ...walkAll(top)]) el.attrs = el.attrs.map((a) => (/^aria-(labelledby|describedby)$/.test(a.name) ? { ...a, value: a.value.split(/(\s+)/).map((t) => (t === id ? l.reveal.key : t)).join('') } : a));
	}
	const names = layerNames(pendingLayers.map((l) => ({ key: l.reveal.key, kept: l.kept, inPage: l.trigger !== undefined, ...(l.reveal.from !== undefined ? { from: l.reveal.from } : {}) })));
	const placedWith = new Set<string>();
	// At the page's own edges (the body's are the document's, which every page shares).
	const edges = guards.size ? pageRoot(bodyChildren(doc)) : undefined;
	for (const { el, start, keys } of guards.values()) {
		// Without Radix's own mark: the Dialog port's engine moves and removes the spans that carry it, and these are the page's.
		el.attrs = [...el.attrs.filter((a) => a.name !== 'hidden' && a.name !== RADIX_FOCUS_GUARD), { name: 'hidden', value: '' }, { name: GUARDS_FOR, value: [...keys].sort().join(' ') }];
		el.parentNode = edges as never;
		if (start) edges!.childNodes.unshift(el as never);
		else edges!.childNodes.push(el as never);
	}
	for (const c of companions) {
		const at = `${c.key}|${c.entry}|${outer(c.kept[0]!)}`;
		if (placedWith.has(at)) continue;
		placedWith.add(at);
		const index = c.before ? c.parent.childNodes.indexOf(c.before as never) : c.parent.childNodes.length;
		const rename = names.of(c.key);
		const nodes = c.kept.map((e) => {
			renameIds([...walk(e)], rename);
			e.attrs = [...e.attrs.filter((a) => a.name !== 'hidden' && a.name !== 'data-mm-shown-with'), { name: 'hidden', value: '' }, { name: 'data-mm-shown-with', value: c.key }];
			e.parentNode = c.parent as never;
			return e;
		});
		c.parent.childNodes.splice(index < 0 ? c.parent.childNodes.length : index, 0, ...(nodes as never[]));
	}
	// Layers last: their generated ids are renamed from their content, here and wherever the page names them.
	const pageEls = [...walk(root), ...(phone?.own ?? []).flatMap((top) => [...walk(top)])];
	renameIds(pageEls, names.page);
	const authored = authorIdNames(pendingLayers.map((l) => ({ key: l.reveal.key, kept: l.kept })), pageEls);
	for (const [i, l] of pendingLayers.entries()) for (const top of l.kept) renameAuthorIds([top, ...walkAll(top)], authored[i]!);
	const desktopRadios = radioGroups([root, ...pendingLayers.filter((l) => l.reveal.viewport !== PHONE.name).flatMap((l) => l.kept)]);
	for (const l of pendingLayers.filter((l) => l.reveal.viewport === PHONE.name))
		for (const el of l.kept.flatMap((top) => [...walk(top)])) {
			const own = phoneRadioName(el, desktopRadios, l.kept);
			if (own) setAttr(el, 'name', own);
		}
	comboboxIndicatorFallback = comboboxIndicatorIn(pendingLayers.flatMap((l) => l.kept)) ?? comboboxIndicatorFallback;
	// A layer placed inside another's content is written first, so the one holding it writes it in.
	const owner = new Map<Element, number>();
	for (const [i, l] of pendingLayers.entries()) for (const top of l.kept) for (const el of [top, ...walkAll(top)]) owner.set(el, i);
	const depth = (i: number, seen = 0): number => (pendingLayers[i]!.at && owner.has(pendingLayers[i]!.at!.parent) && seen < pendingLayers.length ? 1 + depth(owner.get(pendingLayers[i]!.at!.parent)!, seen + 1) : 0);
	const order = [...pendingLayers.keys()].sort((a, b) => depth(b) - depth(a));
	for (const [key, marks] of popoverEdits?.marks ?? []) {
		const reveal = byKey.get(aliases.get(key) ?? key);
		const tops = reveal?.added.filter((a) => besideTrigger(a.html).length) ?? [];
		for (const m of marks) {
			const top = pendingLayers.find((l) => l.reveal === reveal && l.added === tops[m.top])?.kept[0];
			const el = top && elementAt(top, m.path);
			if (el?.tagName === m.tag) {
				if (!insideIds(el).includes(m.id)) setAttr(el, INSIDE, [...insideIds(el), m.id].join(' '));
			}
			else unplaced.push(`${key}: a change "${m.id.slice(0, m.id.lastIndexOf('#'))}" makes inside it is not where its capture found it`);
		}
	}
	const written: ReturnType<typeof layerMarkup>[] = [];
	for (const i of order) {
		const l = pendingLayers[i]!;
		const rename = names.each[i]!;
		written[i] = layerMarkup(l.reveal, l.added, dropped, rename, l.kept, l.trigger, popoverEdits && ((x) => popoverEdits!.bind(x, l.at !== undefined || l.inserted !== undefined)));
		const { markup, declare, site } = written[i]!;
		const key = rename.get(l.reveal.key) ?? l.reveal.key;
		if (markup && l.at && !site) (inPlaceLayers.get(l.at.parent) ?? inPlaceLayers.set(l.at.parent, []).get(l.at.parent)!).push({ before: l.at.before, markup, declare });
		if (markup && l.inserted && !site) insertedLayers.set(`${currentRoute}\0${l.inserted}`, { markup, declare });
		if (markup && l.trigger && owner.has(l.trigger) && !attr(l.trigger, 'id') && !attr(l.trigger, 'aria-controls')) setAttr(l.trigger, 'data-mm-key', key);
	}
	for (const [i, l] of pendingLayers.entries()) {
		const { markup, shell, fill, declare, site, again } = written[i]!;
		const key = names.each[i]!.get(l.reveal.key) ?? l.reveal.key;
		const rewrite = keepLayerTrees && again && !site ? { tops: l.kept, again: (into: string[], bind: (el: Element) => Binding | undefined) => underAncestors(again(into, bind), l.added.ancestors, dropped) } : {};
		if (markup && !((l.at || l.inserted) && !site)) currentLayers.push({ key, markup: oneCopy(underAncestors(markup, l.added.ancestors, dropped)), shell: shell && oneCopy(underAncestors(shell, l.added.ancestors, dropped)), fill: oneCopy(fill), ...(declare.length ? { declare } : {}), ...(site ? { imports: [componentImport(site, '../../..')] } : {}), ...rewrite });
		// A trigger that names its layer neither by id nor by aria-controls (a Radix tooltip's) is marked with the key.
		if (markup && l.trigger && !owner.has(l.trigger) && !attr(l.trigger, 'id') && !attr(l.trigger, 'aria-controls') && !triggerKeys.has(l.trigger)) triggerKeys.set(l.trigger, key);
	}
	return { appends, hides: placedWith.size > 0 || written.some((w) => w?.markup) };
}

/** The built names of the CSS module classes app components on React state read, from the stylesheets the old pages link. */
async function cssModuleNames(facts: readonly StateComponent[], pages: Iterable<Prepared>, origin: string, source: string | undefined): Promise<(module: string, local: string) => string | undefined> {
	const modules = new Set(facts.flatMap((f) => (f.refused ? [] : (f.slots ?? []).flatMap((s) => (s.kind === 'class' ? [s.module!] : [])))));
	if (!modules.size || !source) return () => undefined;
	const hrefs = new Set([...pages].flatMap((p) => p.head.filter((t) => t.tag === 'link' && t.attrs.rel === 'stylesheet' && t.attrs.href).map((t) => new URL(t.attrs.href!, origin).href)));
	const built = (await Promise.all([...hrefs].map((href) => fetch(href).then((r) => (r.ok ? r.text() : ''), () => '')))).filter(Boolean);
	const names = new Map<string, ReadonlyMap<string, string> | undefined>();
	for (const module of modules) names.set(module, cssModuleClasses(await readFile(join(source, module), 'utf8').catch(() => ''), built));
	return (module, local) => names.get(module)?.get(local);
}

function pageMarkup(root: string, leading: string, after: readonly { readonly markup: string; readonly toaster?: boolean }[]): string {
	const body = pageBody(root, after, PAGE_SHOWN);
	return leading ? `<>@if (${PAGE_SHOWN}) { <>${leading}</> }${body === root ? `@if (${PAGE_SHOWN}) { ${root} }` : body}</>` : body;
}

type PageVariant = { readonly search: string; readonly root: string; readonly planned?: string; readonly leading: string; readonly after: readonly { readonly markup: string; readonly toaster?: boolean; readonly layer?: string }[] };

/**
 * The base's page with each captured variant's differences resolved in the browser: its attributes, and the file of a
 * served layer the variants show alike but for its content, from the table. Undefined when anything else differs:
 * Markless rebuilds no other file's component in a branch, so the page stays rendered per query on the server.
 */
function staticVariants(base: PageVariant, others: readonly PageVariant[], variant: { readonly plan: QueryVariants; readonly failed?: string; readonly used: ReadonlySet<string> }, layers: LayerTable): { markup: string; table: Record<string, Record<string, string>>; differs: boolean; layers: string[] } | undefined {
	if (variant.failed || base.planned === undefined || others.some((v) => v.after.length !== base.after.length || v.leading !== base.leading)) return undefined;
	const table = Object.fromEntries(Object.entries(variant.plan.table).map(([search, values]) => [search, Object.fromEntries(Object.entries(values).filter(([key]) => variant.used.has(key)))]));
	const after: { markup: string; toaster?: boolean }[] = [];
	const kept: string[] = [];
	for (const [i, a] of base.after.entries()) {
		const theirs = others.map((v) => v.after[i]!);
		if (theirs.every((t) => t.markup === a.markup && Boolean(t.toaster) === Boolean(a.toaster))) {
			after.push(a);
			if (a.layer) kept.push(a.layer);
			continue;
		}
		if (!a.layer || theirs.some((t) => !t.layer)) return undefined;
		const mine = layers.servedLayer(a.layer);
		const files = theirs.map((t) => layers.servedLayer(t.layer!));
		if (mine && files.every((f) => f?.shell === mine.shell)) {
			const key = `l${i}`;
			table['']![key] = mine.path;
			others.forEach((v, k) => (table[v.search]![key] = files[k]!.path));
			after.push({ markup: mine.markup(variantValue(key)) });
			continue;
		}
		// Hidden until their own key opens them, each variant's layer sits beside the others: the variant's trigger names its key.
		const names = [...new Set([a.layer, ...theirs.map((t) => t.layer!)])];
		const known = names.map((n) => layers.layerOf(n));
		if (known.some((k) => !k || layers.servedLayer(names[known.indexOf(k)]!)) || new Set(known.map((k) => k!.key)).size !== names.length) return undefined;
		if (known.slice(1).reduce((n, k) => n + k!.bytes, 0) > SERVED_LAYER_BYTES) return undefined;
		after.push({ markup: names.map((n) => `<${n} />`).join('') });
		kept.push(...names);
	}
	const differs = Object.values(table).some((row) => Object.keys(row).length > 0) || after.some((x, i) => x.markup !== base.after[i]!.markup);
	return { markup: differs ? pageMarkup(base.planned, base.leading, after) : pageMarkup(base.root, base.leading, base.after), table, differs, layers: differs ? kept : base.after.flatMap((a) => (a.layer ? [a.layer] : [])) };
}

/** A `<style>` element's CSS, its `media` as an `@media` block; undefined with an `@import`, which is valid only at the top of a sheet. */
function foldable(node: Element): string | undefined {
	const css = childrenOf(node)
		.map((n) => ('value' in n ? (n as { value: string }).value : ''))
		.join('');
	if (/@import\b/i.test(css)) return undefined;
	const media = attr(node, 'media');
	return media && media !== 'all' ? `@media ${media}{${css}}` : css;
}

/**
 * Takes the body's own `<style>` elements out, outside templates, and returns their CSS: each would otherwise be one more
 * render-blocking request, and they apply after every head stylesheet, as the end of the last one does.
 */
export function foldBodyStyles(parent: Element): string[] {
	const out: string[] = [];
	const visit = (el: Element) => {
		const list = childrenOf(el);
		for (let i = list.length - 1; i >= 0; i--) {
			const node = list[i]!;
			if (!isElement(node) || node.tagName === 'template') continue;
			if (node.tagName !== 'style') {
				visit(node);
				continue;
			}
			const css = foldable(node);
			if (css === undefined) continue;
			out.unshift(css);
			list.splice(i, 1);
		}
	};
	visit(parent);
	return out;
}

/** The CSS of the `<style>` elements the old page's scripts added to its head after load (lateHead), and those that must stay linked. */
export function foldLateStyles(late: readonly Element[]): { css: string[]; kept: Element[] } {
	const css: string[] = [];
	const kept: Element[] = [];
	for (const el of late) {
		const text = foldable(el);
		if (text === undefined) kept.push(el);
		else css.push(text);
	}
	return { css, kept };
}

/** Appends each page's folded body CSS to its last same-origin head stylesheet, as a new file; returns how many pages it did. `appended` gets each new file's sheet and added text. */
export async function appendBodyCss(publicDir: string, pages: Iterable<Prepared>, appended?: Map<string, { readonly from: string; readonly extra: string }>): Promise<number> {
	const sheets = new Map<string, Promise<string>>();
	const read = (href: string) => sheets.get(href) ?? sheets.set(href, readFile(join(publicDir, href), 'utf8')).get(href)!;
	let count = 0;
	for (const page of pages) {
		if (!page.bodyCss.length) continue;
		const at = page.head.findLastIndex((t) => t.tag === 'link' && /\bstylesheet\b/.test(t.attrs.rel ?? '') && t.attrs.integrity === undefined && /^\/(?!\/)[^?#]*\.css$/.test(t.attrs.href ?? ''));
		const extra = page.bodyCss.join('\n');
		if (at === -1) {
			// No sheet of its own to extend: the CSS goes in a file linked at the end of the head.
			const path = `/_converted/styles/${hash(extra)}.css`;
			await mkdir(dirname(join(publicDir, path)), { recursive: true });
			await writeFile(join(publicDir, path), extra);
			page.head.push({ tag: 'link', attrs: { rel: 'stylesheet', href: path } });
			continue;
		}
		const tag = page.head[at]!;
		const css = `${await read(tag.attrs.href!)}\n${extra}`;
		const href = tag.attrs.href!.replace(/(\.used-[0-9a-f]{12})?\.css$/, `.used-${hash(css)}.css`);
		await writeFile(join(publicDir, href), css);
		appended?.set(href, { from: tag.attrs.href!, extra });
		page.head[at] = { ...tag, attrs: { ...tag.attrs, href } };
		count++;
	}
	return count;
}

/** Pulls each inline `<style>` out of `parent` into a stylesheet file, linked from where it stood. */
function extractStyles(parent: Element, styles: Map<string, string>): void {
	const list = childrenOf(parent);
	for (let i = 0; i < list.length; i++) {
		const node = list[i]!;
		if (!isElement(node)) continue;
		if (node.tagName === 'style') {
			const css = childrenOf(node)
				.map((n) => ('value' in n ? (n as { value: string }).value : ''))
				.join('');
			const path = `/_converted/styles/${hash(css)}.css`;
			styles.set(path, css);
			const link: Element = { nodeName: 'link', tagName: 'link', attrs: [{ name: 'rel', value: 'stylesheet' }, { name: 'href', value: path }, ...node.attrs.filter((a) => a.name === 'media')], namespaceURI: node.namespaceURI, childNodes: [], parentNode: parent } as unknown as Element;
			list[i] = link;
		} else extractStyles(node, styles);
	}
}

// The old Qwik build's handler symbols, from its q-manifest.json, while its pages are prepared.
let qwikHandlers: QwikHandlers | undefined;
let runtimeScripts: ReadonlySet<string> = new Set();

/** A Qwik build's symbols by name, with each one's source file and handler name, from the manifest it serves. */
async function readQwikSymbols(origin: string): Promise<QwikHandlers['symbols'] | undefined> {
	const manifest = await fetch(new URL('/q-manifest.json', origin)).then((r) => (r.ok ? (r.json() as Promise<{ symbols?: Record<string, { origin?: string; displayName?: string }> }>) : undefined), () => undefined);
	if (!manifest?.symbols) return undefined;
	return new Map(Object.entries(manifest.symbols).flatMap(([symbol, s]) => (s.origin && s.displayName ? [[symbol, { origin: s.origin, name: s.displayName }] as const] : [])));
}

/** `parsed`: documents of the capture already parsed and read only (capturedWords'), which prepare then changes instead of parsing again. */
function prepare(capture: CapturedPage, reveals: readonly Reveal[], origin: string, dropped: Dropped, styles: Map<string, string>, optimizer: Optimizer | undefined, images: ImagePlan, breakpoint?: Breakpoint, parsed: ReadonlyMap<string, Document> = new Map()): Prepared {
	currentRoute = capture.route;
	const builds = frameworkBuilds(capture.server).map((b) => b.path);
	const ctx = { builds, frameworkScripts: runtimeScripts, origin, ...(qwikHandlers ? { qwik: qwikHandlers } : {}) };
	const settled = capture.settled.desktop ?? Object.values(capture.settled)[0] ?? capture.server;
	const doc = parsed.get(settled) ?? parseDocument(settled);
	const copies = phoneCopies(doc, capture.settled, breakpoint, reveals.flatMap((r) => r.added.map((a) => a.html)));
	const servedDoc = parseDocument(capture.server);
	framesAsServed(doc, servedDoc, (el) => bindMount(el) !== undefined);
	scrollSpyAsServed(doc, servedDoc);
	const paired = pairImages(doc, capture.images);
	currentLayers = [];
	currentClipboard = {};
	currentCopyLabels = {};
	currentCopyFrom = {};
	currentDownloads = {};
	comboboxChips(doc, reveals);
	const { appends, hides } = resolveReveals(doc, reveals, (what) => dropped.set(`${what}: not writable as an attribute`, (dropped.get(`${what}: not writable as an attribute`) ?? 0) + 1), copies);
	const copyCss = copies?.write();
	markCompositions([body(doc)]);
	markHandlers([body(doc)]);
	const layers = currentLayers;
	const clipboard = currentClipboard;
	const copyLabels = currentCopyLabels;
	const copyFrom = currentCopyFrom;
	const downloads = currentDownloads;
	cleanDocument(doc, ctx, dropped);
	// Only the served <html> element's attributes are read: what precedes <head> is parsed, not the whole document.
	const headAt = capture.server.search(/<head[\s>]/i);
	const served = parseDocument(headAt > 0 ? capture.server.slice(0, headAt) : capture.server);
	cleanDocument(served, ctx, new Map());
	// Added to the head after its stylesheets and before the body's styles: folded ahead of those, not linked at the body's end.
	const lateStyles = foldLateStyles(lateHead(doc, servedDoc, dropped));
	const late = lateStyles.kept.map((el) => {
		const holder = { nodeName: 'div', tagName: 'div', attrs: [], childNodes: [el] } as unknown as Element;
		extractStyles(holder, styles);
		return attr(childrenOf(holder)[0] as Element, 'href')!;
	});
	if (applyLateFonts(doc, (capture.lateFonts ?? []).map((f) => f.id))) lateFontPages.add(capture.route);
	const lateFontPaths = (capture.lateFonts ?? []).flatMap((f) => f.urls ?? []).flatMap((u) => {
		const url = URL.parse(u);
		return url && url.origin === new URL(origin).origin ? [url.pathname + url.search] : [];
	});
	const plan = planImages(doc, paired, optimizer, dropped);
	for (const k of Object.keys(plan) as (keyof ImagePlan)[]) images[k] += plan[k];
	extractStyles(head(doc), styles);
	const bodyCss = [...scriptFontFaces(capture.scriptFonts ?? [], origin), ...lateStyles.css, ...foldBodyStyles(body(doc)), ...(copyCss ? [copyCss] : []), ...(hides ? [HIDDEN_LAYER_CSS] : [])];
	extractStyles(body(doc), styles);
	const tags: HeadTag[] = [];
	for (const node of childrenOf(head(doc))) {
		if (!isElement(node)) continue;
		const tag = node.tagName as HeadTag['tag'];
		if (!['meta', 'link', 'title', 'script', 'base'].includes(tag)) continue;
		if (tag === 'meta' && attr(node, 'name') === 'next-size-adjust') {
			dropped.set("<meta name=next-size-adjust>: the old framework's font marker", (dropped.get("<meta name=next-size-adjust>: the old framework's font marker") ?? 0) + 1);
			continue;
		}
		const attrs = attrsOf(node);
		const text = tag === 'title' || tag === 'script' ? childrenOf(node).map((n) => ('value' in n ? (n as { value: string }).value : '')).join('') : undefined;
		const self = selfReferences(attrs, origin);
		tags.push({ tag, attrs, ...(text !== undefined ? { text } : {}), ...(self ? { self } : {}) });
	}
	const kept = withoutFontPreloads(tags, capture.offscreenFontPreloads ?? [], origin);
	if (kept.length < tags.length) dropped.set('<link rel=preload as=font>: a font no first screen draws', (dropped.get('<link rel=preload as=font>: a font no first screen draws') ?? 0) + tags.length - kept.length);
	tags.splice(0, tags.length, ...kept);
	// The first screen's web fonts are fetched with the stylesheet, not after it: preloaded right after the charset.
	const preloaded = tags.filter((t) => t.tag === 'link' && /\bpreload\b/.test(t.attrs.rel ?? '') && t.attrs.as === 'font').length;
	const fonts = fontPreloads(capture.firstScreenFonts ?? [], origin, preloaded).map((f): HeadTag => ({ tag: 'link', attrs: { rel: 'preload', href: f.href, as: 'font', type: 'font/woff2', crossorigin: '' } }));
	if (fonts.length) {
		tags.splice(tags.findIndex((t) => t.tag === 'meta' && t.attrs.charset !== undefined) + 1, 0, ...fonts);
		fontPreloadCount += fonts.length;
	}
	const swapFonts = fontPreloads(capture.swapFirstScreenFonts ?? [], origin, 0).map((f): HeadTag => ({ tag: 'link', attrs: { rel: 'preload', href: f.href, as: 'font', type: 'font/woff2', crossorigin: '' } }));
	tags.splice(0, tags.length, ...swapFontPreloadsAfterStylesheets(tags, capture.swapFontPreloads ?? [], origin, swapFonts));
	fontPreloadCount += swapFonts.length;
	const idle = (capture.offscreenFontPreloads ?? []).map((u) => {
		const url = new URL(u, origin);
		return { href: url.origin === new URL(origin).origin ? url.pathname + url.search : url.href };
	});
	const faces = [...lateFaces((capture.lateFonts ?? []).flatMap((f) => (f.face ? [f.face] : [])), origin), ...idle];
	if (idle.length) lateFontPages.add(capture.route);
	if (faces.length) {
		const config = lateFontsConfig(faces);
		tags.push({ tag: 'script', attrs: { type: 'application/json', [config.attribute]: '' }, text: config.text });
	}
	const kids = bodyChildren(doc);
	const root = pageRoot(kids);
	const at = kids.indexOf(root);
	return { resources: resourcePaths(doc, origin), htmlAttrs: attrsOf(html(served)), bodyAttrs: attrsOf(body(doc)), head: tags, root, before: kids.slice(0, at), after: kids.slice(at + 1), appends, layers, siteLayers: [...new Set([...walk(body(doc))].map((el) => pageComponentOf(el, siteComponents)).filter((c) => c?.layers))] as SiteComponent[], clipboard, copyLabels, copyFrom, downloads, late, lateFontPaths, bodyCss, ...(copies ? { phone: copies } : {}) };
}

const markupOf = (p: Prepared): string[] => [...p.appends.values(), ...p.layers.flatMap((l) => [l.markup, l.shell, l.fill])];

// Parsed one at a time and each distinct template once: every page's layers parsed at once outgrew the heap.
function* writtenMarkup(pages: Iterable<Prepared>): Generator<Element> {
	const parsed = new Set<string>();
	for (const p of pages) {
		yield p.root;
		yield* p.before;
		yield* p.after;
		for (const m of markupOf(p)) {
			if (parsed.has(m)) continue;
			parsed.add(m);
			yield parseFragment(m) as unknown as Element;
		}
	}
}

// Made outside the capture block: a loader made in it keeps every recording that block read alive until convert returns.
function storedCapture(route: string, status: number, load: (route: string) => Promise<CapturedPage>): CapturedRef {
	return { route, status, load: () => load(route) };
}

/** The body's elements; a body showing only text (a bare 404) first gets a <div> holding it, the page's root. */
export function bodyChildren(doc: Document): Element[] {
	const b = body(doc);
	const kids = elementChildren(b);
	if (kids.length) return kids;
	const root = elementChildren(body(parseDocument('<div></div>')))[0]!;
	root.childNodes = b.childNodes;
	for (const node of root.childNodes) node.parentNode = root;
	b.childNodes = [root];
	root.parentNode = b;
	return [root];
}

const isMain = (el: Element) => el.tagName === 'main' || attr(el, 'role') === 'main';

/**
 * The body child that is the page's own content: the one holding its main landmark, else the largest. A shared header
 * can outweigh a short page's content (a theme panel's hundreds of swatches), and is then the document's, not the page.
 */
export function pageRoot(kids: readonly Element[]): Element {
	const own = kids.filter((el) => !isDialog(el));
	const pool = own.length ? own : kids;
	const holding = pool.filter((el) => isMain(el) || [...walk(el)].some(isMain));
	return (holding.length ? holding : pool).reduce((a, b) => (outer(b).length > outer(a).length ? b : a));
}

// A dialog open on load is a layer the page portaled to the body, not the page.
const isDialog = (el: Element) => /^(dialog|alertdialog)$/.test(attr(el, 'role') ?? '') || attr(el, 'aria-modal') === 'true';

/** The app opts in with `"markless-migrate": { "stylesheetImports": true }` in its package.json: it needs a Markless whose build carries imported CSS (compiled-run/markless#391). */
async function wantsStylesheetImports(app: string): Promise<boolean> {
	const manifest = JSON.parse(await readFile(join(app, 'package.json'), 'utf8').catch(() => '{}')) as { 'markless-migrate'?: { stylesheetImports?: boolean } };
	return manifest['markless-migrate']?.stylesheetImports === true;
}

function headModule(byRoute: Map<string, Prepared>, bodySheets: ReadonlyMap<string, readonly string[]> = new Map()): string {
	const table: HeadTag[] = [];
	const index = new Map<string, number>();
	const routes: Record<string, { tags: number[]; html: Record<string, string>; body: Record<string, string>; late: readonly string[]; sheets?: readonly string[] }> = {};
	for (const [route, p] of byRoute) {
		const ids = p.head.map((t) => {
			const key = JSON.stringify(t);
			if (!index.has(key)) {
				index.set(key, table.length);
				table.push(t);
			}
			return index.get(key)!;
		});
		const sheets = bodySheets.get(route);
		routes[route] = { tags: ids, html: p.htmlAttrs, body: p.bodyAttrs, late: p.late, ...(sheets?.length ? { sheets } : {}) };
	}
	return `${GENERATED}
export interface HeadTag {
	readonly tag: 'meta' | 'link' | 'title' | 'script' | 'base';
	readonly attrs: Readonly<Record<string, string>>;
	readonly text?: string;
	readonly self?: Readonly<Record<string, string>>;
}

export const TAGS: readonly HeadTag[] = ${JSON.stringify(table)};

export const ROUTES: Readonly<Record<string, { readonly tags: readonly number[]; readonly html: Readonly<Record<string, string>>; readonly body: Readonly<Record<string, string>>; readonly late: readonly string[]; readonly sheets?: readonly string[] }>> = ${JSON.stringify(routes)};
`;
}

/**
 * Turns every HTML route of the old site into a Markless page: the document a visitor's browser ends up with (captured
 * the way `check` loads it), without the old framework's runtime, as `.tsui`; the head per route; shared regions as
 * components; the old browser behaviour of known parts bound to Markless handlers; and every resource copied byte for byte.
 */
export async function convert(options: ConvertOptions): Promise<ConvertReport> {
	gateInsertedRuns(() => undefined);
	const log = options.log ?? (() => {});
	const width = Math.max(1, options.concurrency ?? 4);
	const limit = limiter(width);
	const app = options.app;
	const state = join(app, '.migrate');
	const planned = JSON.parse(await readFile(join(state, 'inventory.json'), 'utf8')) as { source?: { routes?: { path: string; file: string; kind?: string }[]; components?: { file: string; kind: string }[] }; routes: { route: string; status: number }[]; allRoutes?: { route: string; status?: number; contentType?: string; redirectsTo?: string; roles?: string[] }[] };
	// allRoutes carries each route's content type; routes only those the browser inventoried.
	const types = new Map((planned.allRoutes ?? []).map((r) => [r.route, r]));
	const inventory = { routes: [...new Map([...planned.routes.map((r) => [r.route, { route: r.route, status: r.status, contentType: types.get(r.route)?.contentType }] as const), ...(planned.allRoutes ?? []).filter((r) => r.status !== undefined).map((r) => [r.route, { route: r.route, status: r.status!, contentType: r.contentType }] as const)]).values()] };
	// A page plan reached signed in as the visitor's role is one of its pages, whatever it answered a visitor who was not.
	const role = options.visitor?.role;
	const asRole = new Set(role ? (planned.allRoutes ?? []).filter((r) => r.roles?.includes(role) && (r.contentType ?? 'text/html').includes('html')).map((r) => r.route) : []);
	const htmlRoutes = [...new Set([...inventory.routes.filter((r) => r.status === 200 && (r.contentType ?? 'text/html').includes('html')).map((r) => r.route), ...asRole])];
	const routes = options.only?.length ? htmlRoutes.filter((r) => options.only!.includes(r)) : htmlRoutes;
	// The routes whose code reads the visitor's platform (the original's module graph, read with the analyzer): loaded again as
	// each pinned platform, so text the original writes by platform (a shortcut's Cmd or Ctrl) is written for each.
	const readsPlatform = options.source && planned.source?.routes?.length ? await platformRoutes(options.source, planned.source.routes, routes, planned.source.components ?? []) : { routes: new Set<string>(), unresolved: 0 };
	if (readsPlatform.routes.size) log(`platform: ${readsPlatform.routes.size} of ${routes.length} routes run code that reads the visitor's platform${readsPlatform.unresolved ? ` (${readsPlatform.unresolved} imports not followed)` : ''}`);
	useSiteInstanceProps(await readFile(join(app, 'lib', 'site', 'instance-props.json'), 'utf8').then((t) => JSON.parse(t) as InstanceSpec[], () => []));
	// Each kind of a route's recordings is kept under a key of its old page, the code that records that kind and the data the recorder is given (record-key.ts).
	const recordings = await recordingVersions(app);
	const unkept = [...new Set(Object.values(recordings).flatMap((v) => v.problems))];
	if (unkept.length) log(`recordings are made again and not read back: ${unkept[0]}${unkept.length > 1 ? ` (and ${unkept.length - 1} more)` : ''}`);
	const dirs = await RecordDirs.open(join(state, 'convert'), Object.fromEntries(Object.entries(recordings).map(([kind, v]) => [kind, v.version])), Object.fromEntries(Object.entries(recordings).map(([kind, v]) => [kind, v.core])));
	const sources = new Map<string, Promise<string>>();
	// Per route, the directories of each kind its recordings went into.
	const keyedDirs = new Map<string, Map<string, Set<string>>>();
	// The kind each keyed kind is of (`toggles.captureCarousels` is of `toggles`): what a failed route's capture names.
	const kindOf = new Map<string, string>();
	const pageKeyOf = (route: string): Promise<string> => {
		let source = sources.get(route);
		if (!source) sources.set(route, (source = options.recordKeys?.has(route) ? Promise.resolve(options.recordKeys.get(route) ?? '') : fetchPageKey(options.old, route, options.visitor)));
		return source;
	};
	// The functions a recorder may be handed (HANDLES in record-facts.ts): any other is refused when its recording is keyed.
	const handles = new Set<unknown>([log, limit]);
	const atFor = async (route: string, kind: string, given: readonly unknown[]) => {
		const staged = await dirs.stage(route, await pageKeyOf(route), kind, given, handles);
		const kinds = keyedDirs.get(route) ?? new Map<string, Set<string>>();
		keyedDirs.set(route, kinds);
		kinds.set(kind, (kinds.get(kind) ?? new Set<string>()).add(staged.dir));
		return staged;
	};
	/**
	 * Every recording of the old site: the recorder writes into the directory of its kind, the route's page and what it is
	 * given, kept only once it succeeds, and refused when the browser's load of the page answers another status than the key's.
	 */
	const record = async <A extends unknown[], R>(kind: string, recorder: (browser: Browser, origin: string, route: string, dir: string, ...given: A) => Promise<R>, browser: Browser, route: string, ...given: A): Promise<R> => {
		// A kind of several recorders is kept by recorder (`<kind>.<name>`, record-facts.ts): an edit to one stales only the routes it records.
		const own = `${kind}.${recorder.name}`;
		const keyed = own in recordings ? own : kind;
		kindOf.set(keyed, kind);
		const target = await atFor(route, keyed, given);
		const status = pageStatus(await pageKeyOf(route));
		const visitor = options.visitor;
		const run = visitor ? () => visiting.run(visitor, () => recorder(browser, options.old, route, target.dir, ...given)) : () => recorder(browser, options.old, route, target.dir, ...given);
		const began = performance.now();
		try {
			// A redirect's key holds the redirect; the browser follows it, so its answer is not compared.
			const got = status !== undefined && (status < 300 || status >= 400) ? await expectedStatus.run({ url: new URL(route, options.old).href, status }, run) : await run();
			await target.commit();
			return got;
		} catch (error) {
			await target.abandon();
			throw error;
		} finally {
			kindSeconds.set(keyed, (kindSeconds.get(keyed) ?? 0) + (performance.now() - began) / 1000);
		}
	};
	// Seconds each kind's recorders took, summed over routes (they run side by side, so the sum is runner time, not wall time).
	const kindSeconds = new Map<string, number>();
	// Chromium's last lines of output, said in the log if it dies.
	const said: string[] = [];
	const browsers = await new Relauncher<Browser>(() => chromium.launch({ logger: { isEnabled: (name) => name === 'browser', log: (_name, _severity, message) => void (said.push(String(message)) > 8 && said.shift()) } }), log, () => said.slice(-3).join(' / ')).start();
	const browser = browsers.shared;
	let captures: CapturedRef[];
	let prefetchDecision: (PrefetchDecision & { readonly fromLastConvert: readonly { readonly route: string; readonly why: string }[] }) | undefined;
	const revealed = new Map<string, readonly Reveal[]>();
	const withinRead = new Map<string, readonly Reveal[]>();
	const reachedWords = new Map<string, readonly string[]>();
	const viewportWords = new Map<string, readonly string[]>();
	const toggled = new Map<string, readonly ToggleGroup[]>();
	// Toggles used at the phone viewport, named in its document: bound only through the phone copies' locator.
	const phoneToggled = new Map<string, readonly ToggleGroup[]>();
	const breakpoints = new Map<string, Breakpoint>();
	const declaredRead = new Map<string, readonly CapturedState[]>();
	const listsRead = new Map<string, readonly CapturedList[]>();
	const rowsRead = new Map<string, readonly CapturedRow[]>();
	const switched = new Map<string, readonly Switch[]>();
	const phoneLayerControls = new Map<string, ReadonlySet<Element>>();
	const submitted = new Map<string, FormCapture['forms']>();
	const notified = new Map<string, readonly Notify[]>();
	const accordionModes = new Map<string, readonly AccordionMode[]>();
	const hoverDelays = new Map<string, readonly HoverDelay[]>();
	const carouselFacts = new Map<string, readonly CarouselFacts[]>();
	const sliderFacts = new Map<string, readonly SliderFacts[]>();
	const clockRoutes: string[] = [];
	const clockMarks = new Map<string, readonly ClockMark[]>();
	const platformCaptures = new Map<string, PlatformCapture>();
	const chartFacts = new Map<string, readonly ChartFacts[]>();
	const chartRoutes: string[] = [];
	const scrollerOpenings = new Map<string, readonly ScrollerOpening[]>();
	const scenes = new Map<string, { scene: Scene; listed: string }[]>();
	const pickers = new Map<string, CapturedPickers>();
	const racCalendarsRead = new Map<string, CapturedCalendars>();
	const tablesRead = new Map<string, readonly CapturedTable[]>();
	const formLibsRead = new Map<string, readonly CapturedForm[]>();
	const floatingRead = new Map<string, readonly QwikFloating[]>();
	const otpsRead = new Map<string, OtpCapture['fields']>();
	const choices: Record<string, Record<string, Choice>> = {};
	optionValues = {};
	layerChoices = choices;
	const failed = new Map<string, string>();
	try {
		// Routes read at once, each holding its captures (a few MB) between its pages: twice the pages, so a slot is rarely idle.
		const reading = limiter(width * 2);
		// What a failed capture of a route wrote since it started, of these kinds (every kind if none named), is removed: no part-recording is kept.
		const discard = (route: string, kinds?: readonly string[]) => async (since: number) => {
			for (const [kind, written] of keyedDirs.get(route) ?? []) {
				if (kinds && !kinds.includes(kindOf.get(kind) ?? kind)) continue;
				for (const dir of written) {
					for (const name of await readdir(dir, { recursive: true }).catch((): string[] => [])) {
						const file = join(dir, name);
						if (((await stat(file).catch(() => undefined))?.mtimeMs ?? -1) >= since) await rm(file, { force: true });
					}
				}
			}
		};
		/**
		 * One route's capture: taken once more on a new browser if the browser died under it, failed if it died again; an
		 * error of the capture's own fails its route alone, the browser left open for every other route.
		 */
		const guarded = async <T>(route: string, kinds: readonly string[] | undefined, work: (browser: Browser) => Promise<T>): Promise<T | undefined> => {
			const since = Date.now();
			try {
				const got = await browsers.retried(route, work, discard(route, kinds));
				if ('value' in got) return got.value;
				failed.set(route, failed.get(route) ?? `${got.failed}, on both tries`);
			} catch (error) {
				await discard(route, kinds)(since);
				if (!failed.has(route)) {
					failed.set(route, (error as Error).message?.split('\n')[0] ?? String(error));
					log(`  capture of ${route} failed: ${failed.get(route)}`);
				}
			}
			return undefined;
		};
		const reveal = options.reveal !== false;
		// Controls the site's own components reveal content with, beside those ARIA marks (lib/site/controls.json).
		const listed = await readFile(join(app, 'lib', 'site', 'controls.json'), 'utf8').then((t) => JSON.parse(t) as { selector: string; action: Reveal['action'] | 'toggle' | 'notify' | 'play' | 'open' | 'theme'; routes?: string; text?: string; template?: string }[], () => []);
		siteFunctions = listed.flatMap((c) => (c.template ? [c.template] : []));
		const extra = listed.flatMap((c) => (c.action === 'toggle' || c.action === 'notify' || c.action === 'play' || c.action === 'open' || c.action === 'theme' ? [] : [[c.selector, c.action, c.routes] as const]));
		// Controls the site lists as opening a layer no ARIA marks (a button whose click sets a dialog's open state).
		const opens = listed.filter((c) => c.action === 'open').map((c) => ({ selector: c.selector, routes: c.routes }));
		// Controls the site lists as switching attributes in place (lib/site/controls.json, action "toggle").
		const switchSelectors = listed.filter((c) => c.action === 'toggle').map((c) => c.selector);
		// States only scripted input reaches, which the site declares with the steps that reach them (lib/site/states.json).
		const declared = await readDeclaredStates(app);
		// Lists whose rows a part supplies, with the steps that show rows on the old page (lib/site/lists.json).
		const declaredLists = await readDeclaredLists(app, declared);
		// TanStack tables are read when the usage inventory finds a TanStack table library (or there is none).
		const usesTables = await readFile(join(state, 'usage.json'), 'utf8').then((text) => /"library":\s*"@tanstack\/(react|vue|solid|svelte)-table"/.test(text), () => true);
		// Form-library forms are read when the usage inventory finds one of the form libraries the port runs.
		const usesFormLibs = await readFile(join(state, 'usage.json'), 'utf8').then((text) => /"library":\s*"(react-hook-form|@tanstack\/react-form|@formisch\/react)"/.test(text), () => false);
		// The old site's not-found page, from a path no route has: the new app's 404 page.
		const captureRoutes = options.only?.length ? routes : [...routes, NOT_FOUND];
		let capturedCount = 0;
		const pageOf = new Map(
			captureRoutes.map((route) => {
				const ref = guarded(route, ['captures'], (browser) => limit(async () => record('captures', capturePage, browser, route))).then((got): CapturedRef | undefined => {
					if (!got) return undefined;
					log(`captured ${++capturedCount}/${captureRoutes.length} ${route}`);
					return { route, status: got.status, load: async () => record('captures', capturePage, browser, route) };
				});
				ref.catch(() => {});
				return [route, ref] as const;
			}),
		);
		// Controls whose use the demo's own state answers (Send, Replay, Show more): every use recorded frame by frame.
		const plays = listed.filter((x) => x.action === 'play').flatMap((c) => routes.filter((x) => !c.routes || new RegExp(c.routes).test(x)).map((r) => [c.selector, r, c.text ?? ''] as const));
		// How the original fetches pages ahead of a click, a kind of its own (src/prefetch): before any form is sent to it.
		const prefetching = await prefetchRecorder(state, htmlRoutes, recordings.prefetch?.version ?? `unkeyed-${randomUUID()}`, pageKeyOf, log);
		// Its own slots: most of a recording is waiting on the page, which should not hold a capture's slot meanwhile. A page
		// is recorded only once its capture worked, so a page that kills the browser is not loaded again for it; and a
		// recording the browser died under is an unknown page to the decision, never a failed capture.
		const prefetchSlots = limiter(width);
		const prefetchRead = Promise.all(
			routes.map((r) =>
				pageOf.get(r)?.then((ref) => {
					if (!ref) return undefined;
					return prefetchSlots(async () => {
						const got = await browsers.retried(r, (browser) => record('prefetch', recordPrefetch, browser, r, prefetching.options(r)).then((facts) => prefetching.kept(facts), (error: Error) => prefetching.unknown(r, error.message.split('\n')[0] ?? String(error), browser.version())), async () => {}).catch((error: Error) => ({ failed: error.message.split('\n')[0] ?? String(error) }));
						if (!('value' in got)) prefetching.unknown(r, got.failed);
					});
				}),
			),
		);
		prefetchRead.catch(() => {});
		const scenesRead = eachLimited(limit, plays, async ([selector, r, text]) => guarded(r, ['scenes'], async (browser) => record('scenes', captureScenes, browser, r, selector, undefined, text))).then((got) => plays.forEach(([selector, r], i) => scenes.set(r, [...(scenes.get(r) ?? []), ...(got[i]?.scenes ?? []).map((scene) => ({ scene, listed: selector }))])));
		scenesRead.catch(() => {});
		// Controls whose use shows a notification (a toast), on the routes the site lists them for.
		const notifies = listed.filter((x) => x.action === 'notify').flatMap((c) => routes.filter((r) => !c.routes || new RegExp(c.routes).test(r)).map((r) => [c.selector, r, c.template] as const));
		const notifiesRead = eachLimited(limit, notifies, async ([selector, r, template]) => guarded(r, ['toggles'], async (browser) => record('toggles', captureNotifications, browser, r, [selector], template))).then((got) => notifies.forEach(([, r], i) => notified.set(r, [...(notified.get(r) ?? []), ...(got[i]?.notifications ?? [])])));
		notifiesRead.catch(() => {});
		// A control a demo's recorded uses play is the scene's, not a disclosure's: its reveal is not planned.
		const played = (route: string) => new Set((scenes.get(route) ?? []).flatMap(({ scene }) => scene.edges.map((e) => e.control.replace(/#\d+$/, ''))));
		const same = (a: Reveal, b: Reveal) => a.key === b.key && a.action === b.action && a.viewport === b.viewport && a.path.join('.') === b.path.join('.');
		const empty = /(<div\b[^>]*\bdata-slot="combobox-empty"[^>]*>)(<\/div>)/;
		const reachOf = (r: Reveal): EmptyReach | undefined => (!r.sig ? undefined : r.added.some((a) => a.html.includes('data-trigger="ComboBox"')) ? 'beside' : r.added.some((a) => /<input\b(?=[^>]*\bdata-rac\b)(?=[^>]*aria-autocomplete="list")(?![^>]*role="combobox")/.test(a.html)) ? 'opens' : undefined);
		const racCalendar = (html: string) => /role="application"[^>]*data-rac=|data-rac=[^>]*role="application"/.test(html);
		let revealedCount = 0;
		let toggledCount = 0;
		// The components whose lists' rows are the old page's own markup, read from the source's facts once.
		const rowLists = readFile(join(state, 'libraries.json'), 'utf8').then((text) => {
			const facts = ((JSON.parse(text) as { stateComponents?: StateComponent[] }).stateComponents ?? []).filter((f) => !f.refused && takesRows(f.nodes ?? []));
			return facts.length ? new ReactStatePlan(facts) : undefined;
		}, () => undefined);
		// Everything one route's old page is read for, each capture taking a slot of the limit; set in the maps in route order once all are in.
		interface RouteFacts {
			platforms?: PlatformCapture;
			reveals?: readonly Reveal[];
			reached?: readonly string[];
			racEmpties?: readonly ComboboxEmpty[];
			accordions?: readonly AccordionMode[];
			hoverDelays?: readonly HoverDelay[];
			carousels?: readonly CarouselFacts[];
			chart?: boolean;
			sliders?: readonly SliderFacts[];
			dated?: boolean;
			clock?: readonly ClockMark[];
			charts?: readonly ChartFacts[];
			scrollers?: readonly ScrollerOpening[];
			pickers?: CapturedPickers;
			racCalendars?: CapturedCalendars;
			tables?: readonly CapturedTable[];
			formLibs?: readonly CapturedForm[];
			toggles?: readonly ToggleGroup[];
			states?: readonly CapturedState[];
			lists?: readonly CapturedList[];
			rows?: readonly CapturedRow[];
			switches?: readonly Switch[];
			floating?: readonly QwikFloating[];
			otps?: OtpCapture['fields'];
			breakpoint?: Breakpoint;
			/** Toggles used at the phone viewport, on a route the port writes phone copies for. */
			phoneToggles?: readonly ToggleGroup[];
		}
		const readRoute = async (route: string, ref: CapturedRef, browser: Browser, running: Promise<unknown>[]): Promise<RouteFacts> => {
			const facts: RouteFacts = {};
			// The capture (a few MB of JSON) is read once for all of this route's steps.
			let loaded: Promise<CapturedPage> | undefined;
			const page = () => (loaded ??= ref.load());
			let reveals: readonly Reveal[] | undefined;
			// A route whose script mounts other subtrees at the phone's width: the width it switches at, and where its phone-only subtrees are once it is known.
			const copiesRead = (async () => {
				if (ref.status !== 200) return [];
				const own = phoneOwnPaths((await page()).settled);
				if (!own.length) return [];
				facts.breakpoint = await limit(async () => record('viewports', learnBreakpoint, browser, route, (await page()).settled));
				return facts.breakpoint.desktopFrom !== undefined ? own : [];
			})();
			copiesRead.catch(() => {});
			// What does not depend on the route's reveals is read alongside them, each capture in a slot of its own.
			const side = allSettled([
				(async () => {
					// The route loaded as each pinned platform, where its code reads the visitor's platform.
					if (ref.status === 200 && readsPlatform.routes.has(route)) facts.platforms = await limit(async () => record('platforms', capturePlatforms, browser, route, statesOn(declared, route), declared));
				})(),
				(async () => {
					if (ref.status !== 200) return;
					const settled = Object.values((await page()).settled);
					facts.chart = settled.some((html) => html.includes('recharts-wrapper'));
					facts.dated = settled.some((html) => DATED.test(html));
					// Each carousel's alignment and autoplay, each chart's states (sweeping the pointer over it), each slider's step,
					// and the dates the page computes in the visitor's browser, read again at a later clock and behind UTC.
					await allSettled([
						settled.some((html) => html.includes('data-slot="carousel"')) && limit(async () => record('toggles', captureCarousels, browser, route)).then((r) => void (facts.carousels = r.carousels)),
						settled.some((html) => /data-slot="slider"/.test(html) && html.includes('role="slider"')) && limit(async () => record('toggles', captureSliders, browser, route)).then((r) => void (facts.sliders = r.sliders)),
						facts.dated && limit(async () => record('clock', captureClock, browser, route)).then((r) => void (facts.clock = r.marks)),
						facts.chart && record('toggles', captureCharts, browser, route, limit).then((r) => void (facts.charts = r.charts)),
					]);
				})(),
				copiesRead,
				(async () => {
					// The phone copies' own toggles, used at the phone's width.
					if (!reveal || !routes.includes(route) || !(await copiesRead).length) return;
					const toggles = await limit(async () => record('toggles', captureToggles, browser, route, (await page()).settled[PHONE.name], PHONE));
					const incomplete = unrecordedToggles(toggles);
					if (incomplete) throw new Error(incomplete);
					facts.phoneToggles = toggles.groups;
					if (toggles.reached) facts.reached = [...(facts.reached ?? []), ...toggles.reached];
				})(),
				(async () => {
					// Where the old page placed each Qwik UI floating panel: its gutter and side are in no markup.
					if (reveal && ref.status === 200 && /\sq:container=/.test((await page()).server) && (await page()).server.includes('data-floating')) facts.floating = (await limit(async () => record('toggles', captureQwikFloating, browser, route))).panels;
				})(),
				(async () => {
					// Each input-otp field, used once on the old page for the caret its site renders and the text that shows its value.
					if (reveal && Object.values((await page()).settled).some((html) => html.includes('data-input-otp-container'))) facts.otps = (await limit(async () => record('otps', captureOtps, browser, route))).fields;
				})(),
				(async () => {
					if ((await page()).server.includes('data-slot="message-scroller"')) facts.scrollers = (await limit(async () => record('toggles', captureScrollers, browser, route))).scrollers;
				})(),
				(async () => {
					if (!reveal || ref.status !== 200) return;
					const settled = Object.values((await page()).settled);
					// What each TanStack table was given and showed in each state, where the settled page has a table.
					if (usesTables && settled.some(mayHoldTable)) {
						const shown = tablesShown((await page()).settled);
						const captured = await limit(async () => record('tables', captureTables, browser, route, log, shown));
						for (const why of captured.skipped) log(`  table on ${route} not read: ${why}`);
						if (captured.notFound) log(`  tables on ${route} not found: ${captured.notFound}`);
						if (captured.tables.length) facts.tables = captured.tables;
					}
				})(),
				(async () => {
					if (!reveal || ref.status !== 200) return;
					const settled = Object.values((await page()).settled);
					// What each form-library form was given and showed with each field's errors and values, where the page has a form.
					if (usesFormLibs && settled.some((html) => /<form[\s>]/.test(html))) {
						const captured = await limit(async () => record('form-libraries', captureFormLibraries, browser, route, log));
						for (const why of captured.skipped) log(`  form on ${route} not read: ${why}`);
						if (captured.forms.length) facts.formLibs = captured.forms;
					}
				})(),
				(async () => {
					if (!reveal || !routes.includes(route)) return;
					const toggles = await limit(async () => record('toggles', captureToggles, browser, route, (await page()).settled.desktop)).catch((error: Error): ToggleCapture => ({ route, groups: [], skipped: [`the route: ${error.message.split('\n')[0]}`] }));
					const incomplete = unrecordedToggles(toggles);
					if (incomplete) throw new Error(incomplete);
					toggledCount++;
					if (toggles.groups.length) log(`toggles ${toggledCount}/${routes.length} ${route} (${toggles.groups.length} groups)`);
					facts.toggles = toggles.groups;
					if (toggles.reached) facts.reached = [...(facts.reached ?? []), ...toggles.reached];
				})(),
				(async () => {
					const own = statesOn(declared, route);
					if (!reveal || !routes.includes(route) || !own.length) return;
					const states = await limit(async () => record('toggles', captureDeclaredStates, browser, route, own));
					log(`declared states ${route} (${states.states.map((s) => `${s.name}: ${s.dependents.length} changed, ${s.layers.length} added to the body`).join('; ')})`);
					facts.states = states.states;
					if (states.reached) facts.reached = [...(facts.reached ?? []), ...states.reached];
				})(),
				(async () => {
					// The rows a list on React state shows only once its control is used, where they are the old page's own markup.
					if (!reveal || !routes.includes(route) || ref.status !== 200) return;
					const plan = await rowLists;
					const tree = plan && body(parseDocument((await page()).settled.desktop ?? (await page()).server));
					const name = tree && placesIn(tree);
					const controls = tree ? plan!.asks(tree, name!).flatMap((a) => (name!(a.control) ? [{ key: a.key, control: name!(a.control)! }] : [])) : [];
					if (!controls.length) return;
					const got = await limit(async () => record('toggles', captureRows, browser, route, controls));
					facts.rows = got.rows;
					if (got.reached) facts.reached = [...(facts.reached ?? []), ...got.reached];
				})(),
				(async () => {
					const own = listsOn(declaredLists, route);
					if (!reveal || !routes.includes(route) || !own.length) return;
					const lists = await limit(async () => record('toggles', captureDeclaredLists, browser, route, own, statesOn(declared, route)));
					log(`declared lists ${route} (${lists.lists.map((l) => `${l.name}: ${l.rows.length} rows`).join('; ')})`);
					facts.lists = lists.lists;
				})(),
				(async () => {
					if (!reveal || !routes.includes(route) || !switchSelectors.length) return;
					const switches = await limit(async () => record('toggles', captureSwitches, browser, route, switchSelectors, (await page()).settled.desktop)).catch((error: Error) => ({ route, switches: [] as Switch[], skipped: [`the route: ${error.message.split('\n')[0]}`] }));
					if (switches.switches.length) log(`switches ${route} (${switches.switches.length})`);
					facts.switches = switches.switches;
				})(),
			]);
			// Awaited after the reveals; a failure meanwhile is not unhandled. The caller waits for it however the route ends.
			running.push(side);
			side.catch(() => {});
			// Controls inside the markup a toggle's choice or a declared state inserted, used with that state on.
			const inner = side.then(async () => {
				if (!reveal || !routes.includes(route) || !insertedOwners(facts.toggles ?? [], facts.states ?? [], facts.phoneToggles).length) return [];
				const got = await record('reveals', captureInserted, browser, route, facts.toggles ?? [], facts.states ?? [], statesOn(declared, route), limit, facts.phoneToggles);
				if (got.reveals.length || got.skipped.length) log(`inside inserted markup ${route} (${got.reveals.length} controls${got.skipped.length ? `; not used: ${got.skipped.join('; ')}` : ''})`);
				if (got.reached) facts.reached = [...(facts.reached ?? []), ...got.reached];
				return got.reveals;
			});
			running.push(inner);
			inner.catch(() => {});
			if (reveal && routes.includes(route)) {
				const loadDialog = Object.values((await page()).settled).some(openDialogAtLoad);
				const phoneOwn = await copiesRead.catch((): number[][] => []);
				const own = await record('reveals', captureRouteReveals, browser, route, { extra, opens, loadDialog, settled: (await page()).settled, ...(phoneOwn.length ? { phoneOwn } : {}) }, limit);
				const incomplete = incompleteCapture(own);
				if (incomplete) throw new Error(incomplete);
				log(`revealed ${++revealedCount}/${routes.length} ${route} (${own.reveals.length} controls)`);
				if (own.reached) facts.reached = [...(facts.reached ?? []), ...own.reached];
				for (const why of own.skipped.filter((s) => s.startsWith('the route: '))) log(`  controls on ${route} not used: ${why.slice('the route: '.length)}`);
				await scenesRead;
				reveals = own.reveals.filter((r) => !r.sig || !played(route).has(r.sig));
				// What the site's switches open at the phone's width instead of switching in place (a sidebar's sheet).
				await side.catch(() => {});
				if (facts.switches?.length) {
					const keys = new Set(reveals.map((r) => r.key));
					const settledDocs = (await page()).settled;
					const phone = await limit(() => record('reveals', capturePhoneSwitchLayers, browser, route, switchSelectors, settledDocs, keys));
					if (phone.reveals.length) log(`switch layers at the phone's width ${route} (${phone.reveals.length})`);
					reveals = [...reveals, ...phone.reveals.filter((r) => !keys.has(r.key))];
				}
				// The drawers the controls that opened a Base UI drawer open at the phone's width, where a page can give them another
				// (its swipe direction and handle chosen by width): pressed again there only on a page with such a control.
				if (reveals.some(mountsBaseDrawer)) {
					const desktop = reveals;
					const settledDocs = (await page()).settled;
					const phone = await limit(() => record('reveals', capturePhoneDrawerLayers, browser, route, desktop.filter(mountsBaseDrawer), settledDocs));
					if (phone.reveals.length) log(`drawers of their own at the phone's width ${route} (${phone.reveals.length})`);
					const had = new Set(desktop.filter((r) => r.viewport === PHONE.name).map((r) => r.key));
					reveals = [...desktop, ...phone.reveals.filter((r) => !had.has(r.key))];
				}
			}
			// React Aria tooltips and previews, on the pages whose server HTML has React Aria controls.
			if (reveal && (await page()).server.includes('data-react-aria-pressable')) {
				const hovers = [...(await limit(async () => record('reveals', captureRacHovers, browser, route))), ...((await page()).server.includes('role="combobox"') ? await limit(async () => record('reveals', captureRacComboInputs, browser, route)) : [])];
				const own = reveals ?? [];
				const added = hovers.filter((h) => !own.some((r) => r.key === h.key));
				if (added.length) reveals = [...own, ...added];
			}
			if (reveal && reveals) {
				// React Aria and Radix submenus, where a revealed menu has an item that opens one; Radix's menus come back with their
				// sub-triggers keyed, in place of the menus' own reveals.
				const from = reveals;
				const submenus = await limit(async () => record('reveals', captureRacSubmenus, browser, route, from));
				const radix = await limit(async () => record('reveals', captureRadixSubmenus, browser, route, from));
				const all = [...from.map((r) => radix.find((m) => same(m, r)) ?? r), ...[...submenus, ...radix].filter((s) => !from.some((r) => same(r, s) || r.key === s.key))];
				if (all.length !== from.length || radix.length) reveals = all;
				// Base UI submenus: the menus they open from come back with their triggers keyed, in place of the menus' own reveals.
				const before = reveals;
				const base = await limit(async () => record('reveals', captureBaseSubmenus, browser, route, before));
				if (base.length) reveals = [...before.map((r) => base.find((m) => same(m, r)) ?? r), ...base.filter((s) => !before.some((r) => same(r, s) || r.key === s.key))];
				// Controls inside content another revealed in place (a file tree's nested folders), after the ones holding them.
				const outer = reveals;
				const nested = await limit(async () => record('reveals', captureNestedReveals, browser, route, outer));
				if (nested.length) reveals = [...outer, ...nested.filter((n) => !outer.some((r) => r.key === n.key))];
			}
			// What each Base UI combobox shows once nothing matches, into the empty element of the layer it opens.
			const comboboxes = (reveals ?? []).filter((r) => r.sig && r.added.some((a) => empty.test(a.html))).map((r) => ({ sig: r.sig!, nth: r.nth ?? 0 }));
			if (reveals && comboboxes.length) {
				const found = (await limit(async () => record('toggles', captureComboboxEmpties, browser, route, comboboxes))).empties;
				reveals = reveals.map((r) => {
					const html = found.find((f) => f.sig === r.sig && f.nth === (r.nth ?? 0))?.html;
					return html ? { ...r, added: r.added.map((a) => ({ ...a, html: a.html.replace(empty, (_, open: string, close: string) => `${open}${html}${close}`) })) } : r;
				});
			}
			// What each React Aria collection an input filters shows once nothing matches: a ComboBox's listbox and an
			// Autocomplete's in a layer, hidden at the end of the layer's collection; an Autocomplete's in the page, likewise there.
			if (reveal && ref.status === 200) {
				const own = reveals ?? [];
				const fromLayers = own.flatMap((r) => (reachOf(r) ? [{ sig: r.sig!, nth: r.nth ?? 0, reach: reachOf(r)! }] : []));
				const settled = (await page()).settled.desktop ?? Object.values((await page()).settled)[0] ?? '';
				const inPage: { sig: string; nth: number; reach: EmptyReach }[] = [];
				if (settled.includes('aria-autocomplete="list"')) {
					const counts = new Map<string, number>();
					const visit = (el: Element) => {
						for (const child of childrenOf(el)) {
							if (!isElement(child) || child.tagName === 'template') continue;
							const sig = sigOf(child);
							const n = counts.get(sig) ?? 0;
							counts.set(sig, n + 1);
							if (child.tagName === 'input' && attr(child, 'data-rac') !== undefined && attr(child, 'aria-autocomplete') === 'list' && attr(child, 'role') !== 'combobox' && attr(child, 'aria-controls')) inPage.push({ sig, nth: n, reach: 'self' });
							visit(child);
						}
					};
					visit(body(parseDocument(settled)));
				}
				if (fromLayers.length || inPage.length) {
					const found = (await limit(async () => record('toggles', captureRacEmpties, browser, route, [...fromLayers, ...inPage]))).empties;
					if (found.length) {
						const mine = (f: ComboboxEmpty) => inPage.some((x) => x.sig === f.sig && x.nth === f.nth);
						facts.racEmpties = found.filter(mine);
						reveals = own.map((r) => {
							const html = reachOf(r) && found.find((f) => !mine(f) && f.sig === r.sig && f.nth === (r.nth ?? 0))?.html;
							return html ? { ...r, added: r.added.map((a) => (/role="(listbox|menu)"/.test(a.html) ? { ...a, html: withEmptyState(a.html, html) } : a)) } : r;
						});
					}
				}
			}
			// Whether each accordion lets several items be open, where one revealed an item's content; React Aria's accordion
			// panels are in the page while collapsed, so expanding one reveals nothing: its server HTML says it is there.
			if (reveals?.some((r) => r.sig?.includes('|accordion-trigger|')) || /data-slot="accordion"[^>]*data-rac=/.test((await page()).server)) facts.accordions = (await limit(async () => record('toggles', captureAccordions, browser, route))).accordions;
			// Hover cards, among them those whose trigger renders its child (its data-slot is the child's).
			const others = (reveals ?? []).filter((r) => r.action === 'hover' && r.sig && !r.sig.includes('|hover-card-trigger|') && r.added.some((a) => /data-slot="hover-card-content"/.test(a.html))).map((r) => ({ sig: r.sig!, nth: r.nth ?? 0 }));
			if (reveals && (others.length || reveals.some((r) => r.sig?.includes('|hover-card-trigger|')))) facts.hoverDelays = (await limit(async () => record('toggles', captureHoverDelays, browser, route, others))).delays;
			if (reveal && ref.status === 200) {
				const settled = Object.values((await page()).settled);
				// What each react-day-picker calendar was given, where the settled page shows a month grid or a control's layer does (a date picker's trigger: read opened).
				const openers = (reveals ?? []).filter((r) => r.sig && r.added.some((a) => a.into === 'body' && /<table[^>]*role="grid"[^>]*aria-multiselectable/.test(a.html))).map((r) => ({ sig: r.sig!, nth: r.nth ?? 0 }));
				if (openers.length || settled.some((html) => /<table[^>]*role="grid"[^>]*aria-multiselectable/.test(html))) facts.pickers = await limit(async () => record('day-pickers', captureDayPickers, browser, route, openers));
				// What each React Aria calendar was given, where the settled page shows one.
				const opening = (reveals ?? []).filter((r) => r.sig && r.added.some((a) => racCalendar(a.html))).map((r) => ({ sig: r.sig!, nth: r.nth ?? 0, path: r.path }));
				if (opening.length || settled.some(racCalendar)) facts.racCalendars = await limit(async () => record('rac-calendars', captureRacCalendars, browser, route, opening));
			}
			await side;
			const within = await inner;
			facts.reveals = within.length ? [...(reveals ?? []), ...within] : reveals;
			return facts;
		};
		// What each route's capture took, for the next run's shards to be packed by (scripts/pipeline.ts deal).
		const spent = new Map<string, number>();
		const timed = async <T>(route: string, work: () => Promise<T>): Promise<T> => {
			const start = Date.now();
			try {
				return await work();
			} finally {
				spent.set(route, (spent.get(route) ?? 0) + (Date.now() - start) / 1000);
			}
		};
		const reads = captureRoutes.map((route) =>
			reading(() =>
				timed(route, async (): Promise<RouteFacts> => {
					const ref = await pageOf.get(route)!;
					if (!ref) return {};
					// A route that fails ends once all it started has: nothing of its own writes after its failed capture is cleared.
					const read = async (browser: Browser) => {
						const running: Promise<unknown>[] = [];
						try {
							return await readRoute(route, ref, browser, running);
						} finally {
							await Promise.allSettled(running);
						}
					};
					return (await guarded(route, ['reveals', 'toggles', 'clock', 'tables', 'form-libraries', 'day-pickers', 'rac-calendars', 'otps'], read)) ?? {};
				}),
			),
		);
		for (const pending of reads) pending.catch(() => {});
		// Options revealed without a link (a command palette's items): what choosing each did, once per control and options
		// shown. Choosing starts once the routes before have their reveals, so each run is chosen on the route it would be if it waited for all.
		const choosing = new Map<string, Promise<Record<string, Choice>>>();
		const shownOn: { route: string; reveal: Reveal; run: string }[] = [];
		// In the order of the routes' paths, not the order they were captured in (which follows a deployment's sitemap): a
		// control shown alike on several routes is chosen on the same one whatever that order, so its recording is kept.
		const byPath = [...reads.keys()].sort((a, b) => (captureRoutes[a]! < captureRoutes[b]! ? -1 : captureRoutes[a]! > captureRoutes[b]! ? 1 : a - b));
		for (const i of byPath) {
			const pending = reads[i]!;
			const route = captureRoutes[i]!;
			for (const reveal of (await pending).reveals ?? []) {
				if (reveal.within) continue;
				if (!reveal.added.some((a) => a.into === 'body' && /cmdk-item|role="option"|role="menuitem"/.test(a.html))) continue;
				// A Base UI listbox's values are its page's: generated ids repeat across pages.
				const listbox = reveal.added.some((a) => a.html.includes('data-base-ui-portal') && a.html.includes('role="listbox"'));
				const run = listbox ? `${route}|${reveal.key}` : `${reveal.key}|${optionsShown(reveal)}`;
				if (!choosing.has(run)) {
					const chosen = timed(route, async () => (await guarded(route, ['choices'], async (browser) => record('choices', (b: Browser, origin: string, r: string, dir: string, shown: Reveal, scrollers: boolean) => captureChoices(b, origin, r, shown, dir, log, limit, scrollers), browser, route, reveal, Boolean((await pending).scrollers?.length)))) ?? {});
					chosen.catch(() => {});
					choosing.set(run, chosen);
				}
				shownOn.push({ route, reveal, run });
			}
		}
		const read = await Promise.all(reads);
		captures = (await Promise.all(captureRoutes.map((route) => pageOf.get(route)!))).filter((ref): ref is CapturedRef => ref !== undefined);
		await Promise.all([scenesRead, notifiesRead, prefetchRead]);
		await prefetching.save();
		const fromLastConvert = prefetching.fromBefore().map((route) => ({ route, why: failed.has(route) ? `its capture failed in this convert: ${failed.get(route)}` : routes.includes(route) ? 'not recorded in this convert' : 'not converted in this convert' }));
		prefetchDecision = { ...decidePrefetch(prefetching.recorded()), fromLastConvert };
		if (fromLastConvert.length) log(`prefetch: decided from ${prefetching.recorded().length} pages, ${fromLastConvert.length} of them as the last convert recorded them from the same old page`);
		for (const { route, why } of fromLastConvert) if (routes.includes(route)) log(`  prefetch facts of ${route} are the last convert's: ${why}`);
		captureRoutes.forEach((route, i) => {
			if (failed.has(route)) return;
			const f = read[i]!;
			if (f.reveals) revealed.set(route, f.reveals);
			if (f.reveals?.some((r) => r.within)) withinRead.set(route, f.reveals.filter((r) => r.within));
			if (f.reached) reachedWords.set(route, f.reached);
			if (f.racEmpties) racPageEmpties.set(route, f.racEmpties);
			if (f.accordions) accordionModes.set(route, f.accordions);
			if (f.hoverDelays) hoverDelays.set(route, f.hoverDelays);
			if (f.carousels) carouselFacts.set(route, f.carousels);
			if (f.chart) chartRoutes.push(route);
			if (f.sliders) sliderFacts.set(route, f.sliders);
			if (f.dated) clockRoutes.push(route);
			if (f.clock) clockMarks.set(route, f.clock);
			if (f.platforms) platformCaptures.set(route, f.platforms);
			if (f.charts) chartFacts.set(route, f.charts);
			if (f.scrollers) scrollerOpenings.set(route, f.scrollers);
			if (f.pickers) pickers.set(route, f.pickers);
			if (f.racCalendars) racCalendarsRead.set(route, f.racCalendars);
			if (f.tables) tablesRead.set(route, f.tables);
			if (f.formLibs) formLibsRead.set(route, f.formLibs);
			if (f.toggles) toggled.set(route, f.toggles);
			if (f.phoneToggles?.length) phoneToggled.set(route, f.phoneToggles);
			if (f.states) declaredRead.set(route, f.states);
			// What a state's steps sent to a host convert was told to block: the port is to send it at the same step.
			for (const st of f.states ?? []) for (const b of st.blocked ?? []) log(`  ${route}: declared state "${st.name}", step ${b.step}, sent ${b.kind} ${b.method} ${b.url} to a blocked host (stopped; the port sends it there)`);
			if (f.lists) listsRead.set(route, f.lists);
			if (f.rows) rowsRead.set(route, f.rows);
			if (f.switches) switched.set(route, f.switches);
			if (f.floating?.length) floatingRead.set(route, f.floating);
			if (f.otps) otpsRead.set(route, f.otps);
			if (f.breakpoint) breakpoints.set(route, f.breakpoint);
			if (f.breakpoint) log(`${route}: ${f.breakpoint.desktopFrom !== undefined ? `phone markup below ${f.breakpoint.desktopFrom} px` : `phone markup at no learned width (${f.breakpoint.unknown})`}, ${f.breakpoint.probes} probes by ${f.breakpoint.mode ?? 'resize'} in ${(f.breakpoint.ms / 1000).toFixed(1)} s`);
		});
		// Each route's facts are filed in the maps above: the read lists no longer hold them, so a route's reveals (its layers'
		// markup) go once the pages are prepared and revealed is cleared, not at the end of the convert.
		read.length = 0;
		reads.length = 0;
		const chosenBy = new Map(await Promise.all([...choosing].map(async ([run, chosen]) => [run, await chosen] as const)));
		for (const { route, reveal, run } of shownOn) {
			if (failed.has(route)) continue;
			const found = chosenBy.get(run)!;
			const copied = Object.entries(found).filter(([, c]) => c.copied !== undefined);
			if (copied.length && !choices[reveal.key]) choices[reveal.key] = Object.fromEntries(copied);
			// Where an option went is its page's (written on the option), as is what it gave a form.
			const chosen = Object.entries(found).filter(([, c]) => c.href !== undefined || c.value !== undefined || c.shown !== undefined || c.trigger !== undefined);
			if (chosen.length) optionValues[`${route}|${reveal.key}`] = Object.fromEntries(chosen);
		}
		shownOn.length = 0;
		// Forms last: every other capture reads the old site before any form is submitted to it.
		if (reveal) {
			const forms = await eachLimited(limit, routes, async (route) => (failed.has(route) ? undefined : timed(route, async () => guarded(route, ['toggles'], async (browser) => record('toggles', captureForms, browser, route).catch(() => ({ route, forms: [] }))))));
			for (const f of forms) if (f && !failed.has(f.route)) submitted.set(f.route, f.forms);
		}
		await dirs.save();
		log(`recording seconds by kind, summed over routes: ${[...kindSeconds].sort((a, b) => b[1] - a[1]).map(([kind, seconds]) => `${kind} ${Math.round(seconds)}`).join(', ') || 'none'}`);
		if (options.captureOnly) {
			await mkdir(join(state, 'convert', 'costs'), { recursive: true });
			for (const [route, seconds] of spent) await writeFile(join(state, 'convert', 'costs', `${createHash('sha256').update(route).digest('hex').slice(0, 16)}.json`), JSON.stringify({ route, seconds: Math.round(seconds) }));
		}
	} finally {
		await browsers.close();
	}
	const failedCaptures = [...failed].map(([route, reason]) => ({ route, reason }));
	if (failedCaptures.length) captures = captures.filter((ref) => !failed.has(ref.route));
	const loadCapture = (route: string) => record('captures', capturePage, browser, route);
	captures = captures.map((ref) => storedCapture(ref.route, ref.status, loadCapture));
	if (options.captureOnly) return { routes: [], dropped: {}, shared: [], assets: { copied: 0, missing: [] }, styles: 0, unconverted: failedCaptures, failedCaptures: failedCaptures.length, endpoints: [], unported: [], unplacedCharts: [], stillCapped: [] };
	// The site's own components are the emit's: read once the recordings are made, so no recording is keyed by them.
	siteComponents = await readSiteComponents(app);
	const usagePath = join(state, 'usage.json');
	const librariesPath = join(state, 'libraries.json');
	const hasUsage = await stat(usagePath).then(() => true, () => false);
	const hasLibraries = await stat(librariesPath).then(() => true, () => false);
	// The usage inventory first; a data-slot it has no part for (a component it did not reach) from plan's libraries.json.
	const resolver: PartResolver = options.resolver ?? (hasUsage ? (hasLibraries ? combined(await usageResolver(usagePath, options.source), await sourceSlotResolver(librariesPath, options.source)) : await usageResolver(usagePath, options.source)) : await sourceSlotResolver(librariesPath, options.source));
	useResolver(resolver);
	const libraries = hasLibraries ? (JSON.parse(await readFile(librariesPath, 'utf8')) as { libraries?: { name: string }[]; compositions?: CompositionFact[]; handlers?: HandlerFact[]; stateComponents?: StateComponent[] }) : undefined;
	keepLayerTrees = (libraries?.stateComponents ?? []).some((f) => !f.refused && holdsLayer(f.nodes ?? []));
	useMarkupLibraries((libraries?.libraries ?? []).map((l) => l.name));
	useCompositions(libraries?.compositions);
	useHandlers(libraries?.handlers);
	const uncarried = (libraries?.handlers ?? []).filter((h) => notCarried(h)).length;
	if (libraries?.handlers?.length) log(`app submit handlers carried from the source: ${libraries.handlers.length - uncarried} (${uncarried} not: React state, props, hooks or an unported call)`);
	useDocSearch(hasUsage ? ((JSON.parse(await readFile(usagePath, 'utf8')) as { docsearch?: Parameters<typeof useDocSearch>[0] }).docsearch) : undefined);
	useOrigin(new URL(options.old).origin);
	placementResolver = resolver;
	templatePorts.clear();
	log(`parts resolved by: ${resolver.name}`);
	const dropped: Dropped = new Map();
	const styles = new Map<string, string>();
	const stillCapped: { route: string; viewports: readonly string[] }[] = [];
	const unconverted: { route: string; reason: string }[] = failedCaptures.map((f) => ({ route: f.route, reason: `its capture failed: ${f.reason}` }));
	// React Aria calendars on Markless state, with React Aria's messages for each locale from the old source; the layers
	// prepare() writes bind the ones their popovers show.
	const racCalendars = new RacCalendarPlan();
	const racMessages = new Map<string, CalendarMessages | undefined>();
	for (const captured of racCalendarsRead.values()) for (const c of captured.calendars) if (c.locale && !racMessages.has(c.locale)) racMessages.set(c.locale, await racCalendarMessages(options.source, c.locale));
	racLayer = { plan: racCalendars, captured: racCalendarsRead, messages: (locale) => racMessages.get(locale), route: '' };
	const prepared = new Map<string, Prepared>();
	const nextConfig = options.source ? ['next.config.mjs', 'next.config.js', 'next.config.ts', 'next.config.cjs'].map((f) => join(options.source!, f)).find((f) => existsSync(f)) : undefined;
	const optimizer: Optimizer | undefined = nextConfig ? { path: '/_next/image', widths: nextImageWidths(readFileSync(nextConfig, 'utf8')) } : undefined;
	const images: ImagePlan = { lazy: 0, eager: 0, responsive: 0, preloadsDropped: 0, someScreens: 0, high: 0 };
	lateFontPages.clear();
	oneCopy = oneCopyOf();
	fontPreloadCount = 0;
	// Each capture (the served HTML and the settled documents, a few MB) is read from the cache only while its page is parsed.
	// A calendar in a layer (a date picker's popover) is bound as its layer is rendered, in prepare.
	const dayPickers = new DayPickerPlan(options.source);
	layerPickers = (route, reveal, kept) => {
		const captured = pickers.get(route);
		return captured ? dayPickers.layer(route, captured, reveal, kept) : undefined;
	};
	const tables = new TablePlan();
	for (const [route, captured] of tablesRead) tables.expect(route, captured);
	layerTables = tables;
	qwikHandlers = undefined;
	for (const ref of captures) {
		if (ref.status !== 200 || qwikHandlers) continue;
		if (!frameworkBuilds((await ref.load()).server).some((b) => b.framework === 'Qwik')) break;
		const symbols = await readQwikSymbols(options.old);
		if (symbols) {
			qwikHandlers = { symbols, marks: QWIK_HANDLER_MARKS, contexts: QWIK_CONTEXT_PROPS };
			log(`Qwik handlers named from the old build's q-manifest.json: ${symbols.size} symbols`);
		}
		break;
	}
	useMounts([...(await readFile(join(app, 'lib', 'site', 'mounts.json'), 'utf8').then((t) => JSON.parse(t) as string[], () => [])), ...([...carouselFacts.values()].some((f) => f.some((c) => c.autoplay)) ? ['data-mm-autoplay'] : []), ...([...clockMarks.values()].some((m) => m.length) ? ['data-mm-clock'] : [])]);
	const runtimes = new RuntimeScripts(options.old);
	// A declared state's change inside a popover it opened is bound in that popover's layer, so its variable is named here.
	const declaredStates = new DeclaredStatePlan();
	const editsOf = (route: string): typeof popoverEdits => {
		const notes: string[] = [];
		const { marks, changes } = popoverChanges(toggled.get(route) ?? [], declaredRead.get(route) ?? [], revealed.get(route) ?? [], notes, phoneToggled.get(route));
		for (const line of notes) log(`  ${route}: ${line}`);
		if (!marks.size) return undefined;
		const kids = new Map<Element, Binding>();
		const said = new Set<string>();
		const say = (line: string) => void (said.has(line) || (said.add(line), log(`  ${route}: ${line}`)));
		const emitIn = (html: string, top?: Binding): string => {
			const fragment = parseFragment(html) as unknown as Element;
			const tops = new Set(elementChildren(fragment));
			return emitChildren(fragment, { dropped: (what) => dropped.set(`${what}: not writable as an attribute`, (dropped.get(`${what}: not writable as an attribute`) ?? 0) + 1), bind: (x) => mergeBindings(bindParts(x, templatePorts), tops.has(x) ? top : undefined) });
		};
		return {
			marks,
			bind: (x, inPage) => {
				const ids = insideIds(x);
				if (!ids.length) return kids.get(x);
				const found = ids.map((id) => ({ id, change: changes.get(id) }));
				const bound = found.flatMap(({ change }) => {
					const v = change && inPage ? declaredStates.names(route, declaredRead.get(route) ?? []).get(change.state) : undefined;
					return change && v ? [{ state: change.state, dependent: change.dependent, v }] : [];
				});
				for (const { id, change } of found) if (!bound.some((b) => b.state === change?.state)) say(`"${change?.state ?? id}" changes the content of a popover written at the end of the body, outside the page's state, which is not written`);
				if (!bound.length) return mergeBindings(kids.get(x), { omit: [INSIDE] });
				const inside = insideBinding(x, bound, emitIn);
				if (inside.refused) say(`${bound.map((b) => `"${b.state}"`).join(' and ')} change${bound.length === 1 ? 's' : ''} ${inside.refused} of a <${x.tagName}> inside a popover, which is not written`);
				for (const [kid, bound] of inside.kids) kids.set(kid, bound);
				return mergeBindings(kids.get(x), inside.binding);
			},
		};
	};
	// Text the original writes by platform: learned per route, one set for the site, written for each class from here on.
	// The class the port's markup is written in is read from the page convert writes from: the route's own capture.
	const desktopName = VIEWPORTS.find((v) => !v.isMobile)!.name;
	const platformTexts = new Map(
		(
			await Promise.all(
				[...platformCaptures].map(async ([route, c]) => {
					const ref = captures.find((r) => r.route === route);
					const settled = ref ? (await ref.load()).settled[desktopName] : undefined;
					const t = settled === undefined ? undefined : platformText(c, recordedTexts(settled));
					return t ? [[route, t] as const] : [];
				}),
			)
		).flat(),
	);
	const sitePlatform = mergePlatformTexts(platformTexts);
	if (sitePlatform.disagree.length) log(`platform: the routes' platforms fall into other classes on ${sitePlatform.disagree.join(', ')}: their text is written as the machine convert ran on saw it`);
	if (sitePlatform.text) {
		platformWriting.enterWith(sitePlatform.text);
		log(`platform: ${sitePlatform.text.exact.length} texts and ${sitePlatform.text.words.length} words (and ${sitePlatform.text.around.length} texts and words beside others) written by the visitor's platform on ${platformTexts.size} routes (words: ${sitePlatform.text.words.map((w) => w.join('/')).join(', ') || 'none'}), chosen before the first paint`);
	}
	const platformScript = sitePlatform.text ? platformHead(sitePlatform.text).script : undefined;
	for (const ref of captures) {
		if (ref.status !== 200 && !(ref.route === NOT_FOUND && ref.status === 404)) {
			unconverted.push({ route: ref.route, reason: `the old site answered ${ref.status} while capturing` });
			continue;
		}
		racLayer.route = ref.route;
		templatePorts.routes = [ref.route];
		const capture = await ref.load();
		// Each settled document is parsed once: its words read first, then prepare changes the desktop one into the page.
		const parsed = new Map<string, Document>();
		viewportWords.set(ref.route, capturedWords(capture, (html) => parsed.get(html) ?? parsed.set(html, parseDocument(html)).get(html)!));
		if (capture.stillCapped?.length) stillCapped.push({ route: ref.route, viewports: capture.stillCapped });
		runtimeScripts = await runtimes.among(capture.server);
		popoverEdits = editsOf(ref.route);
		prepared.set(ref.route, prepare(capture, revealed.get(ref.route) ?? [], options.old, dropped, styles, optimizer, images, breakpoints.get(ref.route), parsed));
		// The head script that picks the visitor's platform text, first in the head of a page that writes such text (a page of
		// another route that shows the same words, a not-found page holding the same welcome screen, included).
		const preparedPage = prepared.get(ref.route)!;
		if (platformScript && (platformTexts.has(ref.route) || holdsPlatformText([preparedPage.root, ...preparedPage.before, ...preparedPage.after], sitePlatform.text!))) preparedPage.head.unshift({ tag: 'script', attrs: {}, text: platformScript });
		popoverEdits = undefined;
		const groups = toggled.get(ref.route);
		if (groups) toggled.set(ref.route, withoutViewportStyles(groups, capture.settled));
		for (const e of racPageEmpties.get(ref.route) ?? []) {
			const p = prepared.get(ref.route)!;
			const input = locator(p.root.parentNode as Element)(e.sig, e.nth);
			const id = input && attr(input, 'aria-controls');
			const collection = id ? [...walk(p.root.parentNode as Element)].find((x) => attr(x, 'id') === id) : undefined;
			if (collection) appendEmptyState(collection, e.html);
		}
		for (const r of revealed.get(ref.route) ?? []) if (r.sig) racChips(prepared.get(ref.route)!.root.parentNode as Element, r);
		// The controls whose layer exists only at the phone's width: a switch among them does nothing there (the source branches on the width).
		const reveals = revealed.get(ref.route) ?? [];
		const locate = locator(prepared.get(ref.route)!.root.parentNode as Element);
		const phoneOnly = reveals.filter((r) => r.viewport === PHONE.name && r.sig && !reveals.some((d) => d.key === r.key && d.viewport !== PHONE.name)).map((r) => locate(r.sig!, r.nth ?? 0));
		if (phoneOnly.length) phoneLayerControls.set(ref.route, new Set(phoneOnly.filter((el): el is Element => el !== undefined)));
	}
	revealed.clear();
	// Every page's layers are prepared: their texts are held by the pages alone.
	oneCopy = oneCopyOf();
	templatePorts.routes = undefined;
	let placedFloating = 0;
	for (const [route, panels] of floatingRead) {
		const p = prepared.get(route);
		if (p) placedFloating += applyQwikFloating(p.root.parentNode as Element, panels);
	}
	if (placedFloating) log(`Qwik UI floating panels placed as the old page placed them: ${placedFloating}`);
	if (images.lazy + images.eager + images.responsive + images.someScreens + images.high) log(`images: ${images.lazy} lazy (in no first screen), ${images.eager} eager (in a first screen), ${images.responsive} given a width per device, ${images.preloadsDropped} head preloads dropped, ${images.someScreens} drawn only in one range of widths (lazy, preloaded there), ${images.high} fetched at high priority (a first screen's largest)`);

	const bodyParts = splitBody(new Map([...prepared].map(([route, p]) => [route, { route, before: p.before, after: p.after, htmlAttrs: p.htmlAttrs, bodyAttrs: p.bodyAttrs, head: p.head }])));
	const pathOf = (route: string) => new URL(route, options.old).pathname;
	const sharedParts: PartUse[] = [];
	const usedPorts = templatePorts;
	const appendOf = (el: Element) => {
		for (const p of prepared.values()) {
			const markup = p.appends.get(el);
			if (markup) return markup;
		}
		return undefined;
	};
	const appended = new Map<Element, string>();
	for (const p of prepared.values()) for (const [el, markup] of p.appends) appended.set(el, markup);
	const tabs = new TabsPlan();
	let tabGroups = 0;
	for (const p of prepared.values()) tabGroups += tabs.add(p.root, isRadixTab, (panel) => panelContent.get(panel), (trigger) => tabChanges.get(trigger) ?? []);
	if (tabGroups) log(`tabs on Markless state: ${tabGroups} tab lists`);
	const baseTabs = new BaseTabsPlan();
	let baseTabGroups = 0;
	const emitPanel = (html: string) => emitChildren(parseFragment(html) as unknown as Element, { bind: (el) => bindParts(el, templatePorts) });
	for (const [route, p] of prepared) {
		templatePorts.routes = [route];
		baseTabGroups += baseTabs.add(p.root, isBaseTab, (t) => basePanels.get(t), emitPanel);
	}
	templatePorts.routes = undefined;
	if (baseTabGroups) {
		log(`Base UI tab lists on Markless state: ${baseTabGroups}`);
		templatePorts.plan('radix/roving');
	}
	const ownDelays = new Map<Element, Record<string, string>>();
	for (const [route, p] of prepared) {
		const delays = hoverDelays.get(route) ?? [];
		const locate = delays.length ? locator(p.root.parentNode as Element) : undefined;
		for (const d of delays) {
			const el = locate!(d.sig, d.nth);
			if (el) ownDelays.set(el, { openDelay: String(delayOf(d.open)), delay: String(delayOf(d.open)), closeDelay: String(delayOf(d.close)) });
		}
	}
	for (const [route, p] of prepared) {
		const facts = carouselFacts.get(route) ?? [];
		const locate = facts.length ? locator(p.root.parentNode as Element) : undefined;
		for (const f of facts) {
			const el = locate!(f.sig, f.nth);
			if (!el) continue;
			ownDelays.set(el, { ...ownDelays.get(el), align: f.align });
			if (f.autoplay) {
				el.attrs = [...el.attrs.filter((a) => a.name !== 'data-mm-autoplay' && a.name !== 'data-mm-autoplay-hover'), { name: 'data-mm-autoplay', value: String(f.autoplay) }, ...(f.hover ? [{ name: 'data-mm-autoplay-hover', value: f.hover }] : [])];
				restCarousel(el);
			}
		}
	}
	if (carouselFacts.size) log(`carousels measured: ${[...carouselFacts.values()].reduce((n, f) => n + f.length, 0)}`);
	for (const [route, p] of prepared) {
		const facts = sliderFacts.get(route) ?? [];
		const locate = facts.length ? locator(p.root.parentNode as Element) : undefined;
		for (const f of facts) {
			const el = locate!(f.sig, f.nth);
			if (el) el.attrs = [...el.attrs.filter((a) => a.name !== 'data-mm-step'), { name: 'data-mm-step', value: String(f.step) }];
		}
	}
	let clocked = 0;
	for (const [route, p] of prepared) {
		const marks = clockMarks.get(route) ?? [];
		const locate = marks.length ? locator(p.root.parentNode as Element) : undefined;
		const wrappers = [...walk(p.root.parentNode as Element)].filter((e) => (attr(e, 'class') ?? '').split(/\s+/).includes('recharts-wrapper'));
		for (const mark of marks) {
			const el = mark.chart !== undefined ? chartRegion(wrappers[mark.chart]) : locate!(mark.sig, mark.nth);
			if (!el) continue;
			el.attrs = [...el.attrs.filter((a) => a.name !== 'data-mm-clock'), { name: 'data-mm-clock', value: JSON.stringify(mark.rules) }];
			clocked++;
		}
	}
	if (clocked) {
		usedPorts.plan('clock');
		log(`dates that follow the visitor's clock or time zone: ${clocked}`);
	}
	useMeasuredProps(ownDelays);
	const measuredOf = (el: Element) => ownDelays.get(el);
	const openings = new Map<Element, ScrollerOpening['position']>();
	for (const [route, p] of prepared) {
		const list = scrollerOpenings.get(route) ?? [];
		const locate = list.length ? locator(p.root.parentNode as Element) : undefined;
		for (const s of list) {
			const el = locate!(s.sig, s.nth);
			if (el) openings.set(el, s.position);
		}
	}
	useScrollerOpenings(openings);
	const multipleAccordions = new Set<Element>();
	for (const [route, p] of prepared) {
		const several = (accordionModes.get(route) ?? []).filter((a) => a.multiple);
		const locate = several.length ? locator(p.root.parentNode as Element) : undefined;
		for (const a of several) {
			const el = locate!(a.sig, a.nth);
			if (el) multipleAccordions.add(el);
		}
	}
	if (multipleAccordions.size) log(`accordions with several items open at once: ${multipleAccordions.size}`);
	const multiple = (accordion: Element) => multipleAccordions.has(accordion);
	const disclosures = new DisclosurePlan();
	let disclosureGroups = 0;
	for (const p of prepared.values()) disclosureGroups += disclosures.add(p.root, isRadixDisclosure, (panel) => panelContent.get(panel), multiple);
	if (disclosureGroups) log(`accordions and collapsibles on Markless state: ${disclosureGroups}`);
	const reactState = new ReactStatePlan(libraries?.stateComponents, await cssModuleNames(libraries?.stateComponents ?? [], prepared.values(), options.old, options.source));
	// A closed control whose panel is empty and got no captured content opens nothing on the port: never silently.
	for (const [route, p] of prepared) {
		const ids = new Map<string, Element>();
		for (const el of walk(p.root)) if (attr(el, 'id')) ids.set(attr(el, 'id')!, el);
		const missing = [...walk(p.root)].filter((t) => {
			if (attr(t, 'aria-expanded') !== 'false') return false;
			const panel = ids.get(attr(t, 'aria-controls') ?? '');
			return panel !== undefined && !elementChildren(panel).length && !panelContent.has(panel);
		});
		if (missing.length) log(`  ${route}: ${missing.length} control(s) open a panel no capture filled: ${missing.slice(0, 5).map((t) => JSON.stringify(sigOf(t))).join(', ')}${missing.length > 5 ? ', …' : ''}`);
	}
	const insertedDisclosures = new InsertedDisclosurePlan();
	let pickerCount = 0;
	for (const [route, p] of prepared) {
		const captured = pickers.get(route);
		if (!captured?.pickers.length) continue;
		const locate = locator(p.root.parentNode as Element);
		pickerCount += dayPickers.add(route, captured, locate);
		// A date picker's trigger shows the picked day from the view it shares with the calendar in its layer.
		for (const raw of captured.pickers) if (raw.opener) {
			const trigger = locate(raw.opener.sig, raw.opener.nth);
			if (trigger && dayPickers.opener(route, trigger, raw.opener)) pickerCount++;
			const field = raw.opener.field && locate(raw.opener.field.sig, raw.opener.field.nth);
			if (field && trigger) dayPickers.field(route, captured, field, trigger, raw.opener, locate);
		}
	}
	for (const line of dayPickers.notes) log(`  ${line}`);
	if (pickerCount) {
		log(`react-day-picker calendars on Markless state: ${pickerCount}`);
		templatePorts.plan('day-picker');
	}
	const insertedGroups = insertedDisclosures.add(inserted, [...prepared.values()].map((p) => p.root), multiple);
	if (insertedGroups) log(`disclosures that mount their content in place, on Markless state: ${insertedGroups}`);
	if (disclosureGroups || insertedGroups) templatePorts.plan('panel-motion');
	// A form the old page's script handled (submitting it left the page where it was) does not submit natively.
	const handledForms = new Set<Element>();
	for (const [route, p] of prepared) {
		const locate = locator(p.root.parentNode as Element);
		for (const f of submitted.get(route) ?? []) {
			const el = f.navigates ? undefined : locate(f.sig, f.nth);
			if (el?.tagName === 'form') handledForms.add(el);
		}
	}
	const formBinding: Binding = { extra: ['data-mm-form=""', 'onSubmit={(event) => event.preventDefault()}'] };
	// A handled form given a carried submit handler prevents the submit in that handler's listener.
	const formOf = (el: Element): Binding | undefined => {
		const carried = carriedBinding(el, announced, handledForms.has(el), portedCall);
		if (!handledForms.has(el)) return carried;
		templatePorts.add('form');
		return carried && carried.extra?.some((x) => x.startsWith('onSubmit=')) ? mergeBindings({ extra: ['data-mm-form=""'] }, carried) : mergeBindings(formBinding, carried);
	};
	if (handledForms.size) templatePorts.plan('form');
	const notifyPlan = new NotifyPlan();
	notifyPlan.programmatic = carriesCall('sonnerToast');
	portedCall = (el, port) => (port === 'sonnerToast' ? notifyPlan.programFor(el) : undefined);
	let notifyCount = 0;
	// A form-library form's toast on a passing submit is a notification too, shown by its form's region.
	for (const [route, p] of prepared) notifyCount += notifyPlan.add([...(notified.get(route) ?? []), ...(formLibsRead.get(route) ?? []).flatMap((f) => (f.toast ? [f.toast] : []))], locator(p.root.parentNode as Element), (html, bind) => emitChildren(parseFragment(html) as unknown as Element, bind ? { bind } : {}));
	if (notifyCount) log(`notifications on Markless state: ${notifyCount}`);
	if (notifyPlan.sonner) templatePorts.add('sonner');
	if (notifyPlan.baseToast) templatePorts.add('base-ui/toast');
	// The shared body children holding a live region a page shows its notifications in: that page renders them.
	const ownAfter = new Map<string, number[]>();
	for (const route of prepared.keys())
		bodyParts.after.forEach((c, i) => {
			const el = c.byRoute.get(route);
			if (el && [...walk(el)].some((x) => notifyPlan.hosts(x))) (ownAfter.get(route) ?? ownAfter.set(route, []).get(route)!).push(i);
		});
	// A route whose own body children hold such a region renders all of them itself, after its root.
	const ownExtras = new Map<string, readonly Element[]>();
	for (const [route, extras] of bodyParts.extras) if (extras.some((el) => [...walk(el)].some((x) => notifyPlan.hosts(x)))) ownExtras.set(route, extras);
	const switchPlan = new SwitchPlan();
	let switchGroups = 0;
	for (const [route, p] of prepared) {
		// A switch whose control opens a layer only at the phone's width does nothing there itself (the source branches on the width).
		const phoneOnly = phoneLayerControls.get(route);
		switchGroups += switchPlan.add(switched.get(route) ?? [], locator(p.root.parentNode as Element), (el) => phoneOnly?.has(el) ?? false);
	}
	if (switchGroups) {
		log(`site switches on Markless state: ${switchGroups}`);
		templatePorts.plan('switch');
	}
	const checkables = new CheckablePlan();
	let checkableGroups = 0;
	const emitHtml = (html: string) => emitChildren(parseFragment(html) as unknown as Element, { dropped: (what) => dropped.set(`${what}: not writable as an attribute`, (dropped.get(`${what}: not writable as an attribute`) ?? 0) + 1) });
	// TanStack tables: their state, rows and controls are one table-core state; their checkboxes are no toggles
	// of their own, and a React Aria table among them is no row selection of its own.
	let tableCount = 0;
	for (const [route, p] of prepared) tableCount += tables.add(route, locator(p.root.parentNode as Element));
	for (const line of tables.notes) log(`  ${line}`);
	const tableNotesPlaced = tables.notes.length;
	if (tableCount) log(`TanStack tables on Markless state: ${tableCount}`);
	if (tables.focusesControls) templatePorts.plan('toggle');
	// React Aria tables whose checkboxes choose rows: the rows, the checkboxes and select-all are one state.
	const racTables = new RacTablePlan();
	let racTableCount = 0;
	for (const [route, p] of prepared) racTableCount += racTables.add(p.root, toggled.get(route) ?? [], locator(p.root.parentNode as Element), emitHtml, (el) => tables.claims(el));
	if (racTableCount) log(`React Aria tables with row selection on Markless state: ${racTableCount}`);
	const insideChanges = new Map<string, ReadonlyMap<string, InsideChange>>();
	// The continuing states that change an element of inserted markup, each with its variable; undefined when it carries no such mark.
	const insideStates = (route: string, x: Element): { state: string; dependent: Dependent; v: string }[] | undefined => {
		const ids = insideIds(x);
		if (!ids.length) return undefined;
		return ids.flatMap((id) => {
			const change = insideChanges.get(route)?.get(id);
			const v = change && declaredStates.names(route, declaredRead.get(route) ?? []).get(change.state);
			return change && v ? [{ state: change.state, dependent: change.dependent, v }] : [];
		});
	};
	for (const route of prepared.keys()) {
		const notes: string[] = [];
		const marked = markInserted(toggled.get(route) ?? [], declaredRead.get(route) ?? [], (withinRead.get(route) ?? []).map((r) => ({ ...r, key: withinAliases.get(route)?.get(r.key) ?? r.key })), notes, phoneToggled.get(route));
		if (toggled.has(route)) toggled.set(route, marked.groups);
		if (phoneToggled.has(route)) phoneToggled.set(route, marked.phone);
		if (declaredRead.has(route)) declaredRead.set(route, marked.states);
		if (marked.changes.size) insideChanges.set(route, marked.changes);
		for (const line of notes) log(`  ${route}: ${line}`);
	}
	const lists = new ListPlan();
	let listCount = 0;
	const portRoutes = templatePorts.routes;
	for (const [route, p] of prepared) {
		templatePorts.routes = [route];
		listCount += lists.add(route, p.root, listsRead.get(route) ?? [], (fragment, bind) => emitChildren(fragment, { bind: (x) => mergeBindings(bindParts(x, templatePorts), bind(x)), dropped: (what) => dropped.set(`${what}: not writable as an attribute`, (dropped.get(`${what}: not writable as an attribute`) ?? 0) + 1) }));
	}
	templatePorts.routes = portRoutes;
	for (const line of lists.notes.splice(0)) log(`  ${line}`);
	if (listCount) log(`declared lists on Markless state: ${listCount}`);
	const desktopRadios = new Map<string, ReadonlySet<string>>();
	const emitInserted = (route: string, viewport?: string) => {
		const p = prepared.get(route);
		const taken = viewport === PHONE.name && p ? (desktopRadios.get(route) ?? desktopRadios.set(route, radioGroups([...walk(p.root)].filter((el) => !inPhoneCopy(el)))).get(route)!) : new Set<string>();
		const own = (html: string, top?: Binding): string => {
			const fragment = parseFragment(html) as unknown as Element;
			const tops = elementChildren(fragment);
			const kids = new Map<Element, Binding>(top ? tops.map((el) => [el, top] as const) : []);
			return emitChildren(fragment, {
				dropped: (what) => dropped.set(`${what}: not writable as an attribute`, (dropped.get(`${what}: not writable as an attribute`) ?? 0) + 1),
				bind: (x) => {
					const was = templatePorts.routes;
					templatePorts.routes = [route];
					const radio = phoneRadioName(x, taken, tops);
					const binding = mergeBindings(mergeBindings(mergeBindings(mergeBindings(bindParts(x, templatePorts, true), kids.get(x)), lists.within(route)(x)), valueBinding(x)), radio ? { omit: ['name'], extra: [`name=${JSON.stringify(radio)}`] } : undefined);
					templatePorts.routes = was;
					const slots = layersAt(x).map((at) => `${route}\0${at}`);
					const held = slots.flatMap((at) => {
						const layer = insertedLayers.get(at);
						if (layer) insertedLayersUsed.add(at);
						return layer ? [layer] : [];
					});
					const placed = slots.length ? mergeBindings(binding, { omit: [LAYER_AT], ...(held.length ? { inserts: held.map((o) => ({ before: null, markup: o.markup })), declare: held.flatMap((o) => o.declare) } : {}) }) : binding;
					const bound = insideStates(route, x);
					if (bound === undefined) return placed;
					if (!bound.length) return mergeBindings(placed, { omit: [INSIDE] });
					const inside = insideBinding(x, bound, own);
					if (inside.refused) log(`  ${route}: ${bound.map((b) => `"${b.state}"`).join(' and ')} change${bound.length === 1 ? 's' : ''} ${inside.refused} of a <${x.tagName}> inside inserted markup, which is not written`);
					for (const [kid, bound] of inside.kids) kids.set(kid, mergeBindings(kids.get(kid), bound)!);
					return mergeBindings(placed, inside.binding);
				},
			});
		};
		return own;
	};
	for (const [route, p] of prepared) checkableGroups += checkables.add(p.root, toggled.get(route) ?? [], locator(p.root.parentNode as Element), emitHtml, (el) => racTables.claims(el) || tables.claims(el), emitInserted(route));
	// The phone copies' own toggles, named in the phone document and bound where the port writes those elements.
	for (const [route, p] of prepared) {
		const groups = phoneToggled.get(route);
		const at = groups && p.phone && viewportLocator(p);
		if (at) checkableGroups += checkables.add(p.root, groups, (sig, nth) => at(sig, nth, PHONE.name), emitHtml, (el) => racTables.claims(el) || tables.claims(el), emitInserted(route, PHONE.name));
	}
	if (checkableGroups) {
		log(`checkboxes, switches, toggles and radio groups on Markless state: ${checkableGroups}`);
		templatePorts.plan('toggle');
	}
	let declaredCount = 0;
	for (const [route, p] of prepared) declaredCount += declaredStates.add(route, p.root, declaredRead.get(route) ?? [], viewportLocator(p), emitHtml, (el) => mergeBindings(checkables.bind(el), switchPlan.bind(el)), (html, viewport) => emitInserted(route, viewport)(html), [...(insideChanges.get(route)?.values() ?? [])].flatMap((c) => (c.dependent.inside ? [c] : [])).map((c) => ({ ...c.dependent.inside!.holder, viewport: declaredRead.get(route)?.find((s) => s.name === c.state)?.viewport })), (el, before, html, when) => checkables.join(el, before, html, when));
	for (const line of declaredStates.notes) log(`  ${line}`);
	for (const at of insertedLayers.keys()) if (!insertedLayersUsed.has(at)) log(`  ${at.split('\0')[0]}: a layer that mounted beside its control inside inserted markup (${at.split('\0')[1]}) is not where that markup is written`);
	for (const [route, p] of prepared) {
		const css = declaredStates.storedCss(route);
		if (css) p.bodyCss.push(css);
		// Ahead of every other head script, so the attribute is on <html> before anything paints.
		const script = declaredStates.storedScript(route);
		if (script) p.head.unshift({ tag: 'script', attrs: {}, text: script });
	}
	if (declaredCount) log(`declared states on Markless state: ${declaredCount}`);
	const liveCopies = new LiveCopies();
	let liveCount = 0;
	for (const [, p] of prepared) liveCount += liveCopies.add(p.root, [...checkables.insertedAt(), ...declaredStates.insertedAt()]);
	gateInsertedRuns((el) => liveCopies.gate(el));
	if (liveCount) log(`viewport copies whose arms render only at their widths: ${liveCount}`);
	const charts = new ChartPlan();
	let chartCount = 0;
	const unplacedCharts: { route: string; chart: string }[] = [];
	for (const [route, p] of prepared) {
		const placed = charts.add(p.root, chartFacts.get(route) ?? [], locator(p.root.parentNode as Element), emitHtml);
		for (const chart of charts.unplaced.splice(0)) {
			unplacedCharts.push({ route, chart });
			log(`chart not placed ${route}: ${chart}`);
		}
		// The charts' CSS rides the page's own stylesheet, as its body styles do: one request less before first paint.
		if (placed) p.bodyCss.unshift(CHART_CSS);
		chartCount += placed;
	}
	if (chartCount) {
		log(`recharts charts on Markless state: ${chartCount} charts`);
		templatePorts.plan('recharts');
	}
	let racCalendarCount = 0;
	for (const [route, p] of prepared) {
		const captured = racCalendarsRead.get(route);
		if (captured?.calendars.length) racCalendarCount += racCalendars.add(route, captured, (locale) => racMessages.get(locale), locator(p.root.parentNode as Element), emitHtml);
	}
	for (const line of racCalendars.notes) log(`  ${line}`);
	if (racCalendarCount) {
		log(`React Aria calendars on Markless state: ${racCalendarCount}`);
		templatePorts.plan('react-aria/calendar');
	}
	// Form-library forms: each field's errors and shown value on Markless state, validated with the old source's schema.
	const formLibs = new FormPlan(await formSources(options.source, join(state, 'usage.json')));
	let formLibCount = 0;
	for (const [route, p] of prepared) formLibCount += formLibs.add(route, formLibsRead.get(route) ?? [], locator(p.root.parentNode as Element), emitHtml);
	for (const line of formLibs.notes) log(`  ${line}`);
	if (formLibCount) log(`form-library forms on Markless state: ${formLibCount}`);
	// Radix forms: each Form.Message the source renders on a match, placed where it renders, with the source's matchers.
	const radixForms = new RadixFormPlan(await radixFormSources(options.source, librariesPath));
	let radixFormCount = 0;
	for (const [route, p] of prepared) radixFormCount += radixForms.add(route, p.root.parentNode as Element, emitHtml);
	for (const line of radixForms.notes) log(`  ${line}`);
	if (radixFormCount) log(`Radix forms with their validity messages: ${radixFormCount}`);
	handledBy((el) => checkables.bind(el) !== undefined || baseTabs.bind(el) !== undefined || insertedDisclosures.bind(el) !== undefined || dayPickers.handles(el) || racCalendars.within(el) || racTables.bind(el) !== undefined || tables.claims(el));
	// input-otp fields, used once each on the old page for the caret their site renders and the text that shows their value.
	const otps = new OtpPlan();
	let otpFields = 0;
	for (const [route, p] of prepared) {
		const fields = otpsRead.get(route);
		if (fields && [...walk(p.root)].some((el) => attr(el, 'data-input-otp-container') !== undefined)) otpFields += otps.add(fields, locator(p.root.parentNode as Element), (html) => emitChildren(parseFragment(html) as unknown as Element));
	}
	if (otpFields) log(`input-otp fields on Markless state: ${otpFields}`);
	const selects = new SelectPlan();
	const racSelect = (el: Element) => attr(el, 'aria-haspopup') === 'listbox' && candidatesOf(el).some((c) => c.library === 'react-aria-components');
	const emitTrigger = (html: string) => emitChildren(parseFragment(html) as unknown as Element, { bind: (el) => bindParts(el, templatePorts) });
	for (const [route, p] of prepared) {
		templatePorts.routes = [route];
		selects.add(p.root, (el) => !charts.showsValue(el) && (portFor(el) === 'base-ui/select' || portFor(el) === 'radix/select' || (racSelect(el) && !racCalendars.within(el))), emitTrigger);
	}
	templatePorts.routes = undefined;
	// A demo's recorded uses never take over an element another plan puts on Markless state (a disclosure, a tab, a toggle).
	const scenePlan = new ScenePlan((el) => [tabs, baseTabs, disclosures, insertedDisclosures, selects, checkables, switchPlan, notifyPlan, otps].some((plan) => plan.bind(el) !== undefined));
	let sceneCount = 0;
	for (const [route, p] of prepared) {
		const list = scenes.get(route) ?? [];
		const locate = list.length ? locator(p.root.parentNode as Element) : undefined;
		for (const { scene, listed } of list) {
			const region = locate!(scene.sig, scene.nth);
			if (region && scenePlan.add(scene, region, listed)) sceneCount++;
			else if (!region) log(`  recorded uses not played: ${scene.sig}#${scene.nth} is not on the converted page`);
		}
	}
	if (sceneCount) {
		log(`demos playing their recorded uses on Markless state: ${sceneCount}`);
		templatePorts.plan('scene');
		templatePorts.plan('form');
	}
	scenes.clear();
	for (const why of scenePlan.refused) log(`  recorded uses not played: ${why}`);
	for (const [container, r] of replaced) {
		replacedParts.set(container, { append: r.markup });
		for (const child of childrenOf(container)) if (isElement(child)) replacedParts.set(child, mergeBindings(replacedParts.get(child), { extra: [`data-mm-before=${JSON.stringify(r.key)}`] })!);
		replacedParts.set(r.trigger, mergeBindings(replacedParts.get(r.trigger), { extra: [`data-mm-replace=${JSON.stringify(r.key)}`] })!);
	}
	const withAppend = (el: Element, binding: Binding | undefined): Binding | undefined => ownBinding(el, binding);
	const ownBinding = (el: Element, binding: Binding | undefined): Binding | undefined => {
		// A site component the site lists for a page element renders it, and what it shows, itself.
		const standIn = pageComponentOf(el, siteComponents);
		if (standIn) {
			// It renders the controls the old page had there, so the page's registry carries their parts.
			for (const x of walk(el)) if (x !== el) bindParts(x, usedPorts);
			for (const port of standIn.ports ?? []) usedPorts.add(port);
			return { replace: `<${componentName(standIn)} />` };
		}
		const markup = appended.get(el);
		binding = mergeBindings(replacedParts.get(el), binding);
		const keyed = triggerKeys.get(el);
		binding = mergeBindings(binding, keyed ? { extra: [`data-mm-key=${JSON.stringify(keyed)}`] } : undefined);
		binding = mergeBindings(binding, portAttributes(el));
		// A React Aria DisclosureGroup that lets several Disclosures be expanded (allowsMultipleExpanded writes nothing).
		binding = mergeBindings(binding, multipleAccordions.has(el) && attr(el, 'data-rac') !== undefined ? { extra: ['data-mm-multiple=""'] } : undefined);
		binding = mergeBindings(binding, portFor(el) === 'shadcn/message-scroller' ? bindScroller(el) : undefined);
		// The port a plan's binding needs belongs to the routes being emitted.
		const needs = <T>(found: T, ...ports: string[]): T => {
			if (found) for (const port of ports) templatePorts.add(port);
			return found;
		};
		needs(attr(el, 'data-mm-clock') !== undefined, 'clock');
		binding = mergeBindings(needs(dayPickers.bind(el), 'day-picker'), binding);
		binding = mergeBindings(needs(racCalendars.bind(el), 'react-aria/calendar'), binding);
		binding = mergeBindings(racTables.bind(el), binding);
		binding = mergeBindings(tables.bind(el), binding);
		binding = mergeBindings(needs(formLibs.bind(el), 'form-library'), binding);
		binding = mergeBindings(needs(radixForms.bind(el), 'radix/form'), binding);
		for (const markup of scenePlan.markupOf(el)) for (const shown of walk(parseFragment(markup) as unknown as Element)) if (isElement(shown)) needs(true, ...[portFor(shown)].filter((p): p is string => Boolean(p)));
		binding = mergeBindings(reactState.bind(el), binding);
		binding = mergeBindings(declaredStates.bind(el), binding);
		binding = mergeBindings(liveCopies.bind(el), binding);
		binding = mergeBindings(lists.bind(el), binding);
		const own = mergeBindings(needs(scenePlan.bind(el), 'scene', 'form'), mergeBindings(mergeBindings(mergeBindings(mergeBindings(mergeBindings(mergeBindings(mergeBindings(mergeBindings(mergeBindings(mergeBindings(tabs.bind(el), needs(baseTabs.bind(el), 'radix/roving')), needs(charts.bind(el), 'recharts')), needs(disclosures.bind(el), 'panel-motion')), needs(insertedDisclosures.bind(el), 'panel-motion')), selects.bind(el)), needs(checkables.bind(el), 'toggle')), needs(switchPlan.bind(el), 'switch')), mergeBindings(notifyPlan.bind(el), formOf(el))), mergeBindings(otps.bind(el), binding)), bindMount(el)));
		const withOpened = withInPlace(el, own);
		return markup ? mergeBindings(withOpened, { append: markup }) : withOpened;
	};
	void appendOf;
	// A table's rows and hideable cells are emitted by its plan, with every plan's bindings, as their page is.
	tables.emitter = (el, declarations) => emitElement(el, { declarations, bind: (x) => withAppend(x, bindParts(x, usedPorts)), dropped: (what) => dropped.set(`${what}: not writable as an attribute`, (dropped.get(`${what}: not writable as an attribute`) ?? 0) + 1) });
	tables.emitHtml = emitHtml;
	// A form's list rows are emitted by its plan once, as their row template, with every plan's bindings.
	formLibs.emitter = (el, declarations) => emitElement(el, { declarations, bind: (x) => withAppend(x, bindParts(x, usedPorts)) });
	// What a page gives an element beyond its markup (what a control shows on use, a trigger's layer key, measured
	// props) is part of its identity: two pages' alike code blocks whose View Code shows different sources are not one.
	const insertedInto = new Map<Element, string>();
	const replaceKeys = new Map<Element, string>();
	for (const [container, r] of replaced) {
		replaceKeys.set(r.trigger, r.key);
		for (const child of childrenOf(container)) if (isElement(child)) replaceKeys.set(child, r.key);
	}
	for (const i of inserted) insertedInto.set(i.parent, `${insertedInto.get(i.parent) ?? ''}${i.markup}`);
	// A tab list and its triggers share their state with the panels: what every panel of the list shows is theirs too,
	// so a list alike on two pages is not shared apart from its panels (each would declare its own state).
	const groupContent = new Map<Element, string>();
	for (const p of prepared.values()) {
		const byId = new Map<string, Element>();
		for (const el of walk(p.root)) {
			const id = attr(el, 'id');
			if (id) byId.set(id, el);
		}
		for (const list of walk(p.root)) {
			if (attr(list, 'role') !== 'tablist') continue;
			const triggers = [...walk(list)].filter((t) => attr(t, 'role') === 'tab');
			const panels = triggers.map((t) => byId.get(attr(t, 'aria-controls') ?? '')).filter((x): x is Element => x !== undefined);
			const content = [...panels.map((x) => panelContent.get(x) ?? ''), ...triggers.map((t) => JSON.stringify(basePanels.get(t) ?? ''))].join('\u0002');
			if (!content.replace(/[\u0002"]/g, '')) continue;
			for (const el of [list, ...triggers]) groupContent.set(el, content);
		}
		// Any other control whose panel shows captured content (an accordion's or collapsible's trigger) shares it too.
		for (const el of walk(p.root)) {
			const panel = byId.get(attr(el, 'aria-controls') ?? '');
			const content = panel && panelContent.get(panel);
			if (content && !groupContent.has(el)) groupContent.set(el, content);
		}
	}
	const ownContent = (el: Element): string | undefined => {
		const panel = basePanels.get(el);
		const own = [appended.get(el), inPlaceLayers.get(el)?.map((o) => o.markup).join(''), replaced.get(el)?.markup, replaceKeys.get(el), groupContent.get(el), panelContent.get(el), panel && JSON.stringify(panel), insertedInto.get(el), triggerKeys.get(el), measuredOf(el) && JSON.stringify(measuredOf(el)), notifyPlan.nameOf(el), declaredStates.nameOf(el), lists.nameOf(el), scenePlan.nameOf(el), tables.nameOf(el), charts.bind(el)?.declare?.[0]].filter((x): x is string => Boolean(x));
		return own.length ? own.join('\u0001') : undefined;
	};
	// Their bind is a lookup; a TanStack table's emits its rows on first bind, so it is left out.
	const statePlans: { bind(el: Element): Binding | undefined }[] = [tabs, baseTabs, disclosures, insertedDisclosures, selects, checkables, switchPlan, declaredStates, lists, notifyPlan, otps, scenePlan, dayPickers, racCalendars, racTables, charts];
	// An app component's state is found last, on elements no other plan binds.
	const bound = (el: Element) => statePlans.some((plan) => plan.bind(el)) || tables.nameOf(el) !== undefined;
	let stateInstances = 0;
	const emitRows = (fragment: ParentNode, bind: (el: Element) => Binding | undefined) => emitChildren(fragment, { bind: (x) => mergeBindings(bindParts(x, templatePorts), bind(x)), dropped: (what) => dropped.set(`${what}: not writable as an attribute`, (dropped.get(`${what}: not writable as an attribute`) ?? 0) + 1) });
	// A layer an app component's state reaches is written in its page, where that state is declared.
	const stateLayers = new Map<string, PageLayer[]>();
	for (const [route, p] of prepared) {
		const keys = new Set(p.layers.map((l) => l.key));
		const searched = p.layers.filter((l) => l.tops && l.again && !l.declare?.length);
		const rows = { rows: rowsRead.get(route) ?? [], name: placesIn(p.root.parentNode as Element), locate: locator(p.root.parentNode as Element), emit: emitRows };
		stateInstances += reactState.add(p.root, bound, (el) => [triggerKeys.get(el), attr(el, 'aria-controls'), attr(el, 'id')].some((k) => k !== undefined && keys.has(k)), searched.map((l) => ({ key: l.key, tops: l.tops! })), rows);
		const reached = searched.filter((l) => l.tops!.some((top) => [...walk(top)].some((x) => reactState.bind(x))));
		if (reached.length) stateLayers.set(route, reached);
	}
	const stateFacts = libraries?.stateComponents ?? [];
	if (stateFacts.length) log(`app components on React state: ${stateFacts.length - stateFacts.filter((c) => c.refused).length} converted from the source, ${stateFacts.filter((c) => c.refused).length} not (effects, refs, library hooks, props in their markup); ${stateInstances} found on these pages${reactState.counts.size ? ` (${[...reactState.counts].map(([c, n]) => `${c} ${n}`).join(', ')})` : ''}`);
	statePlans.push(reactState);
	const declares = (el: Element) => statePlans.flatMap((plan) => plan.bind(el)?.declare ?? []);
	const factored: Factored = factor(new Map([...prepared].map(([route, p]) => [route, p.root])), { bind: (el) => withAppend(el, bindParts(el, usedPorts)), extra: ownContent, enter: (routes) => (usedPorts.routes = routes), declares, computed: (line) => reactState.declaresComputed(line) });
	usedPorts.routes = undefined;
	const pathnames = [...new Set(htmlRoutes.map((r) => pathOf(r)))];
	const folders = folderSet(pathnames);
	const written = new Map<string, string>();
	const out: ConvertedRoute[] = [];
	const byFile = new Map<string, { route: string; search: string; markup: string; root: string; planned?: string; leading: string; after: readonly { markup: string; toaster?: boolean; layer?: string }[]; parts: PartUse[]; declarations: string[]; layers: readonly string[] }[]>();
	const noteDropped = (what: string) => dropped.set(`${what}: not writable as an attribute`, (dropped.get(`${what}: not writable as an attribute`) ?? 0) + 1);
	const layers = layerTable(new Map([...prepared].map(([route, p]) => [route, p.layers.filter((l) => !stateLayers.get(route)?.includes(l))])));
	const afterKeys = new Map<string, string>();
	const bodyAfter = bodyAfterModule(bodyParts, (el) => withInPlace(el, bindParts(el, usedPorts)), noteDropped, ownAfter.size > 0, afterKeys);
	// Markless wires no handler and no state the Document renders: a page's own body children that hold some (a header
	// with a site component, a control on Markless state) are rendered by the page, in their place around its root.
	const wired = (x: Element) => {
		if (pageComponentOf(x, siteComponents)) return true;
		const b = withAppend(x, undefined);
		return Boolean(b?.declare?.length || b?.extra?.some((e) => /^on[A-Z]/.test(e)));
	};
	for (const [route, extras] of pagesWiring(bodyParts.extras, wired)) if (!ownExtras.has(route)) ownExtras.set(route, extras);
	const fragmentPrefix = await fragmentPath(app);
	const fileOf = (route: string) => (route === NOT_FOUND ? 'pages/404.tsui' : pageFile(new URL(route, options.old).pathname, folders));
	const variantPlans = new Map<string, { readonly base: string; readonly plan: QueryVariants; failed?: string; readonly used: Set<string>; readonly components: Set<SharedComponent> }>();
	const byPage = new Map<string, string[]>();
	for (const route of prepared.keys()) (byPage.get(fileOf(route)) ?? byPage.set(fileOf(route), []).get(fileOf(route))!).push(route);
	for (const [file, routes] of byPage) {
		const searches = routes.map((r) => new URL(r, options.old).search);
		if (routes.length < 2 || new Set(searches).size !== routes.length) continue;
		const base = routes[searches.indexOf('')] ?? routes[0]!;
		const others = routes.filter((r) => r !== base);
		variantPlans.set(file, { base, plan: queryVariants(prepared.get(base)!.root, new Map(others.map((r) => [new URL(r, options.old).search, prepared.get(r)!.root])), ownContent), used: new Set(), components: new Set() });
	}
	for (const [route, p] of prepared) {
		const url = new URL(route, options.old);
		const file = fileOf(route);
		const parts: PartUse[] = [];
		const declarations: string[] = [];
		onRoute(route);
		usedPorts.routes = [route];
		const variant = variantPlans.get(file);
		const emitRoot = (planned?: NonNullable<typeof variant>) =>
			emitElement(p.root, {
				declarations,
				bind: (el): Binding | undefined => {
					const shared = planned?.plan.holds.has(el) ? undefined : factored.binding(route, el);
					if (planned && shared) planned.components.add(factored.of(el)!);
					let own = shared ?? withAppend(el, bindParts(el, usedPorts));
					if (planned && own?.replace === undefined) {
						if (planned.plan.unaligned.has(el) && own?.children === undefined) planned.failed ??= `<${el.tagName}${attr(el, 'data-slot') ? ` data-slot="${attr(el, 'data-slot')}"` : ''}> differs in what a visitor sees`;
						const keys = planned.plan.expressions.get(el);
						if (keys) {
							for (const key of Object.values(keys)) planned.used.add(key);
							own = { ...own, expressions: { ...Object.fromEntries(Object.entries(keys).map(([name, key]) => [name, variantValue(key)])), ...own?.expressions } };
						}
					}
					if (el !== p.root) return own;
					if (planned && own?.replace !== undefined) planned.failed ??= 'the page root is a component';
					return mergeBindings(own, { extra: [ROOT_HANDLERS, ...(planned ? [variantPick(fragmentPrefix)] : [])] });
				},
				dropped: noteDropped,
			});
		const rootMarkup = emitRoot();
		const plannedRoot = variant?.base === route ? emitRoot(variant) : undefined;
		// The layers only this page portals are the page's, beside its root at the end of the body, so its server code
		// carries only its own. Markless renders a fragment root of components only inside branches: both are arms of
		// a branch on a module constant, which never changes.
		const pageLayers = layers.own(route);
		// A toaster nests a repeat in a repeat's rows, which Markless renders only outside a branch: it stays in the old order between them.
		const after: { markup: string; toaster?: boolean; layer?: string }[] = [];
		const owned = ownAfter.get(route);
		if (bodyAfter && owned?.length) {
			let from = 0;
			for (const i of owned) {
				for (let j = from; j < i; j++) after.push({ markup: `<BodyAfter${j} route={${lit(afterKeys.get(route) ?? route)}} />` });
				const el = bodyParts.after[i]!.byRoute.get(route)!;
				after.push({ markup: emitElement(el, { declarations, bind: (x) => mergeBindings(bindParts(x, usedPorts), notifyPlan.bind(x)), dropped: noteDropped }), toaster: notifyPlan.rendersToasts(el) });
				from = i + 1;
			}
			for (let j = from; j < bodyParts.after.length; j++) after.push({ markup: `<BodyAfter${j} route={${lit(afterKeys.get(route) ?? route)}} />` });
		} else if (bodyAfter) after.push({ markup: `<BodyAfter route={${lit(afterKeys.get(route) ?? route)}} />` });
		const emitOwn = (el: Element) =>
			emitElement(el, {
				declarations,
				bind: (x) => {
					const own = withAppend(x, bindParts(x, usedPorts));
					return x === el && !own?.replace ? mergeBindings(own, { extra: [ROOT_HANDLERS] }) : own;
				},
				dropped: noteDropped,
			});
		const ownedExtras = ownExtras.get(route) ?? [];
		const leading = ownedExtras.filter((el) => p.before.includes(el) && !notifyPlan.rendersToasts(el)).map(emitOwn).join('');
		for (const el of ownedExtras.filter((x) => !p.before.includes(x) || notifyPlan.rendersToasts(x))) after.push({ markup: emitOwn(el), toaster: notifyPlan.rendersToasts(el) });
		if (!ownExtras.has(route)) for (const el of trailingExtras(bodyParts, route)) after.push({ markup: emitElement(el, { declarations, bind: (x) => bindParts(x, usedPorts), dropped: noteDropped }) });
		// A copy control's text rides in the page's HTML as the old page's props did (an attribute: template content must be literal).
		const copied = Object.entries(p.clipboard).map(([key, text]) => `<template data-mm-clipboard=${lit(key)} data-mm-text={${lit(text)}}${p.copyLabels[key] !== undefined ? ` data-mm-label=${lit(p.copyLabels[key]!)}` : ''}${p.copyFrom[key] !== undefined ? ` data-mm-from=${lit(p.copyFrom[key]!)}` : ''}></template>`).join('') + Object.entries(p.downloads).map(([key, file]) => { const { name, type, text } = JSON.parse(file) as { name: string; type: string; text: string }; return `<template data-mm-download=${lit(key)} data-mm-name=${lit(name)} data-mm-type=${lit(type)} data-mm-text={${lit(text)}}></template>`; }).join('');
		// What a declared state added at the end of the old body, shown while the state holds.
		// A state found continuing from it changes what it holds by attribute (data-mm-inside), as inside markup inserted in place.
		const layerKids = new Map<Element, Binding>();
		const emitLayer = (html: string, top?: Binding): string => {
			const fragment = parseFragment(html) as unknown as Element;
			const tops = new Set(elementChildren(fragment));
			return emitChildren(fragment, {
				declarations,
				bind: (x) => {
					const own = mergeBindings(mergeBindings(mergeBindings(bindParts(x, usedPorts), lists.within(route)(x)), valueBinding(x)), tops.has(x) ? top : undefined);
					const kid = layerKids.get(x);
					const bound = insideStates(route, x);
					if (bound === undefined) return kid ? mergeBindings(own, kid) : own;
					if (!bound.length) return mergeBindings(mergeBindings(own, kid), { omit: [INSIDE] });
					const inside = insideBinding(x, bound, emitLayer);
					if (inside.refused) log(`  ${route}: ${bound.map((b) => `"${b.state}"`).join(' and ')} change${bound.length === 1 ? 's' : ''} ${inside.refused} of a <${x.tagName}> inside what a state added at the end of the body, which is not written`);
					for (const [k, bound] of inside.kids) layerKids.set(k, mergeBindings(layerKids.get(k), bound)!);
					return mergeBindings(mergeBindings(own, kid), inside.binding);
				},
				dropped: noteDropped,
			});
		};
		for (const l of declaredStates.layersOf(route)) after.push({ markup: `@if (${l.when}) { <>${emitLayer(l.html)}</> }` });
		after.push(...pageLayers.map((n) => ({ markup: `<${n} />`, layer: n })), ...(stateLayers.get(route) ?? []).map((l) => ({ markup: l.again!(declarations, (x) => reactState.bind(x)) })), ...p.siteLayers.map((c) => ({ markup: `<${layersName(c)} />` })), { markup: copied });
		const list = byFile.get(file) ?? [];
		list.push({ route, search: url.search, markup: pageMarkup(rootMarkup, leading, after), root: rootMarkup, ...(plannedRoot !== undefined ? { planned: plannedRoot } : {}), leading, after, parts, declarations, layers: pageLayers });
		byFile.set(file, list);
	}
	usedPorts.routes = undefined;
	lists.unplaced();
	for (const line of lists.notes) log(`  ${line}`);
	const partsDir = (from: string) => relative(dirname(join(app, from)), join(app, 'lib', 'parts')).replace(/^(?!\.)/, './');
	for (const [file, variants] of byFile) {
		const variant = variantPlans.get(file);
		const base = variants.find((v) => v.route === variant?.base) ?? variants.find((v) => v.search === '') ?? variants[0]!;
		const others = variants.filter((v) => v !== base);
		const static_ = variant && base.planned !== undefined ? staticVariants(base, others, variant, layers) : undefined;
		const imports = new Set<string>(["import type { PageProps } from '@markless/router';"]);
		for (const component of static_?.differs ? variant!.components : static_ ? factored.used(base.route) : variants.flatMap((v) => factored.used(v.route))) imports.add(`import ${component.name} from '${relative(dirname(join(app, file)), join(app, component.file)).replace(/^(?!\.)/, './')}';`);
		for (const v of variants) for (const part of v.parts) imports.add(part.import(partsDir(file)));
		if (bodyAfter) {
			const ranges = [...new Set(variants.flatMap((v) => [...v.markup.matchAll(/<(BodyAfter\d+) /g)].map((m) => m[1]!)))];
			imports.add(`import BodyAfter${ranges.length ? `, { ${ranges.join(', ')} }` : ''} from '${relative(dirname(join(app, file)), join(app, 'components', 'converted', 'body-after.tsui')).replace(/^(?!\.)/, './')}';`);
		}
		for (const name of static_ ? static_.layers : variants.flatMap((v) => v.layers)) imports.add(`import ${name} from '${relative(dirname(join(app, file)), join(app, 'components', 'converted', 'layers', `${name.replace(/^Layer/, 'layer-')}.tsui`)).replace(/^(?!\.)/, './')}';`);
		const pathExpr = lit(pathOf(base.route));
		if (variant && others.length) log(static_ ? `${pathOf(base.route)}: ${others.length + 1} captured queries written as one page built ahead, ${static_.differs ? 'the query resolved in the browser' : 'all alike'}` : `${pathOf(base.route)}: rendered per query on the server: ${variant.failed ?? 'what follows the page differs by query'}`);
		let markup: string;
		if (static_) markup = `\t${static_.markup}\n`;
		else if (!others.length) markup = `\t${base.markup}\n`;
		else {
			const arms = others.map((v) => `\t\t@case ${lit(v.search)}: {\n\t\t\t${v.markup}\n\t\t}`).join('\n');
			// A page whose root is a bare @switch builds but is no page module at request time; in a fragment it is.
			markup = `\t<>\n\t@switch (search) {\n${arms}\n\t\t@default: {\n\t\t\t${base.markup}\n\t\t}\n\t}\n\t</>\n`;
		}
		const perQuery = others.length > 0 && !static_;
		if (markup.includes(`(${PAGE_SHOWN})`)) imports.add(`const ${PAGE_SHOWN} = true;`);
		const usesPath = markup.includes('path={path}') || markup.includes('path ===');
		const declared = [...new Set(variants.flatMap((v) => v.declarations)), ...(static_?.differs ? VARIANT_DECLARATIONS : [])];
		if (declared.length) imports.add(`import { ${[...(static_?.differs || declared.some((d) => reactState.declaresComputed(d)) ? ['computed'] : []), 'state'].join(', ')} } from '@markless/core';`);
		if (static_?.differs) imports.add(`const ${VARIANT_TABLE}: Readonly<Record<string, Readonly<Record<string, string>>>> = ${JSON.stringify(static_.table)};`);
		const source = `${GENERATED} (${variants.map((v) => v.route).join(', ')})\n${[...imports].join('\n')}\n\nexport default function Page(${perQuery ? '{ url }: PageProps' : '_props: PageProps'}) @{\n${usesPath ? `\tconst path = ${pathExpr};\n` : ''}${perQuery ? '\tconst search = url.search;\n' : ''}${declared.map((d) => `\t${d}\n`).join('')}\n${markup}}\n`;
		written.set(file, source);
		for (const v of variants) out.push({ route: v.route, page: file, bytes: v.markup.length, parts: v.parts });
	}

	if (docsearchConfigured()) usedPorts.add('docsearch');
	if (lateFontPages.size) usedPorts.add('late-fonts');
	const siteParts = await stat(join(app, 'lib', 'site', 'parts.ts')).then(() => true, () => false);
	// The library parts of what each page holds outside its root count for that page, before its registry and handlers are written.
	for (const [route, els] of bodyParts.extras) {
		usedPorts.routes = [route];
		for (const el of els) for (const x of walk(el)) bindParts(x, usedPorts);
	}
	usedPorts.routes = undefined;
	const appDir = (from: string) => relative(dirname(join(app, from)), app).replace(/^(?!\.)/, './');
	// Each page's root delegates to a registry of only the ports its own markup, the regions it shares and its layers use.
	const registrySets = new Map<string, ReadonlySet<string>>();
	const registry = (modules: ReadonlySet<string>) => {
		const path = registryPath(modules);
		registrySets.set(path, modules);
		return path;
	};
	const shared: Registries = { behave: () => registry(new Set(usedPorts)), mount: () => registry(new Set(mountingPorts(usedPorts))) };
	for (const [file, source] of written) {
		const ports = usedPorts.of(byFile.get(file)!.map((v) => v.route));
		const handlers = bodyHandlers(ports, siteParts).join(' ');
		written.set(file, withSiteImports(withPartImports(source.replaceAll(ROOT_HANDLERS, handlers), partsDir(file), { ...shared, behave: () => registry(ports) }), siteComponents, appDir(file)));
	}
	if (!options.only?.length) await rm(join(app, 'pages'), { recursive: true, force: true });
	await rm(join(app, 'components', 'converted'), { recursive: true, force: true });
	for (const [file, source] of written) {
		await mkdir(dirname(join(app, file)), { recursive: true });
		await writeFile(join(app, file), appUrlDeclaration(source));
	}
	for (const component of factored.components) {
		const imports = [...new Set(sharedParts.map((part) => part.import(partsDir(component.file))))].join('\n');
		await mkdir(dirname(join(app, component.file)), { recursive: true });
		await writeFile(join(app, component.file), appUrlDeclaration(withSiteImports(withPartImports(imports ? component.source.replace('\n', `\n${imports}\n`) : component.source, partsDir(component.file), shared), siteComponents, appDir(component.file))));
	}
	const documentParts: PartUse[] = [];
	// DocSearch's button keys and loading on intent run from the head, before the first paint and the first press.
	const shell = docsearchShell();
	const headScripts: (string | { name: string; attributes: string })[] = docsearchConfigured() ? ['DOCSEARCH_SCRIPT', ...(shell ? [{ name: 'DOCSEARCH_SHELL', attributes: 'type="text/html" data-mm-docsearch-shell' }] : [])] : [];
	if (headScripts.length) documentParts.push({ part: 'docsearch', import: (dir) => `import { DOCSEARCH_SCRIPT${shell ? ', shellScript' : ''} } from '${dir}/docsearch.ts';${shell ? `\nimport DOCSEARCH_SHELL_HTML from '${dir}/docsearch-shell.ts';\nconst DOCSEARCH_SHELL = shellScript(DOCSEARCH_SHELL_HTML);` : ''}` });
	if (fontPreloadCount) log(`font preloads: ${fontPreloadCount} first-screen web fonts that only a stylesheet named are preloaded`);
	if (lateFontPages.size) {
		headScripts.push('LATE_FONTS_SCRIPT');
		documentParts.push({ part: 'late-fonts', import: (dir) => `import { LATE_FONTS_SCRIPT } from '${dir}/late-fonts.ts';` });
	}
	// A theme toggle the site names switches the theme from the first paint, before the page's code has arrived.
	const toggle = themeToggleOf(await readFile(join(app, 'lib', 'site', 'controls.json'), 'utf8').then((t) => JSON.parse(t) as Record<string, unknown>[], () => []));
	// ThemeProvider writes its script at the start of <body>; another site may keep it in <head>.
	const scripts = [...prepared.values()].flatMap((p) => [...p.head.filter((t) => t.tag === 'script').map((t) => t.text ?? ''), ...p.before.flatMap((el) => [...walk(el)].filter((s) => s.tagName === 'script').map((s) => textContent(s)))]);
	const themeScript = scripts.find((text) => nextThemesOptions(text));
	const themeOptions = toggle && themeScript ? nextThemesOptions(themeScript, toggle.disableTransitionOnChange === true) : undefined;
	if (toggle && themeOptions) {
		const { disableTransitionOnChange: _, ...named } = toggle;
		headScripts.push(`earlyThemeScript(${JSON.stringify(themeOptions)}, ${JSON.stringify(named)})`);
		documentParts.push({ part: 'next-themes', import: (dir) => `import { earlyThemeScript } from '${dir}/next-themes.ts';` });
		log(`theme toggle "${toggle.name}" answers from the first paint (next-themes ${themeOptions.attribute}, key ${themeOptions.storageKey})`);
	}
	await writeFile(join(app, 'document.tsui'), appUrlDeclaration(documentModule(bodyParts, (el) => withInPlace(el, bindParts(el, usedPorts)), noteDropped, partsDir('document.tsui'), documentParts, headScripts)));
	await writeFile(join(app, 'head.ts'), HEAD_HELPER);
	await writeParts(app, usedPorts, choices, [...(tables.used ? ['tanstack-table'] : []), ...(dayPickers.chrono ? ['chrono-date'] : []), ...(await siteImportedParts(app))], dayPickers.chrono ? { 'chrono-node': dayPickers.chrono } : {});
	await writeRegistries(app, registrySets.values(), !options.only?.length);
	for (const [file, source] of [...formLibs.files(), ...radixForms.files()]) {
		await mkdir(dirname(join(app, 'lib', 'parts', file)), { recursive: true });
		await writeFile(join(app, 'lib', 'parts', file), source);
	}
	if (formLibs.packages.size) {
		const manifest = JSON.parse(await readFile(join(app, 'package.json'), 'utf8')) as { dependencies?: Record<string, string> };
		const missing = [...formLibs.packages].filter(([name]) => !manifest.dependencies?.[name]);
		if (missing.length) {
			manifest.dependencies = { ...manifest.dependencies, ...Object.fromEntries(missing) };
			await writeFile(join(app, 'package.json'), `${JSON.stringify(manifest, null, '\t')}\n`);
		}
	}
	const tableSpecs = tables.specsModule();
	if (tableSpecs) await writeFile(join(app, 'lib', 'parts', TABLE_SPECS), tableSpecs);
	if (shell) await writeFile(join(app, 'lib', 'parts', 'docsearch-shell.ts'), `// Generated by markless-migrate convert: DocSearch's dialog as the old site first draws it on a press (captured by plan).\nexport default ${JSON.stringify(shell)};\n`);
	if (pickerCount) await writeFile(join(app, 'lib', 'parts', CONFIGS_MODULE), dayPickers.configsModule());
	if (racCalendars.placed) await writeFile(join(app, 'lib', 'parts', RAC_CONFIGS_MODULE), racCalendars.configsModule());
	await mkdir(join(app, 'components', 'converted'), { recursive: true });
	await mkdir(join(app, 'components', 'converted', 'layers'), { recursive: true });
	for (const layer of layers.files) await writeFile(join(app, 'components', 'converted', layer.file), appUrlDeclaration(withPartImports(layer.source, partsDir(join('components', 'converted', layer.file)), shared)));
	// The calendar views date pickers share between their popover and their trigger, at page scope.
	const sharedPickers = dayPickers.sharedModule(`../../lib/parts/${CONFIGS_MODULE}`, '../../lib/parts');
	if (sharedPickers) await writeFile(join(app, 'components', 'converted', 'day-pickers.tsui'), sharedPickers);
	const sharedTables = tables.sharedModule('../../lib/parts');
	if (sharedTables) await writeFile(join(app, 'components', 'converted', TABLES_SHARED), sharedTables);
	await rm(join(app, 'public', '_converted', 'layers'), { recursive: true, force: true });
	for (const layer of layers.served) {
		const file = join(app, 'public', layer.path.endsWith('/') ? `${layer.path}index.html` : layer.path);
		await mkdir(dirname(file), { recursive: true });
		await writeFile(file, layer.html);
	}
	// What a page holds outside its own root (a header that differs per page) is bound as the root is: its library parts
	// recorded and the site's page components in place.
	const extrasBind = (el: Element): Binding | undefined => {
		const standIn = pageComponentOf(el, siteComponents);
		return standIn ? { replace: `<${componentName(standIn)} />` } : withInPlace(el, bindParts(el, usedPorts));
	};
	const extrasFile = join('components', 'converted', 'body-extras.tsui');
	await writeFile(join(app, extrasFile), appUrlDeclaration(withSiteImports(extrasModule(documentExtras(bodyParts, new Set(ownExtras.keys())), noteDropped, layers, extrasBind), siteComponents, appDir(extrasFile))));
	if (bodyAfter) await writeFile(join(app, 'components', 'converted', 'body-after.tsui'), appUrlDeclaration(bodyAfter));
	for (const line of tables.notes.slice(tableNotesPlaced)) log(`  ${line}; it renders as the old page showed it`);
	log(`layers: ${layers.files.length} distinct, each compiled once; ${layers.everywhere.length} on every page; ${layers.served.length} served as files and mounted on use`);
	await mkdir(join(app, 'lib', 'parts'), { recursive: true });
	await rm(join(app, 'lib', 'parts', 'clipboard'), { recursive: true, force: true });
	await rm(join(app, 'lib', 'parts', 'clipboard.ts'), { force: true });
	if (unplaced.length) log(`${unplaced.length} revealed contents not placed (no Markless state drives them yet): ${unplaced.slice(0, 3).join('; ')}`);
	const publicDir = join(app, 'public');
	for (const [path, css] of styles) {
		await mkdir(dirname(join(publicDir, path)), { recursive: true });
		await writeFile(join(publicDir, path), css);
	}
	const kept = options.reuse && (await readdir(publicDir).then((names) => names.length > 0, () => false));
	if (options.source && !kept) await copyStaticDir(join(options.source, 'public'), publicDir);
	const paths = new Set<string>();
	for (const p of prepared.values()) for (const path of p.resources) if (!path.startsWith('/_converted/')) paths.add(path);
	// Resources a query picks are served by the routing middleware from the old build's answers, not as files.
	const queried = [...paths].filter((p) => p.includes('?'));
	const assets = await copyAssets(options.old, [...paths].filter((p) => !p.includes('?')), publicDir, log, options.reuse);
	const widthSides = [...prepared.values()].flatMap((p) => (p.phone && (p.phone.widths.phone.size || p.phone.widths.desktop.size) ? [p.phone.widths] : []));
	if (widthSides.length) {
		const sheets = new Set([...prepared.values()].flatMap((p) => p.head.flatMap((t) => (t.tag === 'link' && t.attrs.href?.startsWith('/') && !t.attrs.href.startsWith('//') && t.attrs.href.endsWith('.css') ? [t.attrs.href] : []))));
		for (const href of sheets) {
			const file = join(publicDir, href);
			const css = await readFile(file, 'utf8').catch(() => undefined);
			if (css !== undefined) await writeFile(file, widthClassCss(css, widthSides));
		}
		for (const p of prepared.values()) p.bodyCss.splice(0, Infinity, ...p.bodyCss.map((c) => widthClassCss(c, widthSides)));
		log(`classes one width alone gives an element both show, written for each width: ${[...new Set(widthSides.flatMap((s) => [...s.phone, ...s.desktop]))].join(', ')}`);
	}
	const pageOf = new Map(out.map((r) => [r.route, r.page]));
	const reachedOf = (route: string): Reached[] => [
		['viewports', viewportWords.get(route) ?? []],
		['uses', reachedTexts({ reveals: revealed.get(route), toggles: toggled.get(route), switches: switched.get(route), reached: reachedWords.get(route) })],
	];
	const used = await usedStylesheets(app, new Map([...prepared].flatMap(([route, p]) => (pageOf.has(route) ? [[route, { page: pageOf.get(route)!, head: p.head, texts: [JSON.stringify(p.htmlAttrs), JSON.stringify(p.bodyAttrs), JSON.stringify(p.head)], reached: reachedOf(route), withheld: p.lateFontPaths }] as const] : []))));
	for (const [route, head] of used.heads) prepared.get(route)!.head.splice(0, Infinity, ...head);
	const bodyCssAppended = new Map<string, { readonly from: string; readonly extra: string }>();
	const folded = await appendBodyCss(publicDir, prepared.values(), bodyCssAppended);
	if (folded) log(`stylesheets: ${folded} pages' own <style> elements appended to their last stylesheet, not fetched apart`);
	if (used.unseen.length) log(`stylesheets: ${used.unseen.length} places build a class with no fixed start, which the cut cannot see (their rules may be cut): ${used.unseen.join(', ')}`);
	const keptFor = { viewports: used.reachedBytes.viewports ?? 0, uses: used.reachedBytes.uses ?? 0 };
	if (used.sheets) log(`stylesheets: each page links only the rules its markup can match or the old page showed at another viewport or after a use, ${used.sheets} cut sheets (${Math.round(used.bytes[1] / 1024)} of ${Math.round(used.bytes[0] / 1024)} kB across the pages: ${Math.round((used.bytes[1] - keptFor.viewports - keptFor.uses) / 1024)} kB its markup and code can match, ${Math.round(keptFor.viewports / 1024)} kB more the old page showed at another viewport, ${Math.round(keptFor.uses / 1024)} kB more only after a use)`);
	const importedUrls: string[] = [];
	// A route's own stylesheets its page module could not import with its other routes': linked first in the body.
	let bodySheets = new Map<string, string[]>();
	const sharedFile = join(state, 'convert', SHARED_CSS);
	if (await wantsStylesheetImports(app)) {
		const pagesOf = new Map<string, string[]>();
		for (const r of out) pagesOf.set(r.page, [...(pagesOf.get(r.page) ?? []), r.route]);
		const heads = new Map([...prepared].map(([route, p]) => [route, p.head]));
		const previous = options.only?.length ? ((await readFile(sharedFile, 'utf8').then(JSON.parse, () => undefined)) as SharedRecord | undefined) : undefined;
		// Which classes one element of a page can carry together: as its markup or its code's elements have them, or any its code names.
		const elementClasses = (p: Prepared) => {
			const markup = [p.root, ...p.before, ...p.after, ...markupOf(p).map((m) => parseFragment(m) as unknown as Element)];
			return [p.htmlAttrs.class, p.bodyAttrs.class, ...markup.flatMap((root) => [...walk(root)].map((el) => attr(el, 'class')))].flatMap((c) => (c ? [c.split(/\s+/).filter(Boolean)] : []));
		};
		// Asked route by route in page order: one page module's facts are held at a time.
		const codeOf = codeClasses(app, used.everywhere);
		const pageOfRoute = new Map([...pagesOf].flatMap(([page, routes]) => routes.map((r) => [r, page] as const)));
		let current: { page: string; oracle: Promise<Together> } | undefined;
		const together = (route: string) => {
			const page = pageOfRoute.get(route)!;
			if (current?.page !== page) {
				const routes = pagesOf.get(page)!;
				// A class the old page showed only after a use may be on any element.
				const reached = classTokens(routes.flatMap((r) => reachedOf(r).flatMap(([, texts]) => texts)));
				current = { page, oracle: codeOf([page, 'document.tsui'], routes.includes(NOT_FOUND) ? undefined : routes).then((code) => togetherIn([...routes.flatMap((r) => (prepared.has(r) ? elementClasses(prepared.get(r)!) : [])), ...code.elements], { has: (t) => code.floating.has(t) || reached.has(t) })) };
			}
			return current.oracle;
		};
		const shared = await shareStylesheets({ publicDir, pages: pagesOf, heads, cuts: used.cuts, appended: bodyCssAppended, together, ...(previous ? { previous } : {}) });
		if ('skipped' in shared) log(`stylesheets: no sheet shared by the document: ${shared.skipped}${previous ? '; the pages this partial convert did not write still expect the earlier shared sheets, so convert every page again' : ''}`);
		else {
			for (const [route, head] of shared.heads) prepared.get(route)!.head.splice(0, Infinity, ...head);
			used.written.push(...shared.written);
			log(`stylesheets: the document imports the rules most pages use (${Math.round(shared.bytes.shared / 1024)} kB), kept across navigations; the pages' own sheets hold ${Math.round(shared.bytes.pages / 1024)} of the ${Math.round(shared.bytes.before / 1024)} kB they linked`);
		}
		const imported = await importStylesheets(app, publicDir, pagesOf, heads, Boolean(options.only?.length));
		importedUrls.push(...imported.urls);
		bodySheets = imported.body;
		if (bodySheets.size) log(`stylesheets: ${bodySheets.size} routes link the sheets their page module's other routes do not have first in the body, after every sheet the head carries`);
		log(`stylesheets: ${imported.moved} of ${pagesOf.size} page modules import their stylesheets, so the build carries them in the HTML`);
		for (const d of imported.dropped) log(`stylesheets: ${d.href} drops ${d.rule} from its copy, as a browser does (${d.reason})`);
		if (!('skipped' in shared)) {
			// The shared sheets come first only if no page still links a sheet of its own.
			const linking = [...pagesOf.values()].flat().find((route) => heads.get(route)?.some((t) => t.tag === 'link' && /\bstylesheet\b/.test(t.attrs.rel ?? '')));
			if (linking) throw new Error(`convert: ${linking} still links a stylesheet after the document took the shared ones, which would follow them`);
			const document = await importIntoDocument(app, publicDir, shared.shared);
			if (!document) throw new Error(`convert: the document cannot import the shared stylesheets ${shared.shared.join(', ')}`);
			importedUrls.push(...document.urls);
			for (const d of document.dropped) log(`stylesheets: ${d.href} drops ${d.rule} from its copy, as a browser does (${d.reason})`);
			if (previous && !shared.reused) log('stylesheets: the shared sheets changed in a partial convert: convert every page again so the others follow them');
			await writeFile(sharedFile, JSON.stringify(shared.record));
		}
	}
	await writeFile(join(app, 'heads.ts'), headModule(prepared, bodySheets));
	// What the old pages loaded and the written app no longer names (the old framework's scripts, a sheet a cut sheet
	// replaced, a font no kept rule draws) is not shipped; the source's own public/ files stay as they are.
	const referenced = await referencedAssets(options.old, publicDir, {
		markup: writtenMarkup(prepared.values()),
		urls: [...[...prepared.values()].flatMap((p) => [...p.head.flatMap((t) => Object.values(t.attrs).flatMap((v) => v.split(',').map((c) => c.trim().split(/\s+/)[0]!))), ...p.late, ...p.lateFontPaths]), ...importedUrls, ...[...bodySheets.values()].flat()],
	});
	// A whole convert also removes what an earlier one copied or cut and this one no longer references; one of some
	// routes (--only) leaves every other page's files alone.
	const whole = !options.only?.length;
	const managedFile = join(state, 'convert', MANAGED_ASSETS);
	const earlier = whole ? (await readManaged(managedFile)).filter((path) => !assets.copied.some((c) => c.path === path)) : [];
	const candidates = [...assets.copied, ...earlier.map((path) => ({ path, bytes: 0 }))];
	const sourcePublic = options.source ? join(options.source, 'public') : undefined;
	const ownFiles = await Promise.all(candidates.map((c) => (sourcePublic ? stat(join(sourcePublic, decodeURIComponent(c.path))).then(() => true, () => false) : false)));
	const unshipped = await pruneUnreferenced(publicDir, candidates, new Set([...referenced, ...candidates.filter((_, i) => ownFiles[i]).map((c) => c.path)]));
	if (whole) await writeManaged(managedFile, [...assets.copied.map((c) => c.path), ...used.written].filter((path) => referenced.has(path)));
	if (unshipped.length) log(`assets: ${unshipped.length} the old pages loaded and the written app does not name left out (${Math.round(unshipped.reduce((n, c) => n + c.bytes, 0) / 1024)} kB)`);
	const endpoints: EndpointPort[] = [];
	let prefetchWritten = false;
	let prefetchReport: ConvertReport['prefetch'];
	const serverKept = options.reuse && (await keepRouting(app, [...new Set(out.map((r) => new URL(r.route, options.old).pathname))]));
	if (serverKept) log('server: kept as written before, with these pages');
	if (options.source && !serverKept) {
		const scanned = await readSource(options.source);
		const handlerRoutes = scanned.routes.filter((r) => r.kind === 'endpoint' && r.file).map((r) => ({ route: r.path, file: r.file! }));
		const rewrites = (scanned.redirects ?? []).filter((r) => r.kind === 'rewrite' && r.to.startsWith('/'));
		const builtPaths = new Set<string>(queried);
		for (const e of handlerRoutes) {
			const pattern = nextPattern(e.file);
			if (!pattern.includes(':')) builtPaths.add(pattern);
			// An optional catch-all answers its bare path too (`/llm` for `/llm/:slug*`).
			const bare = pattern.replace(/\/:\w+\*$/, '') || '/';
			if (bare !== pattern && !bare.includes(':')) builtPaths.add(bare);
			for (const r of rewrites) {
				if (!match(pattern)(r.to.replace(/:\w+\*/g, 'a/b'))) continue;
				// Every page under the rewrite's source pattern: /docs/:path*.md takes each docs page.
				const prefix = r.from.split('/:')[0]!;
				for (const route of inventory.routes) {
					if (route.status !== 200 || !route.route.startsWith(`${prefix}/`) || route.route.includes('?')) continue;
					const rest = route.route.slice(prefix.length + 1);
					builtPaths.add(r.to.replace(/:\w+\*/, rest));
				}
			}
		}
		for (const route of inventory.routes) {
			if (route.status !== 200 || route.route.includes('?') || (route.contentType ?? 'text/html').includes('html')) continue;
			if (!(await stat(join(publicDir, route.route)).then((x) => x.isFile(), () => false))) builtPaths.add(route.route);
		}
		const routing = await writeRouting({ app, source: options.source, old: options.old, ...(options.fallthrough ? { fallthrough: options.fallthrough } : {}), ...(options.pageOrderFrom ? { pageOrderFrom: options.pageOrderFrom } : {}), pages: [...new Set(out.map((r) => new URL(r.route, options.old).pathname))], endpoints: handlerRoutes, redirects: scanned.redirects ?? [], builtPaths: [...builtPaths], observed: planned.allRoutes ?? [], log });
		endpoints.push(...routing.ports);
		const manifestPath = join(app, 'package.json');
		const manifest = JSON.parse(await readFile(manifestPath, 'utf8')) as { dependencies?: Record<string, string>; overrides?: Record<string, unknown> };
		manifest.dependencies = { ...manifest.dependencies, ...routing.packages };
		if (Object.keys(routing.overrides).length) manifest.overrides = { ...manifest.overrides, ...routing.overrides };
		await writeFile(manifestPath, `${JSON.stringify(manifest, null, '\t')}\n`);
		// Written from the decision alone: the app's router reads it when vite.config.ts loads, after the install (prefetch-options.ts).
		await writePrefetchModule(app, prefetchDecision?.setting);
		await writeFile(join(app, 'vite.config.ts'), viteConfig(Object.keys(routing.packages).filter((p) => p !== 'path-to-regexp').sort(), routing.trailing, prefetchDecision?.setting));
		prefetchWritten = true;
	}
	if (prefetchDecision) {
		const notApplied = prefetchWritten
			? undefined
			: serverKept
				? 'vite.config.ts was kept as written before with these pages (a partial convert), so it holds whatever prefetch setting the last full convert wrote, which may be older than this decision'
				: 'convert writes vite.config.ts only with --source, so this app keeps the prefetch setting its own vite.config.ts has';
		prefetchReport = { ...prefetchDecision, applied: notApplied === undefined, ...(notApplied ? { notApplied } : {}) };
		log(`prefetch: ${notApplied ? 'decided, NOT applied:' : 'router set to'} ${JSON.stringify(prefetchDecision.setting)}${notApplied ? `\n  not applied because ${notApplied}` : ' (as far as the installed router takes it, read when vite.config.ts loads; what it does not take is said then)'}`);
		for (const r of prefetchDecision.reasons) log(`  ${r.says}`);
	}
	const readme = await writeMigratedReadme({ app, ...(options.source ? { source: options.source } : {}), state });
	if (readme !== 'unchanged') log(readme === 'written' ? 'README: the old README, with the stack, commands and editor setup changed for Markless' : 'README: kept, edited since convert last wrote it');
	const report: ConvertReport = {
		routes: out.map((r) => ({ ...r, ports: [...usedPorts.of([r.route])].sort() })),
		dropped: Object.fromEntries(dropped),
		shared: factored.components.map((c) => ({ component: c.file, pages: c.pages, bytes: c.source.length })),
		assets: { copied: assets.copied.length, missing: assets.missing },
		styles: styles.size,
		unconverted,
		failedCaptures: failedCaptures.length,
		endpoints,
		unported: [...UNPORTED].map(([part, routes]) => ({ part, routes: routes.size })).sort((a, b) => b.routes - a.routes),
		...(used.unseen.length ? { unseenClassBuilders: used.unseen } : {}),
		...(used.sheets ? { stylesheetBytes: { before: used.bytes[0], kept: used.bytes[1], markup: used.bytes[1] - keptFor.viewports - keptFor.uses, ...keptFor } } : {}),
		unplacedCharts,
		stillCapped,
		...(prefetchReport ? { prefetch: prefetchReport } : {}),
	};
	await writeFile(join(state, 'convert', 'report.json'), JSON.stringify(report, null, '\t'));
	if (!options.only?.length) await writeFile(join(state, 'convert', CONVERT_INPUTS), JSON.stringify({ pageOrderFrom: options.pageOrderFrom ?? null } satisfies ConvertInputs));
	return report;
}

/** The report's few lines a person reads: pages written, what was left out, endpoints, and the parts still to port. */
export function summarizeConvert(report: ConvertReport): string {
	const lines = [`Converted ${report.routes.length} routes into ${new Set(report.routes.map((r) => r.page)).size} pages, ${report.shared.length} shared components; ${report.assets.copied} assets copied byte for byte${report.assets.missing.length ? ` (${report.assets.missing.length} not answered by the old site)` : ''}.`];
	const dropped = Object.entries(report.dropped).sort((a, b) => b[1] - a[1]);
	if (dropped.length) lines.push('Left out of the pages (the old framework\'s own):', ...dropped.slice(0, 8).map(([what, n]) => `  ${n} x ${what}`));
	for (const e of report.endpoints) lines.push(`  endpoint ${e.route}: ${e.how === 'handler' ? 'ported' : e.how === 'prerendered' ? 'ported, run at convert time' : e.how === 'build' ? 'NOT PORTED, served from the old build' : 'missing'} (${e.reason})`);
	if (report.unported.length) lines.push(`Library parts no port implements yet (${report.unported.length}):`, ...report.unported.slice(0, 12).map((u) => `  ${u.part}: ${u.routes} routes`));
	for (const u of report.unconverted) lines.push(`  not converted ${u.route}: ${u.reason}`);
	if (report.unseenClassBuilders?.length) lines.push(`Classes built with no fixed start, which the stylesheet cut cannot see (${report.unseenClassBuilders.length}): ${report.unseenClassBuilders.slice(0, 12).join(', ')}`);
	for (const c of report.unplacedCharts) lines.push(`  chart not placed ${c.route}: ${c.chart} (ships without its tooltip)`);
	if (report.stillCapped.length) lines.push(`Pages still drawing at the ${SCRIPTS_STILL_CAP_MS / 1000} s wait, read mid-frame: ${report.stillCapped.map((c) => `${c.route} (${c.viewports.join(', ')})`).join('; ')}`);
	return `${lines.join('\n')}\n`;
}
