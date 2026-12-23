# Speed beside the original: `slow`

Taken 2026-12-23T02:00 to 2026-12-23T02:21 UTC; 60 samples in 13 short runs; order seed 547295374; the mouse button held 80 ms.
Original at `cc38b9983aa2`, port at `c45ec9de3ba4` (Markless 0.25.0 from origin/integration/ready 9ed31dbe8).
Apple M5 Pro, 18 cores, 64 GB, Darwin 27.2.0, Node v24.22.3; Chromium 156.0.8078.4 (Playwright 1.64.1).
Processor of the whole machine just before each run: median 28%, from 22% to 95% busy; during it: median 35%, from 29% to 90%. 11 of 13 runs started under the limit; the others started after the longest wait allowed.

## Network: 400 ms, 400 kbit/s (slow 3G-like)

| What | Original ms | Port ms | Port minus original (95% interval) | First | Requests, original / port | KB, original / port |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| First load: home | 1,520 | 1,524 | 4 (-12 to 12) | no difference | 167 / 117 | 839 / 465 |
| First load: a shelf of 40 products | 1,476 | 1,532 | 56 (52 to 64) | **original** | 132 / 77 | 827 / 421 |
| First load: a product | 1,476 | 1,524 | 48 (4 to 56) | **original** | 125 / 67 | 826 / 410 |
| Category to shelf | 3,871 | 2,687 | -1184 (-1192 to 56) | no difference | 168 / 108 | 1,361 / 756 |
| Shelf to product | 3,955 | 7,714 | 3759 (3731 to 4319) | **original** | 168 / 108 | 1,361 / 756 |
| Search: first letter to first result | 5,375 | 6,260 | 885 (-410 to 977) | no difference | 172 / 73 | 1,038 / 418 |
| Add to cart: press to "Item added" | 3,318 | 6,052 | 2734 (1816 to 2741) | **original** | 145 / 65 | 1,016 / 404 |

Requests and bytes are of the whole visit, everything loaded ahead included.

## Every condition

### Search: first letter to first result, 1 s after the page appeared; network 400 ms, 400 kbit/s (slow 3G-like)

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **5,375** (5,292–6,670) | 6,442 (5,362–6,670) | 5/5 | 50 / 172 | 100 / 1,038 | 35 | 0.000 | 0/5 |
| Markless port | **6,260** (6,235–6,294) | 6,289 (6,256–6,294) | 5/5 | 53 / 73 | 101 / 418 | 7 | 0.000 | 0/5 |

### Category to shelf, 1 s after the page appeared; network 400 ms, 400 kbit/s (slow 3G-like)

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **3,871** (2,631–3,879) | 3,879 (3,870–3,879) | 5/5 | 32 / 168 | 93 / 1,361 | 33 | 0.000 | 5/5 |
| Markless port | **2,687** (2,686–2,698) | 2,697 (2,687–2,698) | 5/5 | 35 / 108 | 89 / 756 | 8 | 0.003 | 5/5 |

### Shelf to product, 1 s after the page appeared; network 400 ms, 400 kbit/s (slow 3G-like)

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **3,955** (3,394–3,975) | 3,974 (3,951–3,975) | 5/5 | 83 / 168 | 381 / 1,361 | 33 | 0.000 | 5/5 |
| Markless port | **7,714** (7,704–7,724) | 7,723 (7,712–7,724) | 5/5 | 94 / 108 | 322 / 756 | 8 | 0.003 | 0/5 |

### Add to cart: press to "Item added", 1 s after the page appeared; network 400 ms, 400 kbit/s (slow 3G-like)

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **3,318** (3,311–4,236) | 4,056 (3,316–4,236) | 5/5 | 50 / 145 | 106 / 1,016 | 65 | 0.000 | 5/5 |
| Markless port | **6,052** (6,040–6,059) | 6,057 (6,050–6,059) | 5/5 | 53 / 65 | 109 / 404 | 7 | 0.009 | 0/5 |

### First load: a product; network 400 ms, 400 kbit/s (slow 3G-like)

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **1,476** (1,472–1,520) | 1,511 (1,475–1,520) | 5/5 | – / 125 | – / 826 | 27 | 0.000 | 0/5 |
| Markless port | **1,524** (1,524–1,528) | 1,528 (1,524–1,528) | 5/5 | – / 67 | – / 410 | 6 | 0.000 | 0/5 |

### First load: home; network 400 ms, 400 kbit/s (slow 3G-like)

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **1,520** (1,516–1,536) | 1,534 (1,519–1,536) | 5/5 | – / 167 | – / 839 | 28 | 0.000 | 0/5 |
| Markless port | **1,524** (1,520–1,528) | 1,528 (1,523–1,528) | 5/5 | – / 117 | – / 465 | 6 | 0.000 | 0/5 |

### First load: a shelf of 40 products; network 400 ms, 400 kbit/s (slow 3G-like)

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **1,476** (1,472–1,476) | 1,476 (1,475–1,476) | 5/5 | – / 132 | – / 827 | 25 | 0.000 | 0/5 |
| Markless port | **1,532** (1,528–1,540) | 1,538 (1,532–1,540) | 5/5 | – / 77 | – / 421 | 6 | 0.000 | 0/5 |

## What went wrong

Nothing: every sample ended on the right page.
