# Speed beside the original: `slow-urgent`

Taken 2026-12-23T02:24 to 2026-12-23T02:37 UTC; 30 samples in 8 short runs; order seed 548753324; the mouse button held 80 ms.
Original at `cc38b9983aa2`, port at `c45ec9de3ba4` (Markless 0.25.0 from origin/integration/ready 9ed31dbe8).
Apple M5 Pro, 18 cores, 64 GB, Darwin 27.2.0, Node v24.22.3; Chromium 156.0.8078.4 (Playwright 1.64.1).
Processor of the whole machine just before each run: median 28%, from 24% to 99% busy; during it: median 45%, from 32% to 74%. 6 of 8 runs started under the limit; the others started after the longest wait allowed.

## Network: 400 ms, 400 kbit/s, urgent files first

| What | Original ms | Port ms | Port minus original (95% interval) | First | Requests, original / port | KB, original / port |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Category to shelf | 811 | 917 | 106 (77 to 168) | **original** | 204 / 158 | 1,078 / 1,051 |
| Shelf to product | 751 | 932 | 181 (56 to 199) | **original** | 204 / 158 | 1,078 / 1,051 |
| Search: first letter to first result | 4,884 | 5,956 | 1073 (-730 to 1299) | no difference | 164 / 73 | 1,017 / 418 |
| Add to cart: press to "Item added" | 904 | 5,830 | 4926 (4863 to 5095) | **original** | 154 / 65 | 965 / 404 |

Requests and bytes are of the whole visit, everything loaded ahead included.

## Every condition

### Search: first letter to first result, 1 s after the page appeared; network 400 ms, 400 kbit/s, urgent files first

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **4,884** (4,870–6,686) | 6,330 (4,881–6,686) | 5/5 | 50 / 164 | 99 / 1,017 | 37 | 0.000 | 0/5 |
| Markless port | **5,956** (5,927–6,182) | 6,139 (5,952–6,182) | 5/5 | 53 / 73 | 102 / 418 | 13 | 0.000 | 0/5 |

### Add to cart: press to "Item added", 1 s after the page appeared; network 400 ms, 400 kbit/s, urgent files first

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **904** (880–944) | 941 (902–944) | 5/5 | 50 / 154 | 109 / 965 | 25 | 0.000 | 5/5 |
| Markless port | **5,830** (5,779–5,999) | 5,970 (5,825–5,999) | 5/5 | 53 / 65 | 111 / 404 | 14 | 0.009 | 0/5 |

### Category to shelf, 1 s after the page appeared; network 400 ms, 400 kbit/s, urgent files first

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **811** (749–832) | 829 (810–832) | 5/5 | 32 / 204 | 91 / 1,078 | 25 | 0.000 | 5/5 |
| Markless port | **917** (895–919) | 919 (915–919) | 5/5 | 35 / 158 | 88 / 1,051 | 4 | 0.000 | 5/5 |

### Shelf to product, 1 s after the page appeared; network 400 ms, 400 kbit/s, urgent files first

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **751** (744–876) | 853 (750–876) | 5/5 | 85 / 204 | 233 / 1,078 | 25 | 0.000 | 5/5 |
| Markless port | **932** (927–950) | 948 (932–950) | 5/5 | 93 / 158 | 234 / 1,051 | 4 | 0.000 | 5/5 |

## What went wrong

Nothing: every sample ended on the right page.
