#!/usr/bin/env node
import { randomUUID } from 'node:crypto';
import { convert, convertFailed, summarizeConvert } from './convert/index.ts';
import { readOverrides, rulesOff } from './overrides.ts';
import { EMBEDS_DIR, EMBEDS_FILE, readEmbeds } from './embed/file.ts';
import { ADAPTERS, installAdapter, staleAdapter } from './embed/adapters/index.ts';
import { describeActivation } from './embed/check.ts';
import { embedBrief, embedsByRoute } from './embed/detect.ts';
import { studyEmbed } from './embed/study.ts';
import { existsSync } from 'node:fs';
import { readFile, rm, writeFile } from 'node:fs/promises';
import { createInterface } from 'node:readline/promises';
import { dirname, join, resolve } from 'node:path';
import { homedir } from 'node:os';
import { PSI_KEY_ENV, userEnvFile } from './check/psi.ts';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { TOUCH_PROFILES, type TouchOptions, type TouchProfileName } from './check/touch-compare.ts';
import { wantedEngines, type Engine } from './check/engines.ts';
import { measureSlowNetwork, missingBrowsersError, NETWORK_BROWSERS, networkTables, shortNames, slowNetworkFlags, type NetworkBrowser, type SlowNetworkFlags, type SlowNetworkOptions } from './check/slow-network.ts';
import { NETWORK_PROFILES } from './check/throttle.ts';
import { networkHtml } from './check/slow-network-html.ts';
import { DEFAULT_NAV_RUNS, MAX_NAV_RUNS, parseNavCell, type NavCellSpec, type NavTimingOptions } from './check/nav-timing.ts';
import { DEFAULT_JS_BUDGET, measureWaste, wasteFlags, wasteHtml, wasteLines, type WasteFlags, type WasteReport } from './check/waste.ts';
import { AGENTS, detectAgents, findBinary, type HostEnv, type ServerCommand } from './agents/registry.ts';
import { applySetup, describeChanges, planSetup, undoSetup, writeUndo } from './agents/setup.ts';
import { renderStatusPage } from './check/html.ts';
import { openFile } from './check/open.ts';
import { readAuthFile, signIn } from './check/auth.ts';
import type { Visitor } from './convert/capture-env.ts';
import { bypassOptions } from './check/blocked.ts';
import { DATA_DIR } from './check/data.ts';
import { RECORDER, recorderEnv } from './check/recorder.ts';
import { jsonReportParts, originalConditions, runCheck, writePieces, writeReport, type CheckOptions } from './check/run.ts';
import { judgeObserved, reportDifferences } from './check/judge.ts';
import { buildFacts } from './data/original/answers.ts';
import { lockForReading } from './data/original/lock.ts';
import { CHECK_READS_ANY, openOriginal } from './data/original/read.ts';
import { produceOriginal } from './data/original/run-produce.ts';
import { commitDataset, mergeParts } from './data/original/store.ts';
import { parseLayoutSurvey, surveyRows, type LayoutSurvey } from './check/layout-survey.ts';
import { DirObservations, readObservations } from './data/store.ts';
import { loadSourceFacts } from './check/source-facts.ts';
import { partialLine, summarize } from './check/summary.ts';
import { TEMPLATE_THRESHOLD } from './check/templates.ts';
import { chromium } from 'playwright';
import { replayJourneys } from './check/replay-journeys.ts';
import { defaultEnv } from './check/browser.ts';
import { blocker } from './check/trackers.ts';
import { DEFAULT_FREEZE } from './check/freeze.ts';
import { VIEWPORTS, type RouteResult } from './check/types.ts';
import { discoverEndpoints, redirectTargets, UNKNOWN_PATH } from './check/endpoints.ts';
import { endWith } from './check/end.ts';
import { readSamples, routeTargets } from './plan/routes.ts';
import { plannedRoutes } from './plan/inventory.ts';
import { inventoryRoutes } from './check/unlisted.ts';
import { planCommand } from './plan/command.ts';
import { copiedLogin, DRIVERS, driver } from './run/drivers.ts';
import { startAppServer } from './run/server.ts';
import { applyIfPlanned, CACHE_USAGE, cacheCommand } from './cache/cli.ts';
import { readCachingPlan } from './cache/plan.ts';
import { cachingRegressions, formatRegression } from './cache/regressions.ts';
import { runRoutes, summarizeRun } from './run/loop.ts';
import { acceptedLabel } from './check/automatic.ts';
import { readCoverage, readInventory, readResults, recordResults, STATE_DIR, status, summarizeStatus } from './status.ts';
import { changedSince, git, gitHead, selectChanged } from './check/changed.ts';
import { CHECK_OPTIONS, optionsKey, TIMING_FLAGS } from './check/check-args.ts';
import { runStageCode, stageCode } from './check/stage-code.ts';
import { AUDIT_SHARE, auditLines, auditPick, type AuditDifference, type AuditReport } from './check/reuse-audit.ts';
import { keepChecked, keepFinishedRoute, readClosures, type Closures, selectReusable, shipVersions, type ReuseSelection } from './check/ship-key.ts';
import { VERSION } from './version.ts';
import { buildAssets, nitroSnippet, notServedBy, pageAssets, vercelConfig } from './switch/deploy.ts';
import { startProxy } from './switch/proxy.ts';
import { AGENT_ENV, missingUnder, readSwitched, switchRoute, unswitchRoute } from './switch/state.ts';
import { ACCEPTED_FILE, acceptFailure, readAccepted, writeAccepted } from './check/accepted.ts';
import { decisionLine, LIBRARIES_FILE, readLibraries, summarizeParity, writeParity } from './library/index.ts';
import type { RouteState } from './status.ts';
import { CLI_CONFIG, CLI_REPORT, readCliConfig, runCliCheck, summarizeCli } from './check/cli/conform.ts';
import { implementations, readUsage, readUsageMap, routeBrief, scanUsage, summarizeUsage, usagePages, writeUsage } from './usage/index.ts';
import { guardPages, readAllowances, scanBuild, summarizeBuild } from './client/index.ts';
import { acceptUpgrade, findUi, summarizeUpgrade, upgrade, writeUpgrade } from './upgrade/index.ts';
import { profileLine, record, RECORD_DIR } from './upgrade/record.ts';
import { scanLibraries } from './library/index.ts';
import { buildLedger, summarizeLedger, writeLedger } from './ledger/index.ts';

/** The routes a check with --original found missing from the dataset and observed live: the ones a later production records. */
const DATASET_MISSED = 'dataset-missed.json';

const USAGE = `markless-migrate ${VERSION}

  plan    --old <origin> [--source <path>] [--auth <file>] [--limit <n>] [--crawl-limit <n>] [--header <name:value>]... [--cookie <name=value>]... [--user-agent <ua>] [--no-caching] [--concurrency <n>]
          Inventory the old app's routes, SEO, assets and locales into .migrate/inventory.json,
          then each route's caching into .migrate/caching.json (see cache plan; --no-caching skips it).
          Every route of the old site is listed with where it was found: the sitemaps (indexes
          followed), robots.txt, feeds, a same-origin link crawl of every page (pagination and
          redirects followed, at most --crawl-limit pages, default 10000), the source's routes with
          --source, and the non-page endpoints. --limit caps only the pages loaded in the browser for
          their SEO tags and assets (default 100); --concurrency loads that many at once (default 1),
          each route's findings taken in the order one page would take them. --auth (as for check) crawls again as each role,
          in the browser and by links, so routes only a signed-in visitor reaches are listed too, with
          the roles that reach them. Source routes with dynamic segments take their values from the
          crawl or .migrate/samples.json.
          With --source, auth guards propose roles and the login route in a starter .migrate/auth.json,
          and every library the old app imports goes in .migrate/libraries.json: the exact surface used,
          each usage site, and whether it maps to @markless/ui, stays as-is, needs a port, or draws
          its own UI (a grid, chart or editor). For those, plan decides by measured rules whether to port
          the parts the app uses or to use the library directly, loaded when needed, and says why; a
          framework wrapper (ag-grid-react) is always ported. .migrate/overrides.json may change it.
          A webpack app's pages are what HtmlWebpackPlugin and CopyPlugin emit, linked to their entries.
          Usage: every page's markup (served, or --built <dir> for the old build output), the syntax
          tree of every script it runs, the theme config and the library scan are read into
          .migrate/usage.json: each behaviour the old site uses (an htmx attribute and its trigger,
          swap and target; an Alpine directive; a _hyperscript feature; a theme feature such as the
          colour-mode toggle; a library component and its props; what each plain script listens for,
          stores, fetches and writes), with where it lives and the routes that use it, plus the
          checks each must pass in .migrate/obligations.json. Another framework's runtime is never
          kept: what the pages use of it is implemented in Markless. Only static assets (CSS, fonts,
          images, SVG, media) are copied byte for byte.
  convert --old <origin> [--block <host>]... [--source <path>] [--only <file of routes>] [--fallthrough <old deployment>] [--page-order-from <deployment>] [--no-reveal] [--concurrency <n>] [--capture-only] [--reuse] [--ledger fail|report|off] [--record-keys <file>]
          [--auth <file> [--role <name>]] [--header <name:value>]... [--cookie <name=value>]... [--user-agent <ua>]
          Turn every planned HTML route into a Markless page in the current app: each page as a visitor's
          browser holds it once settled (loaded as check loads it), without the old framework's runtime;
          shared regions (header, sidebar, footer) as components; what controls reveal (menus, dialogs,
          tab panels) captured from the old page as inert templates; the library parts the old source
          renders (from .migrate/usage.json) bound to Markless ports of those libraries, delegated from
          each page's root; static assets copied byte for byte. With --source, the old config's
          redirects and rewrites and its route handlers answer through a generated Nitro middleware.
          Writes .migrate/convert/report.json: what was left out and why, the shared components, the
          endpoints and how each is answered, and the library parts no port implements yet.
          --capture-only takes every capture of the old pages into .migrate/convert and writes no page:
          shards of routes captured apart (with --only) are put together and converted in one run.
          A fumadocs content collection's pages are ordered by path; --page-order-from orders them as that
          deployment's sitemap lists them (when the old app's sitemap lists its source's pages), so tied
          search results come in that deployment's order.
          --reuse (what dev passes) keeps what the app already holds: assets on disk are not fetched, the old
          app's public/ is not copied again, and the server is kept, with only its list of pages written again.
          --record-keys takes each route's recording key from a JSON file of route to key (the pipeline's
          prepare made them) instead of requesting the old page again, so every job of one run keys a route alike.
          --auth (the file plan and check read) signs in once as --role (or the file's only role) and captures every
          page as that visitor, with each page plan reached as that role converted too; --header, --cookie and
          --user-agent go with every capture and the sign-in, as for plan and check. Recordings are kept per role.
          With --source, the handler ledger runs after the pages are written (see ledger); --ledger report
          writes it without failing convert, --ledger off skips it.
  ledger --source <path> [--json]
          Map every element the old source wires to a handler (onClick, onValueChange, a library Close...) to
          what answers it in the converted app: a Markless handler, one of the site's parts, a recorded choice,
          the library's port (for the library's own behaviour), or a proven no-op. Each page is read from its
          .tsrx and the app's own parts are run on it outside a browser. Writes .migrate/ledger.json; exits 1
          when a handler has no answer, naming its source file and line and the port element.
${CACHE_USAGE}  dev     (--route <path>... | --routes <glob> | --part <module>) [--app <dir>] [--old <origin>] [--source <path>]
          [--fallthrough <old deployment>] [--control <regex>] [--widths <px,...>] [--full] [--watch] [--build] [--check]
          [--concurrency <n>] [--port <n>] [--probe <file>] [--no-probes]
          The fast loop for fixing a port: converts only these routes (from the cached captures, taking only what a
          capture lacks) into an app of their own beside the app (.migrate/dev/app, its pages, parts and server apart;
          the app's full convert is left as it was), serves them with Markless's dev server (--build: a production build
          of just them), and runs the dead-controls probe on each against the original (--old, default the plan's
          origin; a local build or the reference URL): what each control does on both sides, its box, hit points, pop-up
          anchor, motion, keyboard and input, printed as the differences found, with frame strips for motion. Run it
          under ~/.claude/bin/heavy where the machine is shared. --control keeps the uses whose id matches (combobox);
          --widths sets the widths compared (default 1280), --full runs the probe's whole sweep. --watch keeps it
          running: a saved part (parts/) is copied into the dev app and the routes loading it are probed again; a
          saved converter file (src/convert/) converts again first; each run prints what got fixed and what is new.
          --routes takes a glob (* within a path segment, ** across), --part every route whose page loads that port
          (base-ui/combobox, or a module it needs), from the full convert's report; --concurrency probes that many
          routes at once (each probe holds one browser context). --check also runs check --only probes on them.
  fix     (--route <path>... | --routes <glob> | --part <module>) [dev's options] [--site-targets <file>]
          dev --verdict: the fixer's loop, and the answer the full check would give for these routes. It converts them,
          builds them for production, runs check as each CI shard does (every dimension, the three engines, template
          groups over --site-targets, default deploy/<site>/check-targets.json) and the dead-controls probe in Chromium
          and WebKit with CI's budgets, then prints PASS or FAIL per route and one verdict line (exit 0 or 1). A route
          not checked for an infrastructure failure, or a probe that stopped, is taken once more and is a FAIL if it
          still is: there is no third outcome. With --watch it answers again on every save.
  check   --old <origin> --new <origin> [--route <path>]... [--json] [--open]
          [--source <path>] [--old-hash-routes] [--data record|replay] [--live-window <seconds>] [--staging] [--block <host>]... [--allow <host>]...
          [--no-freeze] [--time <iso>] [--server-clock] [--seed <n>] [--timezone <tz>] [--locale <tag>]
          [--auth <file>] [--header <name:value>]... [--cookie <name=value>]... [--user-agent <ua>]
          [--all] [--allow-unchecked] [--new-source <path>] [--concurrency <n>] [--changed] [--reuse <dir> [--closures <file>]]
          [--journey-budget <seconds>] [--max-journeys <n>] [--journey-depth <steps>] [--timeout <seconds>]
          [--no-responsiveness] [--interaction-budget <ms>] [--cpu-throttle <rate>] [--network-latency <ms>] [--interaction-controls <n>] [--no-motion] [--no-embeds] [--no-probes] [--no-control-parity] [--control-webkit] [--behaviour-engine firefox|webkit] [--no-behaviour-engines] [--busy-cpu] [--no-behaviours] [--no-media] [--no-shortcuts] [--no-long-press] [--no-feel] [--feel-quick] [--feel-controls <n>] [--no-reentry] [--no-layer-drag] [--no-touch] [--touch iphone,android] [--no-cache] [--resume]
          [--no-navigation] [--nav-entries <n>] [--nav-destinations <n>] [--no-load] [--load-runs <n>] [--load-cpu calibrated|<n>]
          [--psi-key <key>] [--psi-runs <n>] [--no-psi] [--no-waste] [--waste-profile <name>] [--js-budget <kB>] [--waste-maps <dir>] [--reference <url>]...
          [--observations <dir>] [--original <dir> [--original-build <file>]]
          Compare routes old vs new (default: every route of the old site plan listed). Exits 1 when any is red.
          Coverage: every route of the old site must exist on the new app, with the same status class
          and the same redirect target, or carry an accepted difference (accept <id>); each missing
          route is red and listed. An HTML page counts only when the new app's Markless code renders it
          (Markless's route marker names its page file); one without it is "served by the old app",
          listed apart, and, like a missing route, not ported: status is not done and switch refuses it.
          --only coverage measures just that, for every route.
          A hash-routed old app (its router keeps the route after #, as React Router's hashHistory) is
          loaded at /#<route> and compared with the new app at <route>; plan --source records it, and
          --old-hash-routes says so without a plan. Each such route is also opened on the new app by its
          old address /#<route>, which must land on <route>, so links saved from the old app keep working.
          The old side's loads and journeys are reused from .migrate/cache while every response the old
          page loaded is unchanged (ETag, Last-Modified or content hash); --no-cache loads them again.
          Each route's result is written to .migrate/check-progress as it finishes; --resume takes the
          results an earlier run of the same check (same origins, routes and options) wrote, so a run that
          stopped carries on where it was.
          --route checks only the routes named, for iterating: such a run (and --changed) is a partial
          run, "partial run: N of M routes", never overall green; it exits 4 when what it checked is green.
          Above ${TEMPLATE_THRESHOLD} pages, every page gets every check except visual, responsiveness
          and motion, which run on one representative per template group (grouped by URL pattern,
          page layout and the kinds of control each page renders); the report lists the groups. --every-dimension runs them on every page.
          --site-targets <targets.json> names every page of the site when this run checks a shard of it: groups,
          and page load, which runs on representatives too, are then made over the whole site, not the shard.
          Each shared header, nav or sidebar control is exercised by one route: the first page of the run that
          shows it and has room. --write-layout-survey <file> surveys every page of --targets for those controls
          and checks nothing; --layout-survey <file> makes a shard of a site's run read that survey, so owners are
          the site's whichever shard a route lands in, and leaves the owners' verdicts to check-shards.ts merge.
          A route too long for one job is checked in parts that share --slice-dir <dir>: --slices explore
          explores it, --slices replay --slice <i>/<n> replays every n-th of its journeys, and --slices finish
          joins the replays by journey index and checks the rest, the report and observations an unsliced check makes.
          --continue-dir <dir> keeps each route's finished work as it finishes (its stage rows, and inside the
          journeys stage each explored journey and each batch of replays); a route stopped at --timeout is then
          reported as continuing ("check continues", never passed), and the next check given the same dir takes its
          work back and does only what is left, under the same limit, until the route has a full verdict.
          Every interactive element of the old page (including those a click reveals, such as a
          dialog's controls) must be used by a journey, or the route stays red, on every page whatever its template:
          journeys are explored main content first (tables, forms), until each element is used or
          --max-journeys are run (default 1.5 per control the page shows, counting those its steps reveal, at least 60, at most 450, plus two per
          keyboard pattern, and one per keyboard path the controls have: alike controls' paths run as one journey
          each key), so one build gets the same journeys on every run. --journey-budget (default
          8 s per journey) only stops a run far slower than that: the route is then not checked
          (incomplete), never compared on fewer journeys. --journey-depth (default 4, and up to 6 along a path that keeps revealing controls) is how many steps deep a journey goes (nested menus, sidebars). A
          control in a shared header, nav, sidebar or footer is exercised by the first route of the
          run that has it, and the others carry its result. Each step is compared by what the page
          shows and keeps after it, and by how it answered: the viewport's pixels before and after it
          (outside the used control's own box) and its widgets' state (values, selections, what opened,
          a track that moved or scrolled). A step the old page answers and the new page does not is red,
          and so is one where the new page shifts its layout more (the layout shift score as CLS counts it,
          without shifts within 500 ms of an input, or a large part of the page jumping further, with
          scrollbars shown) or first changes more than 100 ms and 1.5x later after the input. Pages with a contents
          list are scrolled to each section; surfaces that answer the pointer (charts) are pointed at
          across their width; and up to 30 journeys run again after arriving in place from another page.
          --all adds every route the source scan knows (dynamic segments filled from crawled paths or
          .migrate/samples.json; check exits 1 while any is left unchecked, unless --allow-unchecked),
          a path no app has (the not-found page), redirects (the config's own and the other
          trailing-slash form of every page, compared by status and redirect chain) and the non-page endpoints: robots.txt, sitemaps, feeds, the manifest,
          /.well-known files and JSON route handlers, compared as data.
          Responsiveness: each control the journeys used and each internal link they followed is used
          once on a fresh page load, old then new, at desktop speed and on a phone-sized page with the
          CPU slowed (--cpu-throttle, default 4x). A first interaction must stay within max(16 ms, 10%)
          of the old app at both speeds, answer within --interaction-budget (default 200 ms) at the
          slow speed and fetch no code; a link must show the next page within max(16 ms, 10%) of the
          old app at the slow speed. --interaction-controls caps the controls timed per route (16).
          The network is the same on both sides while timing: each response is fetched from the app
          once, and every timed page gets it --network-latency (default 40 ms) after asking, so the
          times compare the apps, not the hosts; each page's server time is reported apart.
          --no-responsiveness leaves it out.
          Motion: the last step of every journey that stays on the page, and each later use of its control
          that stays there too (the second click that closes what the first opened), is replayed old then new with
          motion allowed, recording each transition and animation it starts (element, properties,
          duration, delay, easing, iterations) and frames at fixed offsets across the longest one; an
          animation missing on new (it jumps), timed differently (beyond max(20 ms, 10%)) or only on new
          is red. The same runs again with prefers-reduced-motion: reduce, where both must agree, and
          hovering and focusing each control is compared the same way. --no-motion leaves it out.
          Widget probes: one control of each kind is driven through its class's sequence on both apps at
          once, read after every step (focus and its ring, state attributes, what is open, toasts, tab
          stops, scroll lock): a click then Escape and Tab, Tab then the pointer moving; what it opens
          pointed along, closed by a click outside, Escape and its close button, reopened, chosen from and
          typed into; the pointer resting on it; sliders, handles and carousels dragged; a button that shows
          a toast used three times; a composite tabbed into and arrowed through; a right-click menu opened,
          closed and reopened; a checkbox, switch or toggle button pressed with Enter and Space. The route
          is loaded again with the clock moved 40 days into Pacific/Auckland: text the old page changes with
          the clock must change on new.
          --no-probes leaves them out; --only probes runs them alone.
          A page whose first screen is mostly a canvas is dragged across with the tool its own controls
          choose, the same drag on both sides, and the canvas pixels compared after it (a behaviour row
          with both canvases). --only drawing runs that journey alone, in seconds.
          Control parity, with the probes: each width's controls (1280, 1440, 390) are listed on both apps
          and a control the original shows at a width the port lacks is red; each control's box and its
          parent's and example frame's boxes must agree within 2 px; what a click reaches at five points
          over each control and over a grid and every control of each landmark in view must match; each
          pop-up's side, offset and width against its trigger must agree within 4 px at 1280 and 1440,
          in Chromium, and in WebKit too with --control-webkit; on routes that carry motion the
          first pop-up of each kind is filmed opening and closing (Escape), and one side moving while the
          other jumps, or another duration or cadence, is red; a standard key set (arrows, Enter, Space,
          Escape, Tab, Home, End, short sequences) from each kind of control must leave focus, regions,
          address and pop-ups as the original does; realistic values (dates in several formats, numbers,
          text, invalid input) typed into each field then Enter and a blur must leave the same value,
          aria-invalid, regions, address and the pop-up it drives; an error thrown only by the port after
          any of these is red. A difference stands only when a second run of each side repeats it.
          --no-control-parity leaves it out. --behaviour-engine firefox|webkit (repeatable) runs the
          behaviour stages again in that engine: the journeys (with their keys, storage and in-between
          views), the drawing gesture, the menus and the shortcuts, each engine's port against the
          same engine's original, every row naming its engine; a stage the engine's automation cannot
          run (Firefox emulates no phone) is listed as not run there, with why. --no-behaviour-engines
          runs them in Chromium alone, whatever --behaviour-engine names. --engine-pass firefox|webkit
          makes the run that engine's own pass instead: for each route, the page loaded as the full
          check loads it, then only the behaviour stages that check would run, in that engine, each
          route within its own --timeout; nothing of Chromium's and nothing run-level. check.yml runs
          each engine's passes as jobs of their own and its merge folds their rows into each route (a
          row Chromium reports word for word is reported once). --busy-cpu adds the busy-CPU lane on one page per template
          group: a few of its controls and keys used while every CPU of the machine is kept busy, in
          Chromium, Firefox and WebKit; a control the port answers on an idle machine but not on a busy
          one, where the original still does, is red.
          Behaviour inventory: each handler the journeys found, and each element the page animates,
          scroll listener and IntersectionObserver, :hover and :focus rule and picture, video or audio
          two old loads show, must be on the new page; with --source, each one the old app's source
          holds must show live on a checked page where the port has it too (full runs only). Anything
          else is red until accepted. --no-behaviours leaves it out.
          Touch: every control a desktop journey clicked is tapped with a finger on a freshly loaded
          page, on an iPhone in WebKit and an Android phone in Chromium (touch input, phone width), old
          and new; a tap the original answers that the port answers with nothing, or with other content
          or another page, is red. --touch iphone|android keeps one phone; --no-touch leaves it out.
          Shortcuts the original declares in its page (aria-keyshortcuts, kbd text) are pressed on both
          apps; one the original answers that the port does not is red. --no-shortcuts leaves them out.
          Each element the original opens a menu or popover on with a right click (at most 4) is held with
          a finger for 800 ms on a phone in Chromium, old and new; one the original opens something on
          when held that the port does not open is red. --no-long-press leaves it out.
          Feel: each control is used on both apps at once with 0, 100 and 300 ms added to every request,
          and read once a frame. A press answered over 50 ms later than the original's, one that waits for
          the network where the original does not, a missing or cut fade, and a picture or text that
          flashes, jumps or is built again are red. --no-feel leaves it out; --only feel runs it alone;
          --feel-quick runs it on the first page alone, in about a minute.
          Tab re-entry: each roving-tabindex widget the original renders (up to 4 a route) gets its arrow,
          then PageUp or End, then Shift+Tab and Tab, on fresh pages of both apps; focus landing after
          Shift+Tab or Tab elsewhere than on the original is red. --no-reentry leaves it out.
          Each dialog, drawer or sheet the original opens is dragged with a finger at a phone width on
          both apps; one the original's follows or closes and the port's does not is red. --no-layer-drag
          leaves it out.
          Navigation: one page per page shape (layout and scripts, at most --nav-destinations, 40) is
          reached by clicking a real link on --nav-entries (2) other pages, other layouts first, and once
          more after the entry page's control that keeps its state in the browser (a theme switch); then
          its own controls are used (that switch twice, then one in the content), then back and forward.
          Each moment is compared with a fresh load of the same URL and kept state: <html>, <body> and
          head, stylesheets, DOM, key computed styles, a screenshot, the script files that ran, globals
          and console errors. A link that loads a new document is a fresh load already; a difference the
          old app shows too, reached the same way, is its own; <html> class and data-* attributes are
          compared with the old app's too. --no-navigation leaves it out.
          Page load: after every other check, each page (one per template group) is measured as PageSpeed
          Insights measures it, on the deployed URLs, and in a calibrated lab:
          - PageSpeed Insights (mobile and desktop, --psi-runs a side, default 5, old and new in turn),
            with the key in PSI_API_KEY or --psi-key; with a key its verdicts gate the route and real
            users' field data (Chrome UX Report) is shown. Without a key it runs on the shared keyless
            quota, best effort, and says "PSI unavailable (quota), using PageSpeed-equivalent (lab)"
            when Google refuses. A free key takes a minute: https://developers.google.com/speed/docs/insights/v5/get-started#APIKey
            (markless-migrate setup --psi-key <key> stores it). --no-psi leaves it out.
          - PageSpeed-equivalent (lab): Lighthouse mobile here with PageSpeed's settings, slow 4G and 4x CPU
            applied for real rather than simulated (--load-cpu calibrated simulates instead, at the slowdown this
            machine's benchmarkIndex calls for),
            --load-runs a side (default 5; as many again when a metric is worse but within noise). It gates
            the route when PageSpeed Insights cannot, and can differ from it by 10 points or more.
          FCP, LCP, Speed Index, TBT, CLS and the score are compared by their medians: a metric is red when
          the new median is worse by more than its allowance (FCP and Speed Index: the old page's own noise or
          a frame; LCP max(100 ms, 5%), TBT 50 ms, CLS 0.02, 3 score points) and the runs differ beyond noise
          (one-sided Mann-Whitney, Holm across the route's metrics, family-wise p < 0.05). A paint time whose
          runs fall in clusters is red as inconclusive. The failure names the LCP element, its
          breakdown and the requests that began before it, old and new.
          - Slow network, on by default: each page loaded cold through a throttling proxy that every
            byte crosses (the bandwidth shared, the round-trip time paid on every packet), in Chromium,
            Firefox and WebKit, at Regular 3G and Regular 2G (Firefox's presets) and slow 4G (Lighthouse's
            numbers with real round trips), old and new in turn, --slow-network-runs a side (default 5,
            at least 4). A control is clicked every 250 ms from when it shows until it answers
            (--slow-network-control <selector>, default the first unselected tab or closed disclosure; a
            page with none is timed to its first painted frame and largest paint only). Shown: first
            painted frame (from screenshots, the same in every browser), LCP, first click answered,
            painted to answered, bytes and JavaScript downloaded before the answer, JavaScript executed
            (Chromium). A route is red when the new page's first painted frame, LCP or answer is later in
            any browser and network by more than the old page's own runs differ from each other (the
            90th percentile gap between the medians of two halves of them) and the runs differ
            (one-sided Mann-Whitney, p < 0.05); the failure names the cell and the largest requests the
            new page finished first; a gap finer than the measurement's own step (screenshots 100 ms
            apart, clicks 250 ms apart) is not a difference. The old page's runs are kept in
            .migrate/slow-network/ and reused while its deploy (the files its HTML names) is the same
            and two fresh runs of it land among them; otherwise it is measured again. A run during which
            this machine stalled the measuring process for over a second (a paused job, swapping) is
            taken again. Cells not measured (a browser not installed) are listed as skipped. --slow-network <profile> (repeatable: ${Object.keys(NETWORK_PROFILES).join(', ')})
            and --slow-network-browser <name> narrow it, --slow-network-concurrency loads that many pages
            at once (default 2), --no-slow-network leaves it out. markless-migrate network measures any
            pages the same way, side by side.
          - Navigation timing, on by default: on the representatives of the site's largest template groups
            (--nav-timing-layouts, default 3), a fresh visitor follows two links of each shared navigation
            (sidebar, nav, header) and comes back to the first, old and new in turn, --nav-timing-runs a
            side (default 8, 7 to 16), timed from the press until the address has changed and the page's
            own content (its main landmark) differs. Six cells: Chromium resting 250 ms on a fast line and
            slow 4G and pressing at once on a fast line, an iPhone (WebKit) tapping on a fast line and slow
            4G, Firefox resting 250 ms on a fast line; --nav-timing-cells full runs every browser, network
            and press (rests of 100, 250 and 400 ms, the CPU 4x slower), about four times the cost. One
            unmeasured run a side warms both servers first; the summary names which cells ran. Each run counts as its presses' median. Red
            where the new page is later beyond the old page's own run-to-run spread (capped at a quarter of
            its median), two frames and 5%, by a one-sided Mann-Whitney test, Holm across the route's rows
            at the route's share of 5% for the whole check; first visits and revisits apart, naming the
            cause. A press the new page never answers is red ("did not arrive"); one the old page never
            answers leaves the cell not checked, and the route is then never green. The route stops at a
            3 h deadline with what it has. Page data fetched ahead of the presses is reported, not judged.
            --nav-timing-cell <browser>/<network>/<press> (repeatable) times those cells alone.
            --no-nav-timing leaves it out and says so.
          - First-click waste, on by default: each page (one per template group) loaded cold once more in
            Chromium over --waste-profile (default regular-3g), the same control clicked until it answers,
            and the JavaScript requested before the answer split by what ran and who owns it through
            source maps (--waste-maps <build output> when the site does not serve them), as markless-migrate
            waste does. A page whose JavaScript before the answer is over --js-budget kB of brotli (default
            ${DEFAULT_JS_BUDGET / 1000}) is warned about in the summary, never red. --reference <url> (repeatable) measures
            another page the same way once, shown beside the port's numbers. --no-waste leaves it out.
          --no-load leaves page load out;
          --only load measures it alone (a partial run: every other dimension is not compared).
          --source and --new-source map each failing element to its old and new source file and line.
          --concurrency checks that many routes at once (default half the cores, at most 4).
          --timeout stops one route's check after that many seconds (default 1800, or five journey
          budgets when that is more). A page load that times out or cannot connect is tried again
          once, 2 s later; a route the network still fails, or that passes --timeout, is reported
          as not checked for an infrastructure failure (DNS, connection or timeout, named), not as
          red. check exits 3 when nothing is red but such a route was not checked.
          --changed checks only routes not green last time, and routes whose files in the new app
          (--new-source, else this directory) changed since the commit of their last check.
          --reuse <dir> keeps each route's result there under a key of what it ships: the HTML NEW
          serves, the code hash of every module the route can run and the bytes of every file the build
          says it can load (the Markless build's interaction-closures.json, --closures, else
          .vercel/output/.markless/static/), the bytes of every other file its HTML loads, OLD's HTML,
          the check engine's code (the declaration closure of runCheck) and the Markless packages the
          port names. A route that is checked takes back each stage's row (stages/ in <dir>) while the
          route's served state, the run's options, that stage's own code and what the judge asks of it
          are unchanged, so a change to one stage observes that stage again and no other. A route whose key has a kept result, and whose load-time
          responses fetch the same again, is not checked: its result is reported marked reused. A route
          with no key (no Markless route script, a module without a hash) is always checked.
          Each route is kept as soon as it is checked, so a run that is stopped keeps what it finished;
          the next run takes such a route as checked and adds only the run's own stages (page load,
          navigation, shared layout) to it.
          Writes .migrate/report.json and .migrate/report.html; --open opens the HTML report. Every
          observation the check makes (each page load, replay, probe and parity reading, as rows, their
          screenshots kept once by content) goes to .migrate/observations/, or --observations <dir>.
          --original <dir> reads the old side's loads, journeys, forced states and control parity uses
          from the original's dataset (original produce) instead of observing them; timing is still
          measured live on both sides, in pairs. A route the dataset lacks is observed live and listed in
          .migrate/dataset-missed.json; a stage whose table the dataset lacks is observed live. It is
          refused while datasets.lock is behind this checker's producer code for a table check reads
          (scripts/datasets-lint.ts): such a dataset was made by other code. Journeys
          the dataset marks live (a step made a request) are observed live, unless --original-build names
          the paths the original's build answers with a fixed output (src/check/build-facts.cjs, preloaded
          in the old server, writes them to MARKLESS_MIGRATE_BUILD_FACTS): then only a write, a request not a GET, or a GET of a path the
          build computes per request keeps them live.
          Pages load with a fixed clock, seeded randomness, a fixed timezone and locale, and trackers
          blocked. --source scans the old app's code for what varies and which handlers write.
          --data record saves what OLD fetched per route in .migrate/data/; --data replay serves it to
          both apps. Writes (form posts, non-GET requests) are sent only when both origins are on this
          machine or --staging; otherwise they are held back and compared unsent.
          --auth names roles (a login script or a Playwright storage state file each, see plan's
          .migrate/auth.json); every route is checked once per role and once anonymous. A route a bot
          wall answers is stopped as blocked; --header and --cookie send a bypass token to both apps.
  check judge [<dir>] [--report <report.json>] [--out <dir>] [--json]
          Judge a check again from the observations it wrote (default .migrate/observations/), with no
          browser and the checker's judges as they are now: a change to how check decides is scored on
          an earlier run's rows in minutes. --report compares the result with the report that check
          wrote, route by route, and exits 6 when any differs; --out writes report.json and report.html.
  original produce --old <origin> --site <name> --original-id <id> --targets <site targets> --layout-survey <file> --out <dir>
          [--shard <i>/<n>] [--journey-budget <seconds>] [--max-journeys <n>] [--journey-depth <steps>] [--concurrency <n>]
          [--from <recording>]
          Record the frozen original once as data: each route's loads (3), exploration and replays, as rows
          by route bucket, for check --original to read instead of observing the original. A shard writes
          the buckets it owns (past 64 shards, a slice of one bucket); the layout survey (check
          --write-layout-survey) deals shared controls. --from names the recording so far (a dataset
          folder): only the tables it lacks of each route at today's producer versions are produced, with
          everything produced from them, each reading its other inputs from the recording.
  original commit <dir> [<part folder>...] [--partial] [--move]
          Write the dataset's manifest over every shard's part: from then on it can be read. Part folders,
          each one shard's output, are first put together into <dir> (slices of one bucket share files);
          --move moves their files there instead of copying, so a site's parts are not held twice on disk.
          --partial commits the routes produced when some were not (a shard ran out of time): a check
          observes the rest live and lists them, and a later dataset of those routes is read with this one.
  replay  --old <origin> --new <origin> --route <path> --journey <text> [--block <host>]...
          Replay the journeys a check stored for the route (.migrate/journeys) whose name holds <text>, as
          the behaviour stage replays them (the old page twice, the new page once) and judge them alike:
          one red row looked at again without a full check. Prints the rows that are red now.
  parity  <library> [--route <path>]... [--new-source <path>]
          Write a port skeleton for one library into lib/parity/<library>/ of the new app: exactly the
          components, props, hooks, options and fields the old app uses (narrowed to --route), plus
          behaviour.md and behaviour.json: what each usage site must do, and the recorded journeys that
          exercise it. Needs plan --source (it writes .migrate/libraries.json). Existing port files are kept.
          For a library markless-migrate ships a certified port of (Radix Dialog, AlertDialog), copies that
          port into lib/ports/<library>/ instead, with <module>.behaviour.md naming each used part's component.
  cli     [--config <file>] [--case <name>]... [--record] [--json]
          Compare the old and new command-line tool (default config .migrate/cli.json): each case runs
          the old tool twice and the new one once, each in fresh temporary directories with a clean
          environment and a temporary HOME, the case's files, args, env and stdin answers (each sent
          once its prompt shows). Exit codes, stdout and stderr, every file written (tree and
          contents) and every request made must match; paths, colours, durations, versions and
          timestamps are normalised, and what varied between the two old runs may vary. Node tools
          get their fetch answered from .migrate/cli-network/<case>.json; --record first runs the old
          tool against the real network to write it. Writes .migrate/cli-report.json; exits 1 when a
          case differs.
  accept  <failure-id> --reason <why> [--by <name>]
          Record a failure as an intended difference in .migrate/accepted.json: from then on it shows as
          accepted (with the reason), not red. An expert's tool, never needed to finish a migration;
          ids are printed with every failure. check also accepts on its own, labelled "accepted
          automatically", the old framework's scripts the new page no longer loads, markup the old
          framework adds for itself when the accessibility tree and announcements otherwise match,
          live content in a third-party embed both pages show, a control neither page lets a visitor
          use for the same reason, and storage keys only the old framework writes (htmx's history
          cache, Laravel's sealed cookies) when no journey differs (each rule may be turned off under
          "automatic" in .migrate/overrides.json).
  recorder
          Print the NODE_OPTIONS that loads the request recorder into a Node server, so check compares
          what the server fetches while rendering and can replay recorded data to it.
  status  Show every planned route as green, red, not ported or not checked yet, which are switched
          (and which were forced without proof), and whether the migration is done.
  setup   [--agent <id>]... [--dry-run] [--undo]
          Register the MCP server and install the migration skill for your coding agents. Applies
          straight away (running it is the request), backs up every file it changes and prints what
          changed. --dry-run only shows what it would change; --undo puts every file setup changed back
          as it was before setup first changed it. --yes is accepted and changes nothing.
          Agents: ${AGENTS.map((a) => a.id).join(', ')}.
  mcp     Run the MCP server on stdio (started by your agent).
  switch  <route> [--force --by <name> --reason <why>]
          Serve a route from the new app: refused unless its last check (every role) is green, and
          refused, even with --force, while it would send a route the new app lacks there (a catch-all
          front door such as /*rest before coverage is measured, or with any route missing). --force
          is an expert override for a route that is not, with --by and --reason, or confirmed at a
          terminal; never from an agent that run drives. A forced route is recorded in .migrate/switched.json
          and shown in red as "forced, not proven" in status and the report. A route may be a pattern
          (/blog/:slug, /docs/*rest).
  unswitch <route>
          Send a route back to the old app.
  network <url>... [--profile <name>]... [--browser <name>]... [--runs <n>] [--control <selector>]... [--concurrency <n>] [--timeout <s>] [--json <file>] [--html <file>]
          Loads each page cold over a slow network, as a visitor on it would, and clicks a control on it
          until it answers, the pages taken in turn, --runs a page (default 5). Every byte crosses one
          shaped link through a local proxy, so Chromium, Firefox and WebKit are throttled alike: the
          profile's bandwidth shared by all connections, and its round-trip time on every packet, so a new
          connection pays for its handshakes. Profiles:
          ${Object.values(NETWORK_PROFILES).map((p) => `${p.name} (${p.label.replace(/^[^(]+\(|\)$/g, '')})`).join(', ')}
          (chrome-slow-4g is Chrome DevTools' own throttling, Chromium only, for comparison with
          Lighthouse and PageSpeed numbers); default regular-3g. --browser chromium (default), firefox, webkit. The control is clicked every 250 ms
          from when it is on screen; --control is a Playwright selector (one for all pages, or one per
          page in order), default the first unselected tab or closed disclosure. Prints the medians:
          time to first byte, first and largest paint, load event, first click answered and painted to
          answered, bytes downloaded and JavaScript downloaded (compressed) by the answer and in all,
          and JavaScript executed by the answer (Chromium). "In all" is once the network has been quiet
          for 2 s, at most 60 s after the answer. A run gives up after --timeout seconds (default 120).
          --concurrency loads that many pages at once, each over its own link (default 1).
          --json writes every run with its requests; --html a page to share: the tables, and each page's
          request timeline from its median run, marked at its first painted frame and its answer.
  waste <url>... [--profile <name>] [--control <selector>] [--maps <build output>] [--budget <kB>] [--timeout <s>] [--json <file>] [--html <file>]
          What each page's first click did not need: one cold load in Chromium over --profile (default
          regular-3g), the control clicked until it answers (as network does), and every script requested
          before the answer split by what ran (V8 coverage) and who owns it, through its source map: a
          package, the framework (@markless/*), each library port convert copied into lib/parts and their
          registry, the page and the app's own modules; a script with no map is named by its file, and
          --maps reads the maps from a build output for a site that does not serve them. Lists the owners
          by brotli bytes (quality 11) that never ran, the code that only ran as its script loaded, and the
          inline scripts and data in the HTML. Warns when the JavaScript downloaded before the answer is
          over --budget kB of brotli (default ${DEFAULT_JS_BUDGET / 1000}).
  proxy   --old <origin> --new <origin> [--port <n>] [--host <addr>]
          One origin in front of both apps: switched routes from NEW, everything else from OLD, with
          method, body, headers and cookies passed through, redirects to either app pointed back at the
          proxy, cookie Domains that would not apply dropped, and each asset taken from the app that
          served the page it was loaded from (falling back to the other app).
  config  --old <deployment> --new <deployment> [--vercel <file>] [--nitro <file>] [--new-build <dir>] [--index <file>]
          Production routing for the switched routes: a vercel.json (switched routes and the assets
          their pages load to NEW, the rest to OLD) and Nitro routeRules for the Markless app in front
          (every inventoried route and asset not switched yet proxied to OLD). Every file of the new
          build (--new-build, default .output/public or .vercel/output/static) goes to NEW unless the
          old app serves that file itself; an SPA's index.html answer to every path does not count.
          --index writes the front door's status page: every planned route, what serves it, and what
          is not ported yet.
  usage   [--old <origin>] [--built <dir>] [--source <path>] [--new-source <path>] [--json]
          Coverage of the usage inventory: behaviours used, implemented in Markless (declared in
          .migrate/usage-map.json as { "<behaviour id>": { "by": "<file or @markless/ui family>" } }
          and found in the new app) and checked (every obligation is one this checker performs).
          With --old or --built it scans again first; otherwise it reads .migrate/usage.json.
  guard   build [--dir <path>]
          Fails when a page of the new app's build output (default .output, else .vercel/output) loads
          or runs another framework's runtime (React, Vue, Svelte, htmx, Alpine, _hyperscript, jQuery...),
          read from each script's syntax tree. Evidence that a page loads a file: the app's bundles or
          built pages name its URL, or a file they load does. A file nothing names is a download and is
          allowed (listed). JavaScript-only libraries (Chart.js, Leaflet, Monaco...) are kept and listed.
          foreignRuntimeGuard() from src/client/guard.ts fails vite build the same way.
  guard   page --old <origin> --new <origin> [--route <path>]...
          On each route (default: the pages plan listed): every static asset the old page loads must
          load on the new page with the same bytes, every <style> the old page is served with must be
          kept, inline style attributes must be the same, every frame and sized element must keep its
          box within 1 px, and the new page may run no other framework's runtime. What differs between
          two loads of the old page is left out. An intended addition is listed, not red, when
          .migrate/guard-allow.json covers it: { "allow": [{ "subject": "div.port-attribution*",
          "reason": "licence badge for this demo copy" }] } (optional "kind" and "route"; a reason is
          required; a foreign runtime is never allowed). Writes .migrate/guard.json; exits 1 on a difference.
  upgrade --new <origin> [--route <path>]... [--limit <n>] [--new-source <path>] [--build <dir>] [--ui <dir>] [--no-load] [--load-runs <n>]
          After the routes are green. Measures, per route at 4x CPU on a phone-sized page, what each
          JavaScript-only library the port kept costs (bytes downloaded, JS run at load, main-thread
          time, and the first use of its own controls) and what each port of a headless library
          (lib/parity/<library>: Radix, Headless UI, Base UI, React Aria, Ark, Melt, Bits...) costs, and
          ranks the Markless ports worth making: measured cost, the features the site uses, expected
          saving, risk and size. A headless port is suggested as a swap to its @markless/ui family only
          when every part, prop, state, key, ARIA attribute and behaviour the old site used is covered
          (read from the family's API manifest and source, --ui or the app's @markless/ui); otherwise it
          is listed as "not yet: missing ...". A page whose largest text paints with a web font it finds
          only in its stylesheet (nothing preloads it) gets a font preload, measured with Lighthouse mobile
          (--load-runs a side) with and without it through a local proxy; it is suggested only when the
          LCP comes sooner beyond noise. --no-load leaves that out. Nothing is applied. Writes .migrate/upgrade.json.
  upgrade record --new <origin> --route <path>... --scope <selector>... [--leave <selector>]... [--against <dir>] [--budget <s>] [--parallel <n>]
          Records one page on its own, with no other side and no verdict. Every control inside each
          --scope match is used as a person would, and nothing outside the scopes is clicked, hovered,
          focused or typed into (Tab is checked against stand-ins placed at the scope's edges): clicks, Enter and Space, three quick
          presses, a press mid-animation; drag, hold and wheel for grab or resize cursors; drag, arrows,
          Home and End for sliders; a tap at 390 px. --leave keeps controls in those regions (code
          editors) alone. Each use records what changed within 300 ms and 2 s (pixels, text, accessibility
          tree), the sounds played, console errors and failed requests, with a filmstrip. Flags dead
          controls, number-only changes, labels that promise motion nothing shows, lost first presses,
          stuck states, silent controls among sounding ones, Tab traps and axe violations; shots at rest in
          light and dark at 1280 and 390. Scopes run in parallel pages, three controls each (--parallel, default 10); --budget
          caps the seconds spent using controls (default 120). Writes .migrate/record/<route>/record.json
          and record.md with images beside them; --against <dir> compares with a kept record.
  upgrade accept <id> [--baseline <origin>]
          Writes the agent task for one suggestion to .migrate/upgrades/<id>.md: what to build, and the
          check it must pass against the pre-upgrade version (--baseline serves it).
  run     --agent <id> --old <origin> --new <origin> [--route <path>]... [--all] [--attempts <n>] [--model <name>]
          [--source <path>] [--new-source <path>] [--auth <file>] [--header <name:value>]... [--cookie <name=value>]...
          [--serve <command>] [--build <command>] [--restart-on <path>] [--agent-timeout <minutes>] [--only load]
          Drive your agent's own CLI headless, one route at a time, until each route is green or is
          left red after n attempts (default 3), then go on with the next; it never waits for an answer.
          An attempt that runs past --agent-timeout (default 30 minutes) is stopped and counts as one.
          It ends with one report: green routes, library decisions, automatic acceptances, and what to
          look at if you care. Logs to .migrate/run.log. Each route is checked
          with the same --source, --new-source, --auth and bypass flags as check (--all as in check),
          and the prompt names them. --serve makes run own the new app's server: it runs --build and
          restarts the server after every attempt and waits until --new answers; with --restart-on it
          also restarts whenever that file changes, so the agent's own builds are served.
          It passes the MCP server to codex and claude on the command line and refuses a CODEX_HOME
          that holds a copy of ~/.codex/auth.json (refresh tokens are single-use).
          Agents: ${DRIVERS.map((d) => d.id).join(', ')}.
`;

const out = (text: string) => process.stdout.write(text);
const err = (text: string) => process.stderr.write(text);

function fail(message: string): never {
	err(`markless-migrate: ${message}\n`);
	process.exit(2);
}

function journeyOptions(budget: string | undefined, max: string | undefined, depth?: string): NonNullable<CheckOptions['journeys']> {
	const seconds = budget === undefined ? undefined : Number(budget);
	if (seconds !== undefined && !(seconds > 0)) fail('--journey-budget must be a number of seconds above 0');
	const cap = max === undefined ? undefined : Number(max);
	if (cap !== undefined && (!Number.isInteger(cap) || cap < 1)) fail('--max-journeys must be a whole number of at least 1');
	const steps = depth === undefined ? undefined : Number(depth);
	if (steps !== undefined && (!Number.isInteger(steps) || steps < 1)) fail('--journey-depth must be a whole number of at least 1');
	return { ...(seconds !== undefined ? { budgetMs: seconds * 1000 } : {}), ...(cap !== undefined ? { maxJourneys: cap } : {}), ...(steps !== undefined ? { maxDepth: steps } : {}) };
}

function timeoutOption(value: string | undefined): { timeoutMs?: number } {
	if (value === undefined) return {};
	const seconds = Number(value);
	if (!(seconds > 0)) fail('--timeout must be a number of seconds above 0');
	return { timeoutMs: seconds * 1000 };
}

function behaviourEngines(values: readonly string[] | undefined, off: boolean | undefined): Engine[] {
	try {
		return wantedEngines(values, off);
	} catch (error) {
		return fail((error as Error).message);
	}
}

function navigationOptions(values: { 'no-navigation'?: boolean; 'nav-entries'?: string; 'nav-destinations'?: string }, routes: readonly string[] | undefined): CheckOptions['navigation'] {
	if (values['no-navigation']) return undefined;
	const count = (flag: 'nav-entries' | 'nav-destinations') => {
		const raw = values[flag];
		if (raw === undefined) return undefined;
		const n = Number(raw);
		if (!Number.isInteger(n) || n < 1) fail(`--${flag} must be a whole number above 0`);
		return n;
	};
	const entries = count('nav-entries');
	const destinations = count('nav-destinations');
	return { ...(entries ? { entries } : {}), ...(destinations ? { destinations } : {}), ...(routes?.length ? { routes } : {}) };
}

function touchOptions(flag: string | undefined): TouchOptions {
	if (flag === undefined) return {};
	const names = flag.split(',').map((n) => n.trim()).filter(Boolean);
	const unknown = names.filter((n) => !TOUCH_PROFILES.some((p) => p.name === n));
	if (!names.length || unknown.length) fail(`--touch takes ${TOUCH_PROFILES.map((p) => p.name).join(' and/or ')}, comma-separated${unknown.length ? `, not ${unknown.join(', ')}` : ''}`);
	return { profiles: names as TouchProfileName[] };
}

function slowNetworkOptions(values: SlowNetworkFlags): SlowNetworkOptions | undefined {
	const { options, error } = slowNetworkFlags(values);
	if (error) fail(error);
	return options && { ...options, cacheDir: join(process.cwd(), STATE_DIR, 'slow-network') };
}

/** Fails before any route is checked when CI would otherwise skip a browser's slow-network cells. */
function requireNetworkBrowsers(load: CheckOptions['load'], values: { only?: string; header?: string[]; cookie?: string[] }): void {
	const network = load?.network;
	if (!network || values.only === 'embeds' || values.only === 'coverage' || values.only === 'probes' || values.only === 'drawing' || values.only === 'feel' || values.header?.length || values.cookie?.length) return;
	const error = missingBrowsersError(network.browsers ?? ['chromium']);
	if (error) fail(error);
}

function navTimingOptions(values: { 'no-nav-timing'?: boolean; 'nav-timing-runs'?: string; 'nav-timing-layouts'?: string; 'nav-timing-cell'?: string[]; 'nav-timing-cells'?: string }): NavTimingOptions | undefined {
	if (values['no-nav-timing'] && (values['nav-timing-runs'] !== undefined || values['nav-timing-layouts'] !== undefined || values['nav-timing-cell']?.length || values['nav-timing-cells'] !== undefined)) fail('--no-nav-timing leaves navigation timing out: --nav-timing-runs, --nav-timing-layouts, --nav-timing-cell and --nav-timing-cells have nothing to set');
	const set = values['nav-timing-cells'];
	if (set !== undefined && set !== 'default' && set !== 'full') fail('--nav-timing-cells takes default or full');
	if (set !== undefined && values['nav-timing-cell']?.length) fail('--nav-timing-cells and --nav-timing-cell both choose the cells: give one');
	if (values['no-nav-timing']) return undefined;
	const whole = (flag: 'nav-timing-runs' | 'nav-timing-layouts', least: number, why: string) => {
		const raw = values[flag];
		if (raw === undefined) return undefined;
		const n = Number(raw);
		if (!Number.isInteger(n) || n < least) fail(`--${flag} must be a whole number of at least ${least}: ${why}`);
		return n;
	};
	const runs = whole('nav-timing-runs', DEFAULT_NAV_RUNS - 1, `runs are compared by their medians, and with fewer than ${DEFAULT_NAV_RUNS - 1} a side no row can be told apart at the significance a route gets`);
	if (runs !== undefined && runs > MAX_NAV_RUNS) fail(`--nav-timing-runs takes at most ${MAX_NAV_RUNS}: the noise band splits the original's runs every way into halves, which past that takes minutes per row`);
	const layouts = whole('nav-timing-layouts', 1, 'at least one layout is timed');
	const cells = values['nav-timing-cell']?.map(parseNavCell);
	const bad = cells?.find((c): c is string => typeof c === 'string');
	if (bad) fail(`--nav-timing-cell ${bad}`);
	return { ...(runs ? { runs } : {}), ...(layouts ? { layouts } : {}), ...(cells?.length ? { cells: cells as NavCellSpec[] } : {}), ...(set === 'full' ? { full: true } : {}) };
}

function loadOptions(values: { 'no-load'?: boolean; 'load-runs'?: string; 'load-cpu'?: string; 'psi-key'?: string; 'psi-runs'?: string; 'no-psi'?: boolean; 'no-nav-timing'?: boolean; 'nav-timing-runs'?: string; 'nav-timing-layouts'?: string; 'nav-timing-cell'?: string[]; 'nav-timing-cells'?: string } & SlowNetworkFlags & WasteFlags): CheckOptions['load'] {
	if (values['no-load']) return undefined;
	const count = (flag: 'load-runs' | 'psi-runs') => {
		const raw = values[flag];
		if (raw === undefined) return undefined;
		const n = Number(raw);
		if (!Number.isInteger(n) || n < 4) fail(`--${flag} must be a whole number of at least 4: with fewer runs a side, no difference can be told from noise`);
		return n;
	};
	const runs = count('load-runs');
	const psiRuns = count('psi-runs');
	const cpuFlag = values['load-cpu'];
	const cpu = cpuFlag === undefined ? undefined : cpuFlag === 'calibrated' ? ('calibrated' as const) : Number(cpuFlag);
	if (typeof cpu === 'number' && !(cpu >= 1)) fail('--load-cpu takes calibrated or a CPU slowdown of at least 1 (default 4)');
	const psi = values['no-psi'] ? false : { ...(values['psi-key'] ? { key: values['psi-key'] } : {}), ...(psiRuns ? { runs: psiRuns } : {}) };
	const network = slowNetworkOptions(values);
	const { options: waste, error } = wasteFlags(values);
	if (error) fail(error);
	const navTiming = navTimingOptions(values);
	return { ...(runs ? { runs } : {}), ...(cpu ? { cpu } : {}), psi, ...(network ? { network } : {}), ...(waste ? { waste: { ...waste, ...(waste.maps ? { maps: resolve(waste.maps) } : {}) } } : {}), ...(navTiming ? { navTiming } : {}) };
}

function timingOptions(values: { 'no-responsiveness'?: boolean; 'interaction-budget'?: string; 'cpu-throttle'?: string; 'network-latency'?: string; 'interaction-controls'?: string }): CheckOptions['responsiveness'] {
	if (values['no-responsiveness']) return undefined;
	const number = (flag: 'interaction-budget' | 'cpu-throttle' | 'network-latency' | 'interaction-controls', test: (n: number) => boolean, what: string) => {
		const raw = values[flag];
		if (raw === undefined) return undefined;
		const n = Number(raw);
		if (!test(n)) fail(`--${flag} must be ${what}`);
		return n;
	};
	const budgetMs = number('interaction-budget', (n) => n > 0, 'a number of milliseconds above 0');
	const cpu = number('cpu-throttle', (n) => n >= 1, 'a slowdown rate of at least 1');
	const maxControls = number('interaction-controls', (n) => Number.isInteger(n) && n >= 1, 'a whole number of at least 1');
	const latencyMs = number('network-latency', (n) => n >= 0, 'a number of milliseconds, 0 or more');
	return { ...(budgetMs !== undefined ? { budgetMs } : {}), ...(cpu !== undefined ? { cpu } : {}), ...(latencyMs !== undefined ? { latencyMs } : {}), ...(maxControls !== undefined ? { maxControls } : {}) };
}

function timingFlags(values: Partial<Record<keyof typeof TIMING_FLAGS, string | boolean | string[]>>): string[] {
	return Object.keys(TIMING_FLAGS).flatMap((flag) => {
		const value = values[flag as keyof typeof TIMING_FLAGS];
		if (Array.isArray(value)) return value.flatMap((v) => [`--${flag}`, v]);
		return value === undefined || value === false ? [] : value === true ? [`--${flag}`] : [`--${flag}`, value];
	});
}

async function firstDir(cwd: string, dirs: readonly string[]): Promise<string | undefined> {
	const { stat } = await import('node:fs/promises');
	for (const dir of dirs) if (await stat(join(cwd, dir)).then((s) => s.isDirectory(), () => false)) return dir;
	return undefined;
}

function serverCommand(): ServerCommand {
	const cli = fileURLToPath(import.meta.url);
	if (cli.includes('/_npx/')) return { command: 'npx', args: ['-y', `@markless/migrate@${VERSION}`, 'mcp'] };
	return { command: process.execPath, args: [cli, 'mcp'] };
}

/** A forced switch is an expert override: named with --by and --reason, or confirmed at a terminal. */
async function forceDecision(route: string, reason: string | undefined, by: string | undefined): Promise<{ reason: string; by: string }> {
	if (process.env[AGENT_ENV]) fail('switch --force is for a person: an agent run by markless-migrate run may not force a route');
	if (reason?.trim() && by?.trim()) return { reason: reason.trim(), by: by.trim() };
	if (!process.stdin.isTTY || !process.stderr.isTTY) fail('switch --force needs --by <name> and --reason <why> (or a terminal to confirm at): a forced route is served from the new app without proof that it works');
	const rl = createInterface({ input: process.stdin, output: process.stderr });
	try {
		err(`Forcing ${route} serves it from the new app although its check is not green. The report will show it as "forced, not proven".\n`);
		const why = reason?.trim() || (await rl.question('Why? ')).trim();
		const who = by?.trim() || (await rl.question('Your name: ')).trim();
		const typed = (await rl.question(`Type the route (${route}) to confirm: `)).trim();
		if (!why || !who || typed !== route) fail('not forced: a reason, a name and the route typed back are all needed');
		return { reason: why, by: who };
	} finally {
		rl.close();
	}
}

/** Writes PSI_API_KEY to the user's markless-migrate env file (mode 600), or to the project's .env, kept out of git. */
async function storePsiKey(key: string, project: string | undefined, home: string): Promise<string> {
	if (!/^[\w-]{20,}$/.test(key)) throw new Error('--psi-key takes the API key Google shows after creating it (letters, digits, - and _)');
	const { readFile: read, writeFile: write, mkdir: dir, chmod } = await import('node:fs/promises');
	const file = project ? join(project, '.env') : userEnvFile(home);
	await dir(dirname(file), { recursive: true });
	const lines = (await read(file, 'utf8').catch(() => '')).split('\n').filter((l) => l && !l.startsWith(`${PSI_KEY_ENV}=`));
	await write(file, `${[...lines, `${PSI_KEY_ENV}=${key}`].join('\n')}\n`, { mode: 0o600 });
	await chmod(file, 0o600);
	if (project) {
		const ignore = join(project, '.gitignore');
		const listed = (await read(ignore, 'utf8').catch(() => '')).split('\n').some((l) => l.trim() === '.env' || l.trim() === '/.env' || l.trim() === '.env*');
		if (!listed) await write(ignore, `${(await read(ignore, 'utf8').catch(() => '')).replace(/\n?$/, '\n')}.env\n`);
	}
	return file;
}

async function setup(args: string[]): Promise<number> {
	const { values } = parseArgs({ args, options: { agent: { type: 'string', multiple: true }, yes: { type: 'boolean' }, 'dry-run': { type: 'boolean' }, undo: { type: 'boolean' }, 'psi-key': { type: 'string' }, project: { type: 'boolean' } } });
	const host: HostEnv = { home: process.env.HOME || homedir(), env: process.env };
	if (values['psi-key'] !== undefined) {
		const where = await storePsiKey(values['psi-key'], values.project ? process.cwd() : undefined, host.home).catch((error: Error) => fail(error.message));
		out(`Saved the PageSpeed Insights key to ${where}. check, run and upgrade now verify page load on PageSpeed Insights.\n`);
		return 0;
	}
	const tilde = (path: string) => (path.startsWith(host.home) ? `~${path.slice(host.home.length)}` : path);
	if (values.undo) {
		const undone = await undoSetup(host.home);
		if (!undone) {
			out('Nothing to undo: no setup has changed anything here.\n');
			return 0;
		}
		for (const u of undone) out(`  ${u.outcome.padEnd(9)} ${tilde(u.path)}\n`);
		out('\nUndone. Restart your agents so they drop the markless-migrate server and skill.\n');
		return undone.some((u) => u.outcome.startsWith('kept')) ? 1 : 0;
	}
	const detected = await detectAgents(host);
	let ids = values.agent ?? [];
	if (!ids.length) {
		if (!detected.length) {
			out(`No supported agent found. Name one with --agent <id> (${AGENTS.map((a) => a.id).join(', ')}).\n`);
			return 1;
		}
		ids = detected.map((d) => d.agent.id);
		out(`Found: ${detected.map((d) => `${d.agent.label} (${d.evidence[0]})`).join(', ')}\n\n`);
	}
	const changes = await planSetup(host, ids, serverCommand());
	if (changes.some((c) => c.action === 'blocked')) {
		out(`${describeChanges(changes, host.home)}\nSetup is blocked by the files marked "blocked" above. Nothing was written.\n`);
		return 1;
	}
	if (changes.every((c) => c.action === 'unchanged')) {
		out(`${describeChanges(changes, host.home)}\nEverything is already set up.\n`);
		return 0;
	}
	if (values['dry-run']) {
		out(`Would change (nothing written):\n${describeChanges(changes, host.home)}`);
		return 0;
	}
	const applied = await applySetup(changes);
	out(`Changed:\n${describeChanges(changes, host.home)}`);
	for (const { change, backup } of applied) if (change.action !== 'unchanged') out(`  wrote ${tilde(change.path)}${backup ? ` (the file before: ${tilde(backup)})` : ' (new file)'}\n`);
	await writeUndo(host.home, applied);
	out('\nDone. Restart your agents so they load the markless-migrate server and skill.\nTo undo it: markless-migrate setup --undo\n');
	return 0;
}

/**
 * Who convert visits the old site as: the auth file's role (`--role`, or its only role), signed in once from its storage
 * state or login steps, and the --header, --cookie and --user-agent values, which also reach the sign-in.
 */
async function convertVisitor(old: string, values: { auth?: string; role?: string; header?: string[]; cookie?: string[]; 'user-agent'?: string; block?: string[] }, routing?: 'hash'): Promise<Visitor | undefined> {
	if (values.role && !values.auth) fail('--role names a role of the --auth file: pass --auth <file> too');
	let bypass: ReturnType<typeof bypassOptions> = {};
	try {
		bypass = bypassOptions(values.header, values.cookie);
	} catch (error) {
		fail((error as Error).message);
	}
	const userAgent = values['user-agent'];
	const plain = { ...bypass, ...(userAgent ? { userAgent } : {}) };
	const blocked = values.block?.length ? { block: values.block } : {};
	if (!values.auth) return Object.keys(plain).length || values.block?.length ? { ...plain, ...blocked } : undefined;
	const auth = await readAuthFile(values.auth).catch((error: Error) => fail(error.message));
	const roles = Object.keys(auth.roles);
	const role = values.role ?? (roles.length === 1 ? roles[0]! : fail(`--auth ${values.auth} names ${roles.length} roles (${roles.join(', ')}): pass --role <name>, the one convert visits the old site as`));
	const spec = auth.roles[role] ?? fail(`--auth ${values.auth} has no role "${role}" (it has ${roles.join(', ')})`);
	const browser = await chromium.launch();
	try {
		const storageState = await signIn(browser, defaultEnv(old, { ...plain, ...(values.block?.length ? { block: blocker({ add: values.block }) } : {}), ...(routing ? { routing } : {}) }), 'old', role, spec, auth.dir).catch((error: Error) => fail(`signing in as ${role} on ${old}: ${error.message.split('\n')[0]}`));
		return { role, storageState, ...plain, ...blocked };
	} finally {
		await browser.close();
	}
}

async function run(args: string[], cwd: string): Promise<number> {
	const { values } = parseArgs({
		args,
		options: {
			agent: { type: 'string' },
			old: { type: 'string' },
			new: { type: 'string' },
			route: { type: 'string', multiple: true },
			routes: { type: 'string' },
			attempts: { type: 'string' },
			model: { type: 'string' },
			source: { type: 'string' },
			'new-source': { type: 'string' },
			auth: { type: 'string' },
			all: { type: 'boolean' },
			header: { type: 'string', multiple: true },
			cookie: { type: 'string', multiple: true },
			serve: { type: 'string' },
			build: { type: 'string' },
			'restart-on': { type: 'string' },
			'agent-timeout': { type: 'string' },
			only: { type: 'string' },
			'journey-budget': { type: 'string' },
			'max-journeys': { type: 'string' },
			'journey-depth': { type: 'string' },
			timeout: { type: 'string' },
			...TIMING_FLAGS,
		},
	});
	const deadline = timeoutOption(values.timeout);
	const journeys = journeyOptions(values['journey-budget'], values['max-journeys'], values['journey-depth']);
	const timing = timingOptions(values);
	if (!values.agent) fail(`run needs --agent <id> (${DRIVERS.map((d) => d.id).join(', ')})`);
	if (!values.old || !values.new) fail('run needs --old <origin> and --new <origin>');
	const attempts = values.attempts ? Number(values.attempts) : 3;
	if (!Number.isInteger(attempts) || attempts < 1) fail('--attempts must be a whole number of at least 1');
	const agentMinutes = values['agent-timeout'] ? Number(values['agent-timeout']) : undefined;
	if (agentMinutes !== undefined && !(agentMinutes > 0)) fail('--agent-timeout must be a number of minutes above 0');
	if ((values.build || values['restart-on']) && !values.serve) fail('--build and --restart-on need --serve <command>, the command that serves the new app');
	if (values.only !== undefined && values.only !== 'load' && values.only !== 'embeds') fail('run --only takes load (page load alone) or embeds (the embed step alone)');
	if (values.only === 'load' && values['no-load']) fail('--only load and --no-load leave nothing to check');
	const agent = driver(values.agent);
	const home = process.env.HOME || homedir();
	if (!(await findBinary(agent.binary, { home, env: process.env }))) fail(`${agent.binary} is not on PATH; install it and sign in first`);
	const copied = await copiedLogin(agent.id, process.env, home);
	if (copied) fail(copied);
	let bypass: ReturnType<typeof bypassOptions> = {};
	try {
		bypass = bypassOptions(values.header, values.cookie);
	} catch (error) {
		fail((error as Error).message);
	}
	const auth = values.auth ? await readAuthFile(values.auth).catch((error: Error) => fail(error.message)) : undefined;
	const source = values.source ? resolve(values.source) : undefined;
	const newSource = values['new-source'] ? resolve(values['new-source']) : undefined;
	const facts = source ? (await loadSourceFacts(source)).facts : undefined;
	const named = [...(values.route ?? []), ...(values.routes?.split(',').map((r) => r.trim()).filter(Boolean) ?? [])];
	const inventory = await readInventory(cwd);
	let routes = named.length ? named : inventory ? plannedRoutes(inventory) : undefined;
	let unchecked: CheckOptions['unchecked'] = [];
	let redirects = new Set<string>();
	if (values.all) {
		if (!inventory) fail('run --all needs .migrate/inventory.json: run plan first');
		const all = routeTargets(inventory, await readSamples(join(cwd, STATE_DIR)));
		redirects = new Set(redirectTargets(all.pages, inventory.source?.redirects));
		routes = [...new Set([...named, ...all.pages, UNKNOWN_PATH, ...(await discoverEndpoints(defaultEnv(values.old, bypass), all.pages, all.endpoints)), ...redirects])];
		unchecked = all.needsSample;
	}
	if (!routes?.length) fail('no routes: pass --route <path> or run plan first');
	const navigation = navigationOptions(values, routes);
	const load = loadOptions(values);
	requireNetworkBrowsers(load, values);
	const { old, new: next } = values;
	const server = values.serve ? await startAppServer({ cwd, serve: values.serve, ...(values.build ? { build: values.build } : {}), beforeBuild: async () => void (await applyIfPlanned(cwd, resolve(cwd, values['new-source'] ?? '.'))), ...(values['restart-on'] ? { restartOn: values['restart-on'] } : {}), origin: next, log: (line) => out(`server: ${line}\n`) }).catch((error: Error) => fail(error.message)) : undefined;
	const mcp = serverCommand();
	const automatic = new Map<string, string>();
	const stateDir = join(cwd, STATE_DIR);
	const usage = await readUsage(stateDir);
	const implementedNow = async () => (usage ? implementations(usage.behaviours, await readUsageMap(stateDir), newSource ?? cwd) : []);
	let buildGuard: string | undefined;
	try {
		const outcomes = await runRoutes({
			cwd,
			driver: agent,
			old,
			new: next,
			routes,
			attempts,
			model: values.model,
			...(agentMinutes ? { timeoutMs: agentMinutes * 60_000 } : {}),
			cli: [mcp.command, ...mcp.args.slice(0, -1)].join(' '),
			mcp,
			context: { ...(source ? { source } : {}), ...(newSource ? { newSource } : {}), ...(values.auth ? { auth: resolve(values.auth) } : {}), flags: [...(values.header ?? []).flatMap((h) => ['--header', h]), ...(values.cookie ?? []).flatMap((c) => ['--cookie', c]), ...(values['journey-budget'] ? ['--journey-budget', values['journey-budget']] : []), ...(values['max-journeys'] ? ['--max-journeys', values['max-journeys']] : []), ...(values['journey-depth'] ? ['--journey-depth', values['journey-depth']] : []), ...timingFlags(values), ...(values.only ? ['--only', values.only] : [])] },
			...(server ? { server, serving: { ...(values.build ? { build: values.build } : {}), ...(values['restart-on'] ? { restartOn: values['restart-on'] } : {}) } } : {}),
			progress: out,
			...(usage ? { notes: async (route: string) => [routeBrief(usage, await implementedNow(), route), embedBrief(usage.embeds ?? [], route, join(stateDir, EMBEDS_DIR), [mcp.command, ...mcp.args.slice(0, -1)].join(' '), new Set((await Promise.all(Object.values(ADAPTERS).map(async (a) => ((await staleAdapter(a, resolve(newSource ?? cwd))) ? a.id : '')))).filter(Boolean)))].filter(Boolean).join('\n\n') || undefined } : {}),
			check: async (route) => {
				const report = await runCheck({
					oldOrigin: old,
					newOrigin: next,
					routes: redirects.has(route) ? [] : [route],
					...(redirects.has(route) ? { redirects: [route] } : {}),
					locales: inventory?.locales,
					accepted: await readAccepted(join(cwd, STATE_DIR, ACCEPTED_FILE)),
					automaticOff: rulesOff(await readOverrides(join(cwd, STATE_DIR))),
					...(facts ? { source: facts } : {}),
					...(source || newSource ? { sourceDirs: { ...(source ? { old: source } : {}), ...(newSource ? { new: newSource } : {}) } } : {}),
					...(auth ? { auth, authStateDir: join(cwd, STATE_DIR, 'auth') } : {}),
					...bypass,
					journeys,
					...deadline,
					...(timing ? { responsiveness: timing } : {}),
				...(values['no-motion'] ? {} : { motion: {} }),
				...(values['no-embeds'] ? {} : { embeds: { dir: join(stateDir, EMBEDS_DIR) } }),
					...(values['no-probes'] ? {} : { probes: {} }),
					...(values['no-probes'] || values['no-control-parity'] ? {} : { controls: values['control-webkit'] ? { webkit: true } : {} }),
					...(values['no-behaviours'] || values.only ? {} : { behaviours: true }),
					...(values['no-media'] || values.only ? {} : { media: true }),
					...(values['no-shortcuts'] || values.only ? {} : { shortcuts: true }),
					...(values['no-long-press'] || values.only ? {} : { longPress: true }),
					...(values['no-feel'] || values.only ? {} : { feel: {} }),
					...(values['no-reentry'] || values.only ? {} : { reentry: true }),
					...(values['no-layer-drag'] || values.only ? {} : { layerDrag: true }),
					...(values['no-touch'] || values.only ? {} : { touch: touchOptions(values.touch) }),
					...(behaviourEngines(values['behaviour-engine'], values['no-behaviour-engines']).length && !values.only ? { behaviourEngines: behaviourEngines(values['behaviour-engine'], values['no-behaviour-engines']) } : {}),
					...(navigation ? { navigation } : {}),
					...(load ? { load } : {}),
					...(values.only === 'load' || values.only === 'embeds' ? { only: values.only } : {}),
					switched: (await readSwitched(cwd)).routes.map((r) => r.route),
					...(inventory ? { inventory: inventoryRoutes(inventory) } : {}),
					partial: { total: inventory ? plannedRoutes(inventory).length : null },
				});
				await recordResults(cwd, report);
				await writeReport(report, join(cwd, STATE_DIR), await status(cwd));
				const open = [...report.routes.flatMap((r) => r.failures), ...(report.logins ?? []).flatMap((l) => l.failures)].filter((f) => !f.accepted).map((f) => `${f.dimension}: ${f.check}${f.viewport ? ` (${f.viewport})` : ''}${f.id ? ` [${f.id}]` : ''}`);
				for (const f of report.routes.flatMap((r) => r.failures)) if (f.accepted?.automatic) automatic.set(`${f.route} ${f.dimension}: ${f.check}`, `${f.route} ${f.dimension}: ${f.check}, ${acceptedLabel(f.accepted)} (${f.accepted.reason})`);
				const network = report.routes.flatMap((r) => (r.infrastructure ? [r.infrastructure.message] : []));
				let summary = summarize(report);
				let guarded = true;
				const page = !redirects.has(route) && !/\.[a-z0-9]{2,5}$/i.test(route.split('?')[0]!) && route !== UNKNOWN_PATH;
				if (page && !network.length) {
					const guard = await guardPages({ old, new: next, routes: [route], allow: await readAllowances(stateDir), ...(bypass.headers ? { headers: bypass.headers } : {}) });
					summary += guard.text;
					// A run scoped to page load or the embeds is held to the guard's foreign-runtime findings alone; the full check holds the rest.
					const gating = guard.findings.filter((f) => f.red && (!values.only || /runtime/.test(f.kind)));
					guarded &&= values.only ? gating.length === 0 : guard.ok;
					open.push(...gating.map((f) => `guard: ${f.kind} ${f.subject}`));
				}
				const plan = page ? await readCachingPlan(stateDir) : undefined;
				const regressions = plan ? await cachingRegressions(plan, newSource ?? cwd, plan.routes.map((r) => r.route)) : [];
				const others = regressions.filter((r) => r.route !== route).map((r) => r.route);
				for (const r of regressions.filter((r) => r.route === route)) {
					summary += formatRegression(r, others);
					guarded = false;
					open.push(`caching: ${r.old} on the old site, ${r.new} in the port (${r.reads[0]})`);
				}
				const dir = await firstDir(cwd, ['.output', '.vercel/output']);
				if (dir) {
					const built = await scanBuild(resolve(cwd, dir));
					buildGuard = summarizeBuild(dir, built).trimEnd();
					if (built.hits.length) {
						summary += `${buildGuard}\n`;
						guarded = false;
						open.push(...built.hits.slice(0, 5).map((h) => `guard: foreign runtime in ${h.file}`));
					}
				}
				return { ok: (report.checkedOk ?? report.ok) && guarded, summary, open: [...new Set(open)], ...(network.length && !open.length ? { infrastructure: network.join('; ') } : {}) };
			},
		});
		const red = outcomes.filter((o) => o.outcome === 'left red');
		const libraries = (await readLibraries(join(cwd, STATE_DIR)))?.libraries.flatMap((l) => (l.decision ? [`${l.name}: ${decisionLine(l)}`] : [])) ?? [];
		out(`\n${summarizeRun(outcomes, { libraries, automatic: [...automatic.values()], needsSample: unchecked?.map((u) => u.route), ...(usage ? { usage: summarizeUsage(usage, await implementedNow()) } : {}), ...(buildGuard ? { guards: [buildGuard] } : {}), log: join(cwd, STATE_DIR, 'run.log') })}`);
		if (named.length && !red.length) out(`${partialLine({ checked: routes.length, total: inventory ? plannedRoutes(inventory).length : null })}\n`);
		return red.length || unchecked?.length ? 1 : outcomes.some((o) => o.outcome === 'not checked') ? 3 : named.length ? 4 : 0;
	} finally {
		await server?.stop();
	}
}

/** `original produce` writes one shard of the original's dataset; `original commit` writes its manifest over every shard's part. */
async function originalCommand(args: readonly string[], cwd: string): Promise<number> {
	const [sub, ...rest] = args;
	if (sub === 'commit') {
		const partial = rest.includes('--partial');
		const move = rest.includes('--move');
		const [dir, ...parts] = rest.filter((a) => a !== '--partial' && a !== '--move');
		if (!dir) fail('original commit needs the dataset folder');
		if (parts.length) await mergeParts(resolve(dir), parts.map((p) => resolve(p)), { move }).catch((error: Error) => fail(`original commit: ${error.message}`));
		const manifest = await commitDataset(resolve(dir), { partial }).catch((error: Error) => fail(`original commit: ${error.message}`));
		out(`Committed the original ${manifest.originalId.slice(0, 12)}'s dataset: ${manifest.routes.length} routes, ${Object.entries(manifest.tables).filter(([, t]) => t.rows).map(([name, t]) => `${t.rows} ${name}`).join(', ')}.\n`);
		return 0;
	}
	if (sub !== 'produce') fail('original takes produce or commit');
	const { values } = parseArgs({
		args: rest,
		options: {
			old: { type: 'string' },
			site: { type: 'string' },
			'original-id': { type: 'string' },
			targets: { type: 'string' },
			'layout-survey': { type: 'string' },
			out: { type: 'string' },
			shard: { type: 'string' },
			block: { type: 'string', multiple: true },
			allow: { type: 'string', multiple: true },
			'journey-budget': { type: 'string' },
			'max-journeys': { type: 'string' },
			'journey-depth': { type: 'string' },
			'server-clock': { type: 'boolean' },
			concurrency: { type: 'string' },
			from: { type: 'string' },
		},
	});
	if (!values.old || !values.site || !values.targets || !values['layout-survey'] || !values.out) fail('original produce needs --old <origin> --site <name> --targets <site targets> --layout-survey <file> --out <dir>');
	const id = values['original-id'] ?? '';
	if (!/^[0-9a-f]{64}$/.test(id)) fail('original produce needs --original-id <the originalId, 64 hex>');
	const shard = values.shard ? /^(\d+)\/(\d+)$/.exec(values.shard) : undefined;
	if (values.shard && !shard) fail('--shard is <index>/<count>, from 0');
	const routes = (JSON.parse(await readFile(resolve(values.targets), 'utf8')) as { routes: string[] }).routes;
	const survey = surveyRows(parseLayoutSurvey(await readFile(resolve(values['layout-survey']), 'utf8'), values['layout-survey']), undefined, []);
	// The recording so far (original-dataset.ts download): only what it lacks at today's producer versions is produced.
	const from = values.from && existsSync(join(resolve(values.from), 'manifest.json')) ? await openOriginal(resolve(values.from)).catch((error: Error) => fail(`--from: ${error.message}`)) : undefined;
	if (from && from.manifest.originalId !== id) fail(`--from is a recording of the original ${from.manifest.originalId.slice(0, 12)}, not ${id.slice(0, 12)}`);
	// The routes the port serves change where exploring follows a stored mode: read from .migrate/switched.json, as check does.
	const options = { oldOrigin: values.old, newOrigin: values.old, switched: (await readSwitched(cwd)).routes.map((r) => r.route), block: { add: values.block ?? [], allow: values.allow ?? [] }, journeys: journeyOptions(values['journey-budget'], values['max-journeys'], values['journey-depth']), ...(values['server-clock'] ? { serverClock: true } : {}) };
	const part = await produceOriginal({
		oldOrigin: values.old,
		site: values.site,
		originalId: id,
		routes,
		conditions: originalConditions(options),
		survey,
		out: resolve(values.out),
		...(shard ? { shard: { index: Number(shard[1]), count: Number(shard[2]) } } : {}),
		...(values.concurrency ? { concurrency: Number(values.concurrency) } : {}),
		...(from ? { from } : {}),
		log: (line) => out(`${line}\n`),
	}).catch((error: Error) => fail(`original produce: ${error.message}`));
	out(`Produced ${part.routes.length} routes into ${values.out} (shard ${part.shard}).\n`);
	return 0;
}

/** `--slices explore|replay|finish --slice-dir <dir> [--slice <i>/<n>]`: one part of a route checked across jobs. */
function sliceOptions(mode: string | undefined, dir: string | undefined, slice: string | undefined, cwd: string): CheckOptions['slicing'] {
	if (mode === undefined && dir === undefined && slice === undefined) return undefined;
	if (mode !== 'explore' && mode !== 'replay' && mode !== 'finish') fail('--slices takes explore, replay or finish');
	if (!dir) fail('--slices needs --slice-dir <dir>, where its parts are written and read');
	const m = /^(\d+)\/(\d+)$/.exec(slice ?? '');
	if (mode === 'replay' && !(m && Number(m[1]) >= 1 && Number(m[1]) <= Number(m[2]))) fail('--slices replay needs --slice <i>/<n>, i from 1 to n');
	if (mode !== 'replay' && slice !== undefined) fail('--slice names the journeys a replay part replays: pass it with --slices replay');
	return { mode, dir: resolve(cwd, dir), ...(mode === 'replay' ? { slice: { at: Number(m![1]), of: Number(m![2]) } } : {}) };
}

/** `check judge`: the report a check's recorded observations give with today's judges, and, with --report, where it differs from the one the check wrote. */
async function judgeCheck(args: readonly string[], cwd: string): Promise<number> {
	const { values, positionals } = parseArgs({ args: [...args], allowPositionals: true, options: { report: { type: 'string' }, out: { type: 'string' }, json: { type: 'boolean' } } });
	const dir = resolve(positionals[0] ?? join(cwd, STATE_DIR, 'observations'));
	const report = await readObservations(dir)
		.then(judgeObserved)
		.catch((error: Error) => fail(`check judge: ${error.message}`));
	if (values.out) out(`Judged report: ${await writeReport(report, resolve(values.out))}\n`);
	if (values.report) {
		const written = JSON.parse(await readFile(resolve(values.report), 'utf8')) as Record<string, unknown>;
		const differences = reportDifferences(written, report);
		if (differences.length) {
			err(`markless-migrate: check judge: ${differences.length} difference${differences.length === 1 ? '' : 's'} between the report judged from ${dir} and ${values.report}:\n${differences.map((d) => `  ${d}\n`).join('')}`);
			return 6;
		}
		out(`check judge: the report judged from ${dir} matches ${values.report}, ${report.routes.length} route results and the run's own fields alike.\n`);
		return 0;
	}
	if (values.json) await writePieces(process.stdout, jsonReportParts(report));
	else if (!values.out) out(summarize(report));
	return report.ok ? 0 : 1;
}

async function main(argv: string[]): Promise<number> {
	const [command, ...rest] = argv;
	const cwd = process.cwd();
	switch (command) {
		case undefined:
		case 'help':
		case '--help':
		case '-h':
			out(USAGE);
			return 0;
		case 'plan':
			return planCommand(rest, cwd, out, fail);
		case 'check': {
			if (rest[0] === 'judge') return judgeCheck(rest.slice(1), cwd);
			const { values } = parseArgs({ args: rest, options: CHECK_OPTIONS });
			const deadline = timeoutOption(values.timeout);
			if (!values.old || !values.new) fail('check needs --old <origin> and --new <origin>');
			const slicing = sliceOptions(values.slices, values['slice-dir'], values.slice, cwd);
			if (slicing && values['continue-dir']) fail('--continue-dir continues whole routes: a sliced route (--slices) is already split into its own parts');
			if (values.only !== undefined && values.only !== 'coverage' && values.only !== 'load' && values.only !== 'embeds' && values.only !== 'probes' && values.only !== 'drawing' && values.only !== 'feel') fail('--only takes coverage (whether every route of the old site exists on the new app), load (page load alone), embeds (the embed step alone), probes (the widget probes alone), drawing (the drawing journey on the page\'s main canvas alone) or feel (how each press feels beside the original, alone)');
			if (values.only === 'probes' && values['no-probes']) fail('--only probes and --no-probes leave nothing to check');
			const coverageOnly = values.only === 'coverage';
			const loadOnly = values.only === 'load';
			const embedsOnly = values.only === 'embeds';
			const probesOnly = values.only === 'probes';
			const feelControls = values['feel-controls'] === undefined ? undefined : Number(values['feel-controls']);
			if (feelControls !== undefined && (!Number.isInteger(feelControls) || feelControls < 1)) fail('--feel-controls must be a whole number above 0');
			if (values['feel-quick'] && values['no-feel']) fail('--feel-quick and --no-feel leave nothing to check');
			// The quick look is one page's presses and nothing else.
			if (values['feel-quick']) values.only ??= 'feel';
			const feelOnly = values.only === 'feel';
			// These two run one browser stage alone, and leave out the same others.
			const drawingOnly = values.only === 'drawing' || feelOnly;
			if (loadOnly && values['no-load']) fail('--only load and --no-load leave nothing to check');
			const enginePass = values['engine-pass'] === undefined ? undefined : behaviourEngines([values['engine-pass']], false)[0];
			if (enginePass && (values.only !== undefined || values['behaviour-engine']?.length || values.slices || values['write-layout-survey'] || values.auth)) fail('--engine-pass is a run of its own: leave out --only, --behaviour-engine, --slices, --write-layout-survey and --auth');
			// A kept result is Chromium's check of the route: an engine's own pass checks every route it is given.
			if (enginePass && values.reuse) fail('--engine-pass checks every route it is given: leave out --reuse');
			const journeys = journeyOptions(values['journey-budget'], values['max-journeys'], values['journey-depth']);
			const timing = timingOptions(values);
			let bypass: ReturnType<typeof bypassOptions> = {};
			try {
				bypass = bypassOptions(values.header, values.cookie);
			} catch (error) {
				fail((error as Error).message);
			}
			const auth = values.auth ? await readAuthFile(values.auth).catch((error: Error) => fail(error.message)) : undefined;
			if (values.data && values.data !== 'record' && values.data !== 'replay') fail('--data must be record or replay');
			const time = values.time ? Date.parse(values.time) : undefined;
			if (time !== undefined && Number.isNaN(time)) fail('--time must be a date, for example 2026-01-15T12:00:00Z');
			const seed = values.seed ? Number(values.seed) : undefined;
			if (seed !== undefined && !Number.isInteger(seed)) fail('--seed must be a whole number');
			const inventory = await readInventory(cwd);
			const planned = inventory ? plannedRoutes(inventory) : undefined;
			if (coverageOnly && !planned?.length) fail('check --only coverage needs .migrate/inventory.json with the old site\'s routes: run plan first');
			let routes = coverageOnly ? [] : values.route?.length ? values.route : planned;
			let auditNamed: string[] | undefined;
			let targets: { endpoints: string[]; unchecked: CheckOptions['unchecked']; redirects: string[] } | undefined;
			if (values.all && !coverageOnly) {
				if (!inventory) fail('check --all needs .migrate/inventory.json: run plan first');
				const all = routeTargets(inventory, await readSamples(join(cwd, STATE_DIR)));
				routes = [...new Set([...(values.route ?? []), ...(planned ?? []).filter((r) => !all.endpoints.includes(r)), ...all.pages, UNKNOWN_PATH])];
				targets = { endpoints: await discoverEndpoints(defaultEnv(values.old), all.pages, all.endpoints), unchecked: all.needsSample, redirects: redirectTargets(all.pages, inventory.source?.redirects) };
			}
			if (values['write-targets']) {
				if (!values.all || !routes) fail('--write-targets writes what --all checks: pass --all');
				await writeFile(resolve(values['write-targets']), `${JSON.stringify({ routes, endpoints: targets?.endpoints ?? [], redirects: targets?.redirects ?? [], unchecked: targets?.unchecked ?? [] }, null, '\t')}\n`);
				out(`Wrote ${values['write-targets']}: ${routes.length} pages, ${targets?.endpoints.length ?? 0} endpoints, ${targets?.redirects.length ?? 0} redirects.\n`);
				return 0;
			}
			if (values.targets) {
				if (values.all || values.route?.length) fail('--targets names the routes itself: leave out --all and --route');
				const file = JSON.parse(await readFile(resolve(values.targets), 'utf8')) as { routes: string[]; endpoints?: string[]; redirects?: string[]; unchecked?: CheckOptions['unchecked']; audit?: string[] };
				routes = file.routes;
				auditNamed = file.audit;
				targets = { endpoints: file.endpoints ?? [], redirects: file.redirects ?? [], unchecked: file.unchecked ?? [] };
			}
			if (!coverageOnly && !routes?.length && !targets?.endpoints.length) fail('no routes: pass --route <path> or run plan first');
			if (values['feel-quick'] && routes) routes = routes.slice(0, 1);
			const partial = !coverageOnly && Boolean(values.route?.length || values.targets || values.changed || loadOnly || embedsOnly || feelOnly);
			let reuse: ReuseSelection | undefined;
			let reuseClosures: Closures | undefined;
			let audit: { seed: string; whole: Map<string, RouteResult>; stages: Set<string> } | undefined;
			if (values.reuse) {
				if (auth || loadOnly || embedsOnly || probesOnly || drawingOnly || coverageOnly) fail('--reuse keeps whole anonymous checks: leave out --auth and --only');
				// What the route is checked with counts too: a result checked without --busy-cpu is not one checked with it.
				const shipped = await shipVersions(cwd);
				const versions = shipped && { ...shipped, options: optionsKey(rest) };
				const closuresFile = resolve(values.closures ?? join(cwd, '.vercel/output/.markless/static/interaction-closures.json'));
				const closures = await readFile(closuresFile, 'utf8').then(readClosures, () => undefined);
				reuseClosures = closures;
				if (!versions) out('--reuse: nothing reused, the port names no Markless packages.\n');
				else if (!closures) out(`--reuse: nothing reused, no closures at ${closuresFile}.\n`);
				else {
					const selected = await selectReusable({ routes: routes ?? [], newOrigin: values.new, oldOrigin: values.old, ...(bypass.headers ? { headers: bypass.headers } : {}), closures, versions, dir: resolve(values.reuse) });
					// The audit: a seeded share of the routes reused whole (and every one the selection that sent them here named) is
					// checked in full and compared with its kept result; a seeded share of the rest is checked again with no stage row.
					// A shard (--targets) is one part of a run: it picks with the run's seed, route by route, so the run audits its share
					// in all and not one route in every shard; and the routes the pipeline's selection named are the run's whole-route picks.
					const part = Boolean(values.targets);
					const seed = values['audit-seed'] ?? (part ? process.env.GITHUB_RUN_ID : undefined) ?? randomUUID().slice(0, 8);
					const named = new Set(auditNamed ?? []);
					const whole = new Set(auditNamed ? selected.reused.map((r) => r.route).filter((r) => named.has(r)) : auditPick(selected.reused.map((r) => r.route), AUDIT_SHARE, seed, part));
					reuse = { ...selected, reused: selected.reused.filter((r) => !whole.has(r.route)), check: [...selected.check, ...[...whole].filter((r) => !selected.check.includes(r))] };
					audit = { seed, whole: new Map(selected.reused.filter((r) => whole.has(r.route)).map((r) => [r.route, r])), stages: new Set(auditPick(selected.check.filter((r) => selected.served.has(r)), AUDIT_SHARE, seed, part)) };
					routes = reuse.check;
					const why = new Map<string, number>();
					for (const reason of reuse.unkeyed.values()) why.set(reason.replace(/^\S+ /, ''), (why.get(reason.replace(/^\S+ /, '')) ?? 0) + 1);
					out(`--reuse: ${reuse.reused.length} route${reuse.reused.length === 1 ? '' : 's'} ship what they shipped when last checked and reuse that result; ${reuse.check.length} to check${reuse.resumed.size ? `, ${reuse.resumed.size} of them finished by a run that stopped before its run-level stages, which are resumed` : ''}${reuse.unkeyed.size ? ` (${reuse.unkeyed.size} with no key: ${[...why].map(([w, n]) => `${n} ${w}`).join('; ')})` : ''}.\n`);
				}
			}
			// A layout survey only loads the original's pages: no page load, slow network or navigation is measured.
			const surveying = Boolean(values['write-layout-survey']);
			const navigation = surveying ? undefined : navigationOptions(values, partial ? planned : undefined);
			const load = surveying ? undefined : loadOptions(values);
			if (!surveying) requireNetworkBrowsers(load, values);
			const concurrency = values.concurrency ? Number(values.concurrency) : undefined;
			if (concurrency !== undefined && (!Number.isInteger(concurrency) || concurrency < 1)) fail('--concurrency must be a whole number of at least 1');
			const site = values['site-targets'] ? (JSON.parse(await readFile(resolve(values['site-targets']), 'utf8')) as { routes: string[] }).routes : undefined;
			if (values['layout-survey'] && values['write-layout-survey']) fail('--layout-survey reads a survey and --write-layout-survey makes one: pass one of them');
			const layoutSurvey = values['layout-survey'] ? parseLayoutSurvey(await readFile(resolve(values['layout-survey']), 'utf8'), values['layout-survey']) : undefined;
			const surveyTo = values['write-layout-survey'] ? resolve(values['write-layout-survey']) : undefined;
			const newDir = resolve(values['new-source'] ?? cwd);
			const commit = await gitHead(newDir);
			if (values.changed) {
				const previous = (await readResults(cwd)) ?? {};
				const picked = await selectChanged([...(routes ?? []), ...(targets?.endpoints ?? []), ...(targets?.redirects ?? [])], previous, (since) => changedSince(newDir, since));
				const keep = new Set(picked.check);
				routes = (routes ?? []).filter((r) => keep.has(r));
				if (targets) targets = { ...targets, endpoints: targets.endpoints.filter((r) => keep.has(r)), redirects: targets.redirects.filter((r) => keep.has(r)) };
				out(`--changed: ${picked.check.length} route${picked.check.length === 1 ? '' : 's'} to check, ${picked.skipped.length} green and unchanged since their last check${picked.skipped.length ? ` (${picked.skipped.join(', ')})` : ''}.\n`);
				if (!picked.check.length) return 0;
			}
			let source: CheckOptions['source'];
			if (values.source) {
				const scanned = await loadSourceFacts(resolve(values.source));
				if (scanned.error) err(`markless-migrate: --source ignored: ${scanned.error}\n`);
				source = scanned.facts;
			}
			const freeze = values['no-freeze'] ? false : { ...(time !== undefined ? { time } : {}), ...(seed !== undefined ? { seed } : {}), ...(values.timezone ? { timezone: values.timezone } : {}), ...(values.locale ? { locale: values.locale } : {}) };
			const observations = new DirObservations(resolve(values.observations ?? join(cwd, STATE_DIR, 'observations')));
			const original = values.original ? await lockForReading(CHECK_READS_ANY).then((lock) => openOriginal(resolve(values.original!), lock)).catch((error: Error) => fail(error.message)) : undefined;
			if (values['original-build'] && !original) fail('--original-build reads with --original');
			const originalBuild = values['original-build'] ? await readFile(resolve(values['original-build']), 'utf8').then((text) => buildFacts(JSON.parse(text)), (error: Error) => fail(`--original-build: ${error.message}`)) : undefined;
			const reuseDir = values.reuse ? resolve(values.reuse) : undefined;
			const auditChecked: string[] = [];
			const auditDiffering: AuditDifference[] = [];
			const auditNoise: AuditDifference[] = [];
			const stages = reuse && reuseDir ? await stageCode() : undefined;
			if (stages?.unreadable) out(`--reuse: no stage row reused, the stages' code could not be read: ${stages.unreadable}.\n`);
			// Each route's stage tally, for the run's reuse account (CLAUDE.md, rule 1): this run's alone.
			const tallies = join(cwd, STATE_DIR, 'stage-reuse.jsonl');
			if (reuse && reuseDir) await rm(tallies, { force: true });
			const stageReuse = reuse && reuseDir && stages && !stages.unreadable ? { dir: reuseDir, code: stages.stages, served: reuse.served, modules: reuse.modules, tallies, ...(reuseClosures ? { closures: reuseClosures } : {}) } : undefined;
			const keptAt = new Date().toISOString();
			const missed = new Set<string>();
			let report = await runCheck({
				observations,
				...(enginePass ? { enginePass } : {}),
				...(reuse && reuseDir ? { resumed: reuse.resumed, onRoute: (r: RouteResult) => keepFinishedRoute(reuseDir, r, reuse!.keys, keptAt, { newOrigin: values.new!, ...(bypass.headers ? { headers: bypass.headers } : {}) }) } : {}),
				...(original ? { original, ...(originalBuild ? { originalBuild } : {}), onDatasetMiss: (route: string) => void missed.add(route) } : {}),
				...(stageReuse ? { stageReuse } : {}),
				...(stageReuse ? { runStageReuse: { dir: reuseDir!, code: await runStageCode(), served: stageReuse.served } } : {}),
				...(audit ? { audit: { ...audit, checked: (route: string, confirmed?: AuditDifference, noise?: AuditDifference) => void (auditChecked.push(route), confirmed && auditDiffering.push(confirmed), noise && auditNoise.push(noise)) } } : {}),
				oldOrigin: values.old,
				newOrigin: values.new,
				routes: routes ?? [],
				locales: inventory?.locales,
				freeze,
				...(values['server-clock'] ? { serverClock: true } : {}),
				block: { add: values.block ?? [], allow: values.allow ?? [] },
				...(values.staging ? { staging: { old: true, new: true } } : {}),
				...(source ? { source } : {}),
				...(values['old-hash-routes'] || inventory?.source?.routing === 'hash' || source?.routing === 'hash' ? { oldRouting: 'hash' as const } : {}),
				...(values.data ? { data: { mode: values.data as 'record' | 'replay', dir: join(cwd, STATE_DIR, DATA_DIR), ...(values['live-window'] ? { liveWindowMs: Number(values['live-window']) * 1000 } : {}) } } : {}),
				...bypass,
				...(values['user-agent'] ? { userAgent: values['user-agent'] } : {}),
				...(auth ? { auth, authStateDir: join(cwd, STATE_DIR, 'auth') } : {}),
				...(targets ? { endpoints: targets.endpoints, unchecked: targets.unchecked, redirects: targets.redirects } : {}),
				...(values.source || values['new-source'] ? { sourceDirs: { ...(values.source ? { old: resolve(values.source) } : {}), ...(values['new-source'] ? { new: resolve(values['new-source']) } : {}) } } : {}),
				accepted: await readAccepted(join(cwd, STATE_DIR, ACCEPTED_FILE)).catch((error: Error) => fail(error.message)),
				automaticOff: rulesOff(await readOverrides(join(cwd, STATE_DIR)).catch((error: Error) => fail(error.message))),
				...(concurrency ? { concurrency } : {}),
				journeys,
				...deadline,
				...(timing ? { responsiveness: timing } : {}),
				...(values['no-motion'] ? {} : { motion: {} }),
				...(values['no-embeds'] ? {} : { embeds: { dir: join(cwd, STATE_DIR, EMBEDS_DIR) } }),
				...(values['no-probes'] ? {} : { probes: {} }),
				...(values['no-probes'] || values['no-control-parity'] ? {} : { controls: values['control-webkit'] ? { webkit: true } : {} }),
				...(values['busy-cpu'] && !probesOnly && !drawingOnly && !loadOnly && !embedsOnly ? { busyCpu: {} } : {}),
				...(values['no-behaviours'] || probesOnly || drawingOnly || loadOnly || embedsOnly || coverageOnly ? {} : { behaviours: true }),
				...(values['no-media'] || probesOnly || drawingOnly || loadOnly || embedsOnly || coverageOnly ? {} : { media: true }),
				...(values['no-shortcuts'] || probesOnly || drawingOnly || loadOnly || embedsOnly || coverageOnly ? {} : { shortcuts: true }),
				...(values['no-long-press'] || probesOnly || drawingOnly || loadOnly || embedsOnly || coverageOnly ? {} : { longPress: true }),
				...(values['no-feel'] || (values.only !== undefined && !feelOnly) ? {} : { feel: { ...(values['feel-quick'] ? { quick: true } : {}), ...(feelControls ? { controls: feelControls } : {}), ...(feelOnly ? { log: (line: string) => void process.stderr.write(`${line}\n`) } : {}) } }),
				...(values['no-reentry'] || probesOnly || drawingOnly || loadOnly || embedsOnly || coverageOnly ? {} : { reentry: true }),
				...(values['no-layer-drag'] || probesOnly || drawingOnly || loadOnly || embedsOnly || coverageOnly ? {} : { layerDrag: true }),
				...(values['no-touch'] || probesOnly || drawingOnly || loadOnly || embedsOnly || coverageOnly ? {} : { touch: touchOptions(values.touch) }),
				...(behaviourEngines(values['behaviour-engine'], values['no-behaviour-engines']).length && !probesOnly && !drawingOnly && !loadOnly && !embedsOnly && !coverageOnly ? { behaviourEngines: behaviourEngines(values['behaviour-engine'], values['no-behaviour-engines']) } : {}),
				...(navigation && !probesOnly && !drawingOnly ? { navigation } : {}),
				...(load && !coverageOnly && !probesOnly && !drawingOnly ? { load } : {}),
				...(loadOnly ? { only: 'load' as const } : embedsOnly ? { only: 'embeds' as const } : probesOnly ? { only: 'probes' as const } : feelOnly ? { only: 'feel' as const } : drawingOnly ? { only: 'drawing' as const } : {}),
				switched: (await readSwitched(cwd)).routes.map((r) => r.route),
				...(inventory && !probesOnly && !drawingOnly && !loadOnly && !embedsOnly ? { inventory: inventoryRoutes(inventory) } : {}),
				...(!values['new-source'] && !values.changed ? {} : { sourceDirs: { ...(values.source ? { old: resolve(values.source) } : {}), new: newDir } }),
				...(partial ? { partial: { total: planned?.length ?? null } } : planned?.length ? { coverage: planned } : {}),
				templates: values['every-dimension'] ? false : { patterns: inventory?.source?.routes.map((r) => r.path) ?? [], ...(site ? { site } : {}) },
				...(values['no-cache'] ? {} : { cacheDir: join(cwd, STATE_DIR, 'cache') }),
				artifactsDir: join(cwd, STATE_DIR),
				progress: { dir: join(cwd, STATE_DIR), resume: Boolean(values.resume) },
				...(layoutSurvey ? { layoutSurvey } : {}),
				...(slicing ? { slicing } : {}),
				...(values['continue-dir'] ? { continueDir: { dir: resolve(cwd, values['continue-dir']) } } : {}),
				...(surveyTo ? { writeLayoutSurvey: (survey: LayoutSurvey) => writeFile(surveyTo, `${JSON.stringify(survey, null, '\t')}\n`) } : {}),
			});
			if (surveyTo) {
				out(`Layout survey: ${surveyTo}\n`);
				return 0;
			}
			if (reuse) {
				const kept = await keepChecked(resolve(values.reuse!), report.routes, reuse.keys, report.startedAt, { newOrigin: values.new, ...(bypass.headers ? { headers: bypass.headers } : {}) });
				out(`--reuse: kept ${kept} result${kept === 1 ? '' : 's'} for later runs.\n`);
				report = { ...report, ok: report.ok && reuse.reused.every((r) => r.ok), routes: [...report.routes, ...reuse.reused] };
				if (audit) {
					const audited: AuditReport = { seed: audit.seed, share: AUDIT_SHARE, checked: auditChecked.sort(), differing: auditDiffering, noise: auditNoise };
					report = { ...report, audit: audited, ok: report.ok && !auditDiffering.length };
					out(auditLines(audited));
				}
				await observations.event({ kind: 'reused', routes: reuse.reused });
			}
			// An engine's own pass is a part of each route's verdict, not the verdict: the route's state stays Chromium's check's.
			if (!enginePass) await recordResults(cwd, report, commit ? { commit } : {});
			if (original) {
				await writeFile(join(cwd, STATE_DIR, DATASET_MISSED), `${JSON.stringify({ routes: [...missed] }, null, '\t')}\n`);
				if (missed.size) out(`--original: the dataset lacked ${missed.size} route${missed.size === 1 ? '' : 's'}, observed live (${DATASET_MISSED}).\n`);
			}
			const path = await writeReport(report, join(cwd, STATE_DIR), await status(cwd));
			const html = join(dirname(path), 'report.html');
			if (values.json) await writePieces(process.stdout, jsonReportParts(report));
			else out(`${summarize(report)}Report: ${path}\nVisual report: ${html}\n`);
			if (values.open) await openFile(html);
			const needSample = report.unchecked?.filter((u) => !u.reason) ?? [];
			if (report.ok && needSample.length && !values['allow-unchecked']) {
				err(`markless-migrate: ${needSample.length} route${needSample.length === 1 ? '' : 's'} not checked for want of a sample value; add them to .migrate/samples.json, or pass --allow-unchecked.\n`);
				return 1;
			}
			if (report.ok) return 0;
			if (report.audit?.differing.length) {
				err(`markless-migrate: the reuse audit found ${report.audit.differing.length} route${report.audit.differing.length === 1 ? '' : 's'} whose two full checks agree with each other and differ from what was reused (${report.audit.differing.map((d) => d.route).join(', ')}); run again with --audit-seed ${report.audit.seed} to repeat it.\n`);
				return 7;
			}
			const red = report.routes.some((r) => !r.ok && !r.infrastructure) || (report.logins ?? []).some((l) => !l.ok) || Boolean(report.coverage?.missing.length) || Boolean(report.coverage?.servedByOld?.length);
			if (report.partial && !red && report.routes.every((r) => r.ok)) {
				err(`markless-migrate: every route this run checked is green, but it was a partial run (${report.partial.total === null ? `${report.partial.checked} routes, no plan` : `${report.partial.checked} of ${report.partial.total} routes`}): not an overall green. Run check without --route to check every route.\n`);
				return 4;
			}
			if (!red) err(`markless-migrate: nothing is red, but ${report.routes.filter((r) => r.infrastructure).length} route check(s) could not be done for an infrastructure failure; check them again.\n`);
			return red ? 1 : 3;
		}
		case 'fix':
		case 'dev': {
			const { values } = parseArgs({ args: rest, options: { verdict: { type: 'boolean' }, 'site-targets': { type: 'string' }, app: { type: 'string' }, route: { type: 'string', multiple: true }, routes: { type: 'string' }, part: { type: 'string' }, old: { type: 'string' }, source: { type: 'string' }, fallthrough: { type: 'string' }, control: { type: 'string' }, widths: { type: 'string' }, full: { type: 'boolean' }, watch: { type: 'boolean' }, build: { type: 'boolean' }, check: { type: 'boolean' }, concurrency: { type: 'string' }, port: { type: 'string' }, probe: { type: 'string' }, 'no-probes': { type: 'boolean' } } });
			const { dev } = await import('./dev/index.ts');
			try {
				return await dev({
					app: resolve(values.app ?? cwd),
					route: values.route ?? [],
					...(values.routes ? { routes: values.routes } : {}),
					...(values.part ? { part: values.part } : {}),
					...(values.old ? { old: values.old } : {}),
					...(values.source ? { source: resolve(values.source) } : {}),
					...(values.fallthrough ? { fallthrough: values.fallthrough } : {}),
					...(values.control ? { control: values.control } : {}),
					...(values.widths ? { widths: values.widths } : {}),
					...(values.probe ? { probe: values.probe } : {}),
					...(values.concurrency ? { concurrency: Number(values.concurrency) } : {}),
					...(values.port ? { port: Number(values.port) } : {}),
					full: values.full === true,
					watch: values.watch === true,
					build: values.build === true,
					check: values.check === true,
					noProbes: values['no-probes'] === true,
					verdict: command === 'fix' || values.verdict === true,
					...(values['site-targets'] ? { siteTargets: values['site-targets'] } : {}),
				});
			} catch (error) {
				fail((error as Error).message);
			}
		}
		case 'status':
			out(summarizeStatus(await status(cwd)));
			return 0;
		case 'replay': {
			const { values } = parseArgs({ args: rest, options: { old: { type: 'string' }, new: { type: 'string' }, route: { type: 'string' }, journey: { type: 'string' }, block: { type: 'string', multiple: true } } });
			if (!values.old || !values.new || !values.route || !values.journey) fail('replay needs --old <origin>, --new <origin>, --route <path> and --journey <text>');
			const browser = await chromium.launch();
			try {
				const result = await replayJourneys(browser, { old: values.old, new: values.new, route: values.route, journey: values.journey, dir: join(cwd, STATE_DIR), ...(values.block?.length ? { block: values.block } : {}) }).catch((error: Error) => fail(error.message));
				if (!result.journeys.length) fail(`no stored journey of ${values.route} has "${values.journey}" in its name`);
				out(`Replayed ${result.journeys.length} journey${result.journeys.length === 1 ? '' : 's'}: ${result.journeys.join('; ')}\n`);
				for (const f of result.failures) out(`  ${f.dimension}: ${f.check}\n    expected: ${f.expected}\n    actual:   ${f.actual}\n`);
				out(result.failures.length ? `${result.failures.length} red\n` : 'none red\n');
				return result.failures.length ? 1 : 0;
			} finally {
				await browser.close();
			}
		}
		case 'parity': {
			const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { route: { type: 'string', multiple: true }, 'new-source': { type: 'string' } } });
			if (positionals.length !== 1) fail('parity needs one library name, as plan lists it (for example parity recharts)');
			const libraries = await readLibraries(join(cwd, STATE_DIR));
			if (!libraries) fail(`no ${join(STATE_DIR, LIBRARIES_FILE)}: run plan --source <old app> first`);
			const result = await writeParity(libraries, positionals[0]!, { newApp: resolve(values['new-source'] ?? cwd), ...(values.route?.length ? { routes: values.route } : {}), journeysDir: join(cwd, STATE_DIR, 'journeys') }).catch((error: Error) => fail(error.message));
			out(summarizeParity(result));
			return 0;
		}
		case 'cli': {
			const { values } = parseArgs({ args: rest, options: { config: { type: 'string' }, case: { type: 'string', multiple: true }, record: { type: 'boolean' }, json: { type: 'boolean' } } });
			const path = resolve(cwd, values.config ?? join(STATE_DIR, CLI_CONFIG));
			const config = await readCliConfig(path).catch((error: Error) => fail(error.message));
			const report = await runCliCheck({ config, base: dirname(path), fixturesDir: join(cwd, STATE_DIR, 'cli-network'), ...(values.case?.length ? { only: values.case } : {}), ...(values.record ? { record: true } : {}) });
			if (values.case?.length && report.cases.length !== values.case.length) fail(`no case named ${values.case.filter((n) => !report.cases.some((c) => c.name === n)).join(', ')} in ${path}`);
			await writeFile(join(cwd, STATE_DIR, CLI_REPORT), `${JSON.stringify(report, null, '\t')}\n`);
			out(values.json ? `${JSON.stringify(report, null, '\t')}\n` : `${summarizeCli(report)}Wrote ${join(cwd, STATE_DIR, CLI_REPORT)}\n`);
			return report.ok ? 0 : 1;
		}
		case 'ledger': {
			const { values } = parseArgs({ args: rest, options: { source: { type: 'string' }, json: { type: 'boolean' } } });
			const source = values.source ? resolve(values.source) : (await readInventory(cwd))?.source?.path;
			if (!source) fail('ledger needs --source <old app source>, or a plan that read it');
			const ledger = await buildLedger({ source, app: cwd });
			const file = await writeLedger(cwd, ledger);
			out(values.json ? `${JSON.stringify(ledger.failures, null, '\t')}\n` : `${summarizeLedger(ledger)}Wrote ${file}\n`);
			return ledger.failures.length ? 1 : 0;
		}
		case 'convert': {
			const { values } = parseArgs({ args: rest, options: { old: { type: 'string' }, source: { type: 'string' }, only: { type: 'string' }, fallthrough: { type: 'string' }, 'page-order-from': { type: 'string' }, 'no-reveal': { type: 'boolean' }, concurrency: { type: 'string' }, 'capture-only': { type: 'boolean' }, reuse: { type: 'boolean' }, ledger: { type: 'string' }, 'record-keys': { type: 'string' }, auth: { type: 'string' }, role: { type: 'string' }, header: { type: 'string', multiple: true }, cookie: { type: 'string', multiple: true }, 'user-agent': { type: 'string' }, block: { type: 'string', multiple: true } } });
			if (values.ledger && !['fail', 'report', 'off'].includes(values.ledger)) fail('--ledger is fail, report or off');
			if (!values.old) fail('convert needs --old <origin>');
			const visitor = await convertVisitor(values.old, values, (await readInventory(cwd))?.source?.routing);
			const recordKeys = values['record-keys'] ? new Map(Object.entries(JSON.parse(await readFile(resolve(values['record-keys']), 'utf8')) as Record<string, string>)) : undefined;
			const only = values.only ? (await readFile(resolve(values.only), 'utf8')).split('\n').map((l) => l.trim()).filter(Boolean) : undefined;
			const report = await convert({ old: values.old, app: cwd, ...(values.source ? { source: resolve(values.source) } : {}), ...(only ? { only } : {}), ...(values.fallthrough ? { fallthrough: values.fallthrough } : {}), ...(values['page-order-from'] ? { pageOrderFrom: values['page-order-from'] } : {}), reveal: !values['no-reveal'], ...(values.concurrency ? { concurrency: Number(values.concurrency) } : {}), ...(values['capture-only'] ? { captureOnly: true } : {}), ...(values.reuse ? { reuse: true } : {}), ...(recordKeys ? { recordKeys } : {}), ...(visitor ? { visitor } : {}), log: (line) => out(`${line}\n`) });
			if (values['capture-only']) {
				// A page whose capture failed keeps no recording: the convert after this records it again, and fails if it fails there.
				for (const f of report.unconverted) out(`not captured ${f.route}: ${f.reason}\n`);
				out(`Captured into ${join(cwd, STATE_DIR, 'convert')}${report.unconverted.length ? ` (${report.unconverted.length} page${report.unconverted.length === 1 ? '' : 's'} not captured)` : ''}\n`);
				return 0;
			}
			out(`${summarizeConvert(report)}Wrote ${join(cwd, STATE_DIR, 'convert', 'report.json')}\n`);
			if (convertFailed(report)) return 1;
			const mode = values.ledger ?? 'fail';
			if (!values.source || mode === 'off') return 0;
			// Two threads after convert: each reads the whole port, and convert's own memory is still held.
			const ledger = await buildLedger({ source: resolve(values.source), app: cwd, workers: 2 });
			out(`${summarizeLedger(ledger)}Wrote ${await writeLedger(cwd, ledger)}\n`);
			return ledger.failures.length && mode === 'fail' ? 1 : 0;
		}
		case 'usage': {
			const { values } = parseArgs({ args: rest, options: { old: { type: 'string' }, built: { type: 'string' }, source: { type: 'string' }, 'new-source': { type: 'string' }, json: { type: 'boolean' }, route: { type: 'string', multiple: true } } });
			const stateDir = join(cwd, STATE_DIR);
			let inventory = await readUsage(stateDir);
			if (values.old || values.built) {
				const planned = await readInventory(cwd);
				const routes = values.route?.length ? values.route : planned ? usagePages(planned) : undefined;
				if (!routes?.length) fail('usage needs the pages to read: run plan first, or pass --route');
				const source = values.source ? resolve(values.source) : planned?.source?.path;
				inventory = await scanUsage({ routes, ...(values.old ? { origin: values.old } : planned ? { origin: planned.origin } : {}), ...(values.built ? { built: resolve(values.built) } : {}), ...(source ? { source } : {}), ...((await readLibraries(stateDir)) ? { libraries: (await readLibraries(stateDir))! } : {}) });
				await writeUsage(inventory, stateDir);
			}
			if (!inventory) fail(`no ${join(STATE_DIR, 'usage.json')}: run plan, or usage --old <origin>`);
			const implemented = await implementations(inventory.behaviours, await readUsageMap(stateDir), resolve(values['new-source'] ?? cwd));
			out(values.json ? `${JSON.stringify({ behaviours: inventory.behaviours.length, implemented, obligations: inventory.obligations.length }, null, '\t')}\n` : summarizeUsage(inventory, implemented, 20));
			return 0;
		}
		case 'embeds': {
			const [what = 'list', ...args] = rest[0]?.startsWith('-') ? ['list', ...rest] : rest;
			const { values, positionals } = parseArgs({ args, allowPositionals: true, options: { old: { type: 'string' }, route: { type: 'string', multiple: true }, embed: { type: 'string', multiple: true }, 'new-source': { type: 'string' }, refresh: { type: 'boolean' }, json: { type: 'boolean' } } });
			const stateDir = join(cwd, STATE_DIR);
			const file = await readEmbeds(stateDir);
			if (!file) fail(`no ${join(STATE_DIR, EMBEDS_FILE)}: run plan (or usage --old <origin>) first`);
			const chosen = file.embeds.filter((e) => (!values.embed?.length || values.embed.includes(e.id)) && (!values.route?.length || e.routes.some((r) => values.route!.includes(r))));
			if (what === 'list') {
				out(values.json ? `${JSON.stringify(chosen, null, '\t')}\n` : embedsByRoute(chosen));
				return 0;
			}
			if (what === 'study') {
				const origin = values.old ?? (await readInventory(cwd))?.origin ?? (await readUsage(stateDir))?.origin;
				if (!origin) fail('embeds study needs the old app: --old <origin>');
				const browser = await chromium.launch();
				try {
					for (const use of chosen.filter((e) => e.form !== 'markup')) {
						const ordinal = file.embeds.filter((e) => e.provider === use.provider && e.routes.includes(use.routes[0]!)).indexOf(use);
						const study = await studyEmbed(browser, defaultEnv(origin, { freeze: DEFAULT_FREEZE }), use, VIEWPORTS, stateDir, Math.max(0, ordinal));
						out(`${use.id}: ${study.found ? `${study.shots.length} pictures, ${study.markup ? 'markup and ' : ''}data${study.activation ? `; a click: ${describeActivation(study.activation)}` : ''}` : study.notes.join('; ')} -> ${join(STATE_DIR, EMBEDS_DIR, use.id, 'study.md')}\n`);
					}
				} finally {
					await browser.close();
				}
				return 0;
			}
			if (what === 'install') {
				const [name] = positionals;
				const adapter = name ? ADAPTERS[name] : undefined;
				if (!adapter) fail(`embeds install needs an adapter: ${Object.keys(ADAPTERS).join(', ')}`);
				const app = resolve(values['new-source'] ?? cwd);
				const result = await installAdapter(adapter, file.embeds.filter((e) => e.adapter === adapter.id && chosen.includes(e)), app, join(stateDir, EMBEDS_DIR), { refresh: Boolean(values.refresh) });
				out(`${result.written.map((f) => `wrote ${f}`).join('\n')}\n${result.kept.map((f) => `kept ${f} (edited; the adapter is shared, so restore it)`).join('\n')}${result.kept.length ? '\n' : ''}${result.usage}\n`);
				return 0;
			}
			fail(`embeds ${what}: use list, study or install`);
		}
		case 'guard': {
			const [what, ...args] = rest;
			if (what === 'build') {
				const { values } = parseArgs({ args, options: { dir: { type: 'string' } } });
				const dir = values.dir ? resolve(values.dir) : await firstDir(cwd, ['.output', '.vercel/output']);
				if (!dir) fail('guard build needs the build output: pass --dir <path> (default .output or .vercel/output)');
				const result = await scanBuild(resolve(cwd, dir));
				out(summarizeBuild(dir, result));
				return result.hits.length ? 1 : 0;
			}
			if (what === 'page') {
				const { values } = parseArgs({ args, options: { old: { type: 'string' }, new: { type: 'string' }, route: { type: 'string', multiple: true }, header: { type: 'string', multiple: true }, cookie: { type: 'string', multiple: true } } });
				if (!values.old || !values.new) fail('guard page needs --old <origin> and --new <origin>');
				const planned = await readInventory(cwd);
				const routes = values.route?.length ? values.route : planned ? usagePages(planned) : undefined;
				if (!routes?.length) fail('no routes: pass --route <path> or run plan first');
				const bypass = bypassOptions(values.header, values.cookie);
				const result = await guardPages({ old: values.old, new: values.new, routes, stateDir: join(cwd, STATE_DIR), allow: await readAllowances(join(cwd, STATE_DIR)).catch((error: Error) => fail(error.message)), ...(bypass.headers ? { headers: bypass.headers } : {}) });
				out(`${result.text}Wrote ${join(STATE_DIR, 'guard.json')}\n`);
				return result.ok ? 0 : 1;
			}
			fail('guard takes build or page');
		}
		case 'upgrade': {
			if (rest[0] === 'accept') {
				const { values, positionals } = parseArgs({ args: rest.slice(1), allowPositionals: true, options: { baseline: { type: 'string' } } });
				if (positionals.length !== 1) fail('upgrade accept needs one suggestion id, as upgrade printed it');
				const file = await acceptUpgrade(join(cwd, STATE_DIR), positionals[0]!, values.baseline).catch((error: Error) => fail(error.message));
				out(`Wrote ${file}: the task for your agent (markless-migrate run, or by hand). Nothing else changed.\n`);
				return 0;
			}
			if (rest[0] === 'record') {
				const { values } = parseArgs({ args: rest.slice(1), options: { new: { type: 'string' }, route: { type: 'string', multiple: true }, scope: { type: 'string', multiple: true }, leave: { type: 'string', multiple: true }, against: { type: 'string' }, budget: { type: 'string' }, parallel: { type: 'string' } } });
				if (!values.new) fail('upgrade record needs --new <origin>, the site to record');
				if (!values.route?.length) fail('upgrade record needs --route <path>');
				if (!values.scope?.length) fail('upgrade record needs --scope <selector>: the regions it may touch (for docs pages, --scope .result --scope figure). Nothing outside them is used.');
				const budget = values.budget === undefined ? undefined : Number(values.budget);
				if (budget !== undefined && !(budget > 0)) fail('--budget takes seconds, more than 0');
				const parallel = values.parallel === undefined ? undefined : Number(values.parallel);
				if (parallel !== undefined && !(Number.isInteger(parallel) && parallel > 0)) fail('--parallel takes a whole number of pages, at least 1');
				const results = await record({ origin: values.new, routes: values.route, scopes: values.scope ?? [], leave: values.leave ?? [], dir: join(cwd, STATE_DIR, RECORD_DIR), ...(values.against ? { against: resolve(values.against) } : {}), ...(budget ? { budgetSeconds: budget } : {}), ...(parallel ? { parallel } : {}), progress: (line) => out(`${line}\n`) });
				for (const { record: r, dir } of results) {
					const flags = r.scopes.flatMap((sc) => [...sc.flags, ...sc.controls.flatMap((c) => c.flags.map((f) => ({ ...f, detail: `"${c.name}" ${f.detail}` })))]);
					out(`\n${profileLine(r)}\n${flags.length ? flags.map((f) => `  ${f.kind}: ${f.detail}`).join('\n') : '  no flags'}\n${r.against ? `  against ${r.against.dir}: ${r.against.differences.length ? r.against.differences.join('; ') : 'no difference'}\n` : ''}Wrote ${join(dir, 'record.md')}\n`);
				}
				return 0;
			}
			const { values } = parseArgs({ args: rest, options: { new: { type: 'string' }, route: { type: 'string', multiple: true }, limit: { type: 'string' }, 'new-source': { type: 'string' }, build: { type: 'string' }, ui: { type: 'string' }, 'no-load': { type: 'boolean' }, 'load-runs': { type: 'string' }, 'load-cpu': { type: 'string' }, 'psi-key': { type: 'string' }, 'psi-runs': { type: 'string' }, 'no-psi': { type: 'boolean' } } });
			if (!values.new) fail('upgrade needs --new <origin>, the migrated site');
			const newSource = resolve(values['new-source'] ?? cwd);
			const inventory = await readInventory(cwd);
			const limit = values.limit ? Number(values.limit) : 6;
			const routes = values.route?.length ? values.route : inventory ? usagePages(inventory).slice(0, limit) : undefined;
			if (!routes?.length) fail('no routes: pass --route <path> or run plan first');
			const buildDir = resolve(newSource, values.build ?? '.output');
			out(`reading what the new app imports (${newSource})\n`);
			const newLibraries = await scanLibraries(newSource, {});
			const uiDir = await findUi(newSource, values.ui ? resolve(values.ui) : undefined);
			const usage = await readUsage(join(cwd, STATE_DIR));
			const oldLibraries = await readLibraries(join(cwd, STATE_DIR));
			const report = await upgrade({ origin: values.new, routes, newSource, buildDir, newLibraries, ...(oldLibraries ? { oldLibraries } : {}), ...(usage ? { usage } : {}), ...(uiDir ? { uiDir } : {}), fonts: loadOptions(values) ?? false, progress: (line) => out(`${line}\n`) });
			const path = await writeUpgrade(report, join(cwd, STATE_DIR));
			out(`\n${summarizeUpgrade(report)}Wrote ${path}\n`);
			return 0;
		}
		case 'recorder':
			out(`Start each Node server (old and new) with the request recorder loaded:\n\n  export NODE_OPTIONS='${recorderEnv().NODE_OPTIONS}'\n\nIt records what the server fetches while rendering each page check loads (fetch: method, URL, body and response; node:http and node:https: method, URL, request body and status), and serves recordings on --data replay. It answers loopback callers only; set MARKLESS_MIGRATE_TOKEN in both the server and check environments to reach a remote server.\nModule: ${RECORDER.pathname}\n`);
			return 0;
		case 'setup':
			return setup(rest);
		case 'mcp': {
			const { serveStdio } = await import('./mcp/server.ts');
			await serveStdio(cwd);
			return -1;
		}
		case 'run':
			return run(rest, cwd);
		case 'accept': {
			if (process.env[AGENT_ENV]) fail('accept is for a person: an agent run by markless-migrate run may not accept a difference');
			const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { reason: { type: 'string' }, by: { type: 'string' } } });
			if (positionals.length !== 1) fail('accept needs one failure id, as printed in [brackets] after a failure');
			if (!values.reason?.trim()) fail('accept needs --reason: why this difference is intended');
			const id = positionals[0]!;
			const results = JSON.parse(await readFile(join(cwd, STATE_DIR, 'results.json'), 'utf8').catch(() => '{}')) as Record<string, RouteState>;
			const measured = await readCoverage(cwd);
			const found = [...Object.values(results), ...(measured ? [{ old: measured.old, new: measured.new, failures: measured.failures }] : [])].flatMap((r) => (r.failures ?? []).filter((f) => f.id === id).map((failure) => ({ failure, r })))[0];
			if (!found) fail(`no failure with id ${id} in ${join(STATE_DIR, 'results.json')}: run check first and copy an id from its output`);
			const path = join(cwd, STATE_DIR, ACCEPTED_FILE);
			const accepted = await readAccepted(path);
			if (accepted.some((a) => a.id === id)) {
				out(`${id} is already accepted.\n`);
				return 0;
			}
			const by = values.by ?? process.env.GIT_AUTHOR_NAME ?? process.env.USER ?? 'unknown';
			const entry = acceptFailure(found.failure, { old: found.r.old, new: found.r.new }, values.reason.trim(), by);
			await writeAccepted(path, [...accepted, entry]);
			out(`Accepted ${entry.route} ${entry.dimension}: ${entry.check} (${entry.reason}). ${path}\n`);
			return 0;
		}
		case 'switch': {
			const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { force: { type: 'boolean' }, reason: { type: 'string' }, by: { type: 'string' } } });
			if (positionals.length !== 1) fail('switch needs one route, for example switch /about/');
			const route = positionals[0]!;
			const force = values.force ? await forceDecision(route, values.reason, values.by) : undefined;
			const outcome = await switchRoute(cwd, route, force ? { force } : {});
			if (!outcome.ok) {
				err(`markless-migrate: ${outcome.reason}\n`);
				return 1;
			}
			out(`${outcome.already ? 'Still switched' : 'Switched'} ${outcome.entry.route} to the new app${outcome.entry.forced ? ` (forced by ${outcome.entry.forced.by}, not proven: ${outcome.entry.forced.reason}; last check ${outcome.entry.checks.join('; ') || 'none'})` : ''}. ${outcome.path}\n`);
			return 0;
		}
		case 'unswitch': {
			const { positionals } = parseArgs({ args: rest, allowPositionals: true, options: {} });
			if (positionals.length !== 1) fail('unswitch needs one route');
			const { removed, path } = await unswitchRoute(cwd, positionals[0]!);
			out(removed ? `${positionals[0]} goes to the old app again. ${path}\n` : `${positionals[0]} was not switched.\n`);
			return 0;
		}
		case 'network': {
			const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { profile: { type: 'string', multiple: true }, browser: { type: 'string', multiple: true }, runs: { type: 'string' }, control: { type: 'string', multiple: true }, concurrency: { type: 'string' }, json: { type: 'string' }, html: { type: 'string' }, timeout: { type: 'string' } } });
			if (!positionals.length) fail('network needs the URLs of the pages to load');
			for (const url of positionals) if (!URL.canParse(url)) fail(`not a URL: ${url}`);
			const profiles = values.profile ?? ['regular-3g'];
			for (const name of profiles) if (!NETWORK_PROFILES[name]) fail(`unknown --profile ${name}: one of ${Object.keys(NETWORK_PROFILES).join(', ')}`);
			const browsers = (values.browser ?? ['chromium']) as NetworkBrowser[];
			for (const name of browsers) if (!NETWORK_BROWSERS.includes(name)) fail(`unknown --browser ${name}: one of ${NETWORK_BROWSERS.join(', ')}`);
			const whole = (flag: string, value: string | undefined) => {
				if (value === undefined) return undefined;
				const n = Number(value);
				if (!Number.isInteger(n) || n < 1) fail(`--${flag} must be a whole number of at least 1`);
				return n;
			};
			const runs = whole('runs', values.runs);
			const concurrency = whole('concurrency', values.concurrency);
			const timeout = whole('timeout', values.timeout);
			const controls = values.control ?? [];
			if (controls.length > 1 && controls.length !== positionals.length) fail('--control takes one selector for all pages, or one per page in order');
			const missing = missingBrowsersError(browsers);
			if (missing) fail(missing);
			const sides = await measureSlowNetwork(positionals, {
				profiles,
				browsers,
				...(runs ? { runs } : {}),
				...(concurrency ? { concurrency } : {}),
				...(timeout ? { timeoutMs: timeout * 1000 } : {}),
				...(controls.length ? { controls: Object.fromEntries(positionals.map((url, i) => [url, controls[controls.length > 1 ? i : 0]!])) } : {}),
				onRun: (label, run) => err(`${label}: ${run.error ?? `answered at ${run.answered} ms`}\n`),
			});
			if (values.json) await writeFile(values.json, `${JSON.stringify(sides, null, '\t')}\n`);
			if (values.html) await writeFile(values.html, networkHtml(sides, shortNames(positionals)));
			out(`${networkTables(sides, shortNames(positionals))}\n`);
			return sides.every((s) => s.cells.every((c) => c.unavailable || c.runs.some((r) => !r.error))) ? 0 : 1;
		}
		case 'waste': {
			const { values, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { profile: { type: 'string' }, control: { type: 'string' }, maps: { type: 'string' }, budget: { type: 'string' }, json: { type: 'string' }, html: { type: 'string' }, timeout: { type: 'string' } } });
			if (!positionals.length) fail('waste needs the URLs of the pages to load');
			for (const url of positionals) if (!URL.canParse(url)) fail(`not a URL: ${url}`);
			if (values.profile && !NETWORK_PROFILES[values.profile]) fail(`unknown --profile ${values.profile}: one of ${Object.keys(NETWORK_PROFILES).join(', ')}`);
			const budget = values.budget === undefined ? undefined : Number(values.budget) * 1000;
			if (budget !== undefined && !(budget > 0)) fail('--budget takes kB of brotli JavaScript, above 0');
			const timeout = values.timeout === undefined ? undefined : Number(values.timeout);
			if (timeout !== undefined && !(timeout > 0)) fail('--timeout takes seconds, above 0');
			const reports: WasteReport[] = [];
			for (const url of positionals) {
				const report = await measureWaste(url, { ...(values.profile ? { profile: values.profile } : {}), ...(values.control ? { control: values.control } : {}), ...(values.maps ? { maps: resolve(cwd, values.maps) } : {}), ...(budget ? { budget } : {}), ...(timeout ? { timeoutMs: timeout * 1000 } : {}) });
				reports.push(report);
				out(`${url}\n${wasteLines(report).map((l) => `  ${l}`).join('\n')}\n`);
			}
			if (values.json) await writeFile(values.json, `${JSON.stringify(reports, null, '\t')}\n`);
			if (values.html) await writeFile(values.html, `<!doctype html><meta charset="utf-8"><title>First-click waste</title><style>body{font:14px system-ui;margin:2em}table{border-collapse:collapse}td,th{border-bottom:1px solid #ddd;padding:4px 8px;text-align:left;vertical-align:top}</style>${reports.map((r) => `<h3>${r.url.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`)}</h3>${wasteHtml(r)}`).join('')}`);
			return reports.every((r) => !r.error) ? 0 : 1;
		}
		case 'proxy': {
			const { values } = parseArgs({ args: rest, options: { old: { type: 'string' }, new: { type: 'string' }, port: { type: 'string' }, host: { type: 'string' }, quiet: { type: 'boolean' } } });
			if (!values.old || !values.new) fail('proxy needs --old <origin> and --new <origin>');
			const port = values.port ? Number(values.port) : 4300;
			if (!Number.isInteger(port) || port < 0) fail('--port must be a whole number');
			const proxy = await startProxy({ old: values.old, new: values.new, port, host: values.host ?? '127.0.0.1', switched: async () => (await readSwitched(cwd)).routes.map((r) => r.route), ...(values.quiet ? {} : { log: (line: string) => out(`${line}\n`) }) });
			const switched = (await readSwitched(cwd)).routes.map((r) => r.route);
			out(`${proxy.origin}\nSwitched to NEW (${values.new}): ${switched.join(', ') || 'none yet'}; everything else from OLD (${values.old}).\n`);
			return -1;
		}
		case 'original':
			return originalCommand(rest, cwd);
		case 'cache':
			return cacheCommand(rest, cwd, out);
		case 'config': {
			const { values } = parseArgs({ args: rest, options: { old: { type: 'string' }, new: { type: 'string' }, vercel: { type: 'string' }, nitro: { type: 'string' }, 'new-build': { type: 'string' }, index: { type: 'string' } } });
			if (!values.old || !values.new) fail('config needs --old <deployment> and --new <deployment>');
			if (values.index) await writeFile(values.index, renderStatusPage(await status(cwd), { old: values.old, new: values.new }));
			const buildDir = values['new-build'] ?? (await firstDir(cwd, ['.output/public', '.vercel/output/static']));
			const switched = (await readSwitched(cwd)).routes.map((r) => r.route);
			for (const route of switched) {
				const lacking = await missingUnder(cwd, route);
				if (lacking) fail(`no front door written: .migrate/switched.json lists ${route}, and ${lacking.replace(/^not switching [^:]+: /, '')}`);
			}
			const inventory = await readInventory(cwd);
			const concrete = switched.filter((r) => !/[:*]/.test(r));
			const built = buildDir ? await buildAssets(resolve(cwd, buildDir)) : [];
			const newAssets = await notServedBy(values.old, [...new Set([...(await pageAssets(values.new, concrete)), ...built])].sort());
			const oldPaths = [...new Set(inventory?.routes.flatMap((r) => r.assets.map((a) => a.url)).filter((u) => u.startsWith('/')) ?? [])].sort();
			const oldAssets = await notServedBy(values.new, oldPaths);
			const input = { old: values.old, new: values.new, switched, newAssets, oldAssets, oldPaths, oldRoutes: [...new Set([...(inventory?.routes.map((r) => r.route) ?? []), ...(inventory?.source?.routes.map((r) => r.path) ?? [])])] };
			const vercel = `${JSON.stringify(vercelConfig(input), null, '\t')}\n`;
			const nitro = nitroSnippet(input);
			if (values.vercel) await writeFile(values.vercel, vercel);
			if (values.nitro) await writeFile(values.nitro, nitro);
			if (!values.vercel && !values.nitro && !values.index) out(`vercel.json:\n${vercel}\nNitro routeRules:\n${nitro}`);
			else out(`Wrote ${[values.vercel, values.nitro, values.index].filter(Boolean).join(' and ')} for ${switched.length} switched route${switched.length === 1 ? '' : 's'}.\n`);
			return 0;
		}
		default:
			err(`Unknown command "${command}".\n\n${USAGE}`);
			return 2;
	}
}

const code = await main(process.argv.slice(2)).catch((error: unknown) => {
	err(`markless-migrate: ${error instanceof Error ? (process.env.MARKLESS_MIGRATE_STACK ? error.stack : error.message) : String(error)}\n`);
	return 1;
});
if (process.argv[2] === 'check' && code >= 0) endWith(code);
else if (code >= 0) process.exitCode = code;
