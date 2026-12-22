# Epic Stack and its Markless port: how fast is a click?

Measures the time from pressing a link to the new page's heading on the screen, for the [Epic Stack](https://github.com/epicweb-dev/epic-stack) demo app and for its port in `examples/epic-stack-markless`, and what that speed costs in requests and bytes.

```bash
./bench.sh full          # everything: builds, measures, writes results/full.md. About 29,000 samples, roughly 40 hours; can be stopped and run again
./bench.sh provisional   # a first look, about three hours
./bench.sh smoke         # does it work, a few minutes
```

Needs git, openssl and Node 24.11 or newer, on macOS or Linux, and the network for the first run. Everything it makes is in `.work/`; outside this folder only the port's source is read. On a Mac someone must be logged in to the desktop.

**The numbers in `results/provisional.md` are provisional**: an unfinished port, a machine with other work on it, and not every combination. Do not quote them.

## What is compared

All are production builds of the same pages, with the same data (`fixtures/seed.db`, made-up users and notes), signed in as the same user, served by one Node process each on the same machine.

| Version | What it is |
| --- | --- |
| Original, as published | Epic Stack at commit `1b0bf397`. **It already loads some links ahead**: its note list and its "notes" links have `prefetch="intent"`. The user cards and the Edit button do not |
| Original, every link `prefetch="intent"` | React Router's own setting on every link: load once the mouse has rested on a link for 100 ms |
| Original, every link `prefetch="viewport"` | The same with `"viewport"`: load every link that is on the screen |
| The same two, "prefetched data kept 10 s" | As above, and the server answers a prefetch with `Cache-Control: private, max-age=10` |
| Port, Markless default prefetch | The port built with `router()`: load on hover, focus or press, and up to six links in view once the page is idle |
| Port, `prefetch: false` | The port built with `router({ prefetch: false })`: nothing is loaded before the click |

The exact changes to the original are in `changes/`.

Why the "kept 10 s" versions exist: Chromium only reuses prefetched data that its server marks as cacheable. Epic Stack does not mark it, so with `prefetch` alone the data is fetched ahead, thrown away, and fetched again at the press (the code of the next page is still loaded ahead). Without these versions React Router's prefetching would look weaker than it is. They have a price of their own: after signing in, the home page fetched ahead while signed out was shown.

"As shipped": when this was written the port's own config said `prefetch: false`. The report names the commit and the setting it found.

## What is done

| Journey | Presses measured |
| --- | --- |
| Switch note (the main one) | From one note to another in the list |
| Ten fast clicks | Ten different notes, one press every 100 ms; the last one is timed |
| Users | Users page to a profile, profile to the notes |
| Edit | A note to its edit page |
| Back and Forward | After two switches; from `history.back()` or `.forward()` |
| First full load | From the start of the navigation, nothing cached |

Presses come as soon as the page appeared, 0.5 s or 3 s later, with and without the mouse resting on the link for 200 ms first. Every sample starts in a new browser context: empty cache, signed-in cookies already set.

## How it is measured

- **Time.** From the browser's own timestamp of the pointer press. The end is when the right heading (the title from the seed, at the right address, visible and not covered) is on the screen. In Chromium that is the time the browser itself reports for that frame (Element Timing, on a tiny mark drawn in the same frame). WebKit and Firefox have no such report: there it is the first task after the frame that painted the heading, which leaves out the last few milliseconds. **Do not compare browsers with each other.**
- **Right page.** Once the network has been silent for half a second: the address, the heading, the note's text and the marked link must all be right.
- **Requests and bytes.** Counted in the proxy: headers before HTTP/2 compresses them, bodies as sent (compressed). "Before" is up to the press and includes the first page. An answer from the browser's cache costs nothing and is not counted.
- **Age of data shown.** From the server's answer that carried it to the paint. Loading ahead shows older data; this is how much older.
- **Script.** Chromium's `ScriptDuration` for the whole journey, first page included. **Layout shift**: all shifts after the press, including those browsers excuse as caused by input.
- **Servers alone.** One request at a time, straight to each server, no browser or proxy. This tells the server's share from the network's.
- **Network.** One proxy (`proxy.mjs`) stands in front of every version and speaks HTTPS and HTTP/2. It delays and limits all of them with the same code, in all browsers: none added; 40 ms round trip; 150 ms and 9 Mbit/s; 400 ms and 400 kbit/s. The two slow ones are measured twice: all files share the line equally, or the files the browser calls urgent go first (`urgent files first`). Real servers do either, and **on a slow line it changes the results more than anything else here**: read both. A new connection costs two extra round trips.
- **Processor.** Chromium's own throttling, 4x.
- **Order.** Each repetition goes through all conditions in a new random order. Within a condition the versions follow each other directly, also in random order. The seed is in the results.
- **Numbers.** Median and 95th percentile, each with a 95% interval (2,000 bootstrap resamples). With 30 to 40 samples the 95th percentile rests on two samples: read its interval, not the number.
- **Same twice?** The original and the port are each also run as a second process, measured as if they were other versions. The report shows the difference, which should be zero.
- **Quiet machine.** Samples are taken in runs of about a minute. Before each one the harness waits until the processor is less than 30% busy and an empty page is drawn at 60 frames a second, for 20 minutes at most. It records both, and says how many runs started without them. Only one measurement can run on a machine.
- **Priority.** On macOS the harness starts itself through launchd as an interactive job. Started from a low-priority terminal, a hidden Chromium drew 10 to 15 frames a second here and every number was wrong by up to 100 ms.

A sample that fails is kept and counted; the report lists each one. Raw samples are in `results/raw/`, and `node report.mjs provisional` makes the report again from them.

## Settings that favour one side

| Setting | Favours |
| --- | --- |
| Sentry is off. The example settings would load it in every page of the original; the port has none | Original |
| "Kept 10 s": Epic Stack does not do this itself | Original |
| The mouse button is released at once. React Router starts at the release, Markless at the press, so a real press of 50 to 100 ms would give the port a head start (`BENCH_HOLD=80` shows it) | Original |
| The original is measured with three sets of settings it does not ship; the port only with its default and with prefetching off | Original |
| Markless keeps what it fetched ahead for 30 s, the "kept" versions for 10 s. No wait here is longer than 3 s | Neither here; Markless on slower visits |
| All twelve notes fit on the screen (1280 x 1100), so `"viewport"` loads them all, while Markless stops at six links | The original in speed, the port in requests |
| The server answers within milliseconds and has nothing else to do. Loading ahead asks it for much more work, which only a busy server would show | Versions that load ahead |
| Where files share the line equally, background loading can slow down what was pressed | Versions that do not load ahead |
| The same on a first load: the original asks for some 25 script files at once, and its stylesheet, which the page waits for, has to share the line with them. With urgent files first most of the port's lead on slow 3G is gone | Port, where files share equally |
| The port was written for this comparison by people who work on Markless | Port |

## What is not compared

- Whether the two apps are the same in every other way. That is the job of `markless-migrate check`; the port was not finished when this was written.
- Other pages, writing data, signing in, phones and touch, real networks (no packet loss, no TCP slow start), a CDN, a busy server, or memory.
- Restoring a whole page from the browser's back/forward cache: Playwright turns it off.
- React Router or Markless in general. This is one app, with one set of data.

## Files

`config.mjs` what is compared and when; `setup.mjs` fetches and builds; `servers.mjs` and `proxy.mjs` serve; `probe.js` runs in the page; `journeys.mjs` the clicks; `run.mjs` measures; `server-time.mjs` the servers alone; `report.mjs` the tables; `interactive.mjs` the priority on macOS. `BENCH_TRACE=1` adds every request to the raw samples.
