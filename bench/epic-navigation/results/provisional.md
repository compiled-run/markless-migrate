# PROVISIONAL results, not for quoting: `provisional`

> These numbers were taken to try the harness, on a port that is not finished and on a machine doing other work. The numbers to quote come from `./bench.sh full` on the finished port.

Taken 2026-12-22T17:33 to 2026-12-22T21:09 UTC; 3214 samples in 117 short runs; order seed 20261222.
Original at `1b0bf3978554`, port at `3f8bba61acd6` (Markless 0.25.0; that commit's own config says `router({ prefetch: false })`).
Apple M5 Pro, 18 cores, 64 GB, Darwin 27.2.0, Node v24.22.3; chromium 156.0.8078.4, webkit 27.2, firefox 157.0 (Playwright 1.64.1).
Processor of the whole machine just before each run: median 12%, from 2% to 62% busy; during it: median 25%, from 5% to 62%. 109 of 117 runs started under the limit; the others started after the longest wait allowed.

## The one table

Switch note, pressed 0.5 s after the page appeared; network none added; chromium. Time from the press to the new note's heading painted.

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **45** (43–48) | 51 (49–55) | 30/30 | 32 / 32 | 319 / 324 | 41 | 60 ms | 0.002 | 0/30 |
| Original, every link prefetch="intent" | **46** (44–47) | 52 (49–55) | 30/30 | 32 / 32 | 319 / 324 | 40 | 62 ms | 0.002 | 0/30 |
| Original, every link prefetch="viewport" | **46** (45–47) | 52 (49–56) | 30/30 | 55 / 56 | 393 / 401 | 54 | 61 ms | 0.002 | 0/30 |
| Original, every link "intent", prefetched data kept 10 s | **45** (44–46) | 49 (48–54) | 30/30 | 32 / 32 | 320 / 324 | 40 | 59 ms | 0.002 | 0/30 |
| Original, every link "viewport", prefetched data kept 10 s | **44** (42–44) | 50 (47–67) | 30/30 | 54 / 55 | 391 / 399 | 54 | 542 ms | 0.002 | 0/30 |
| Port, Markless default prefetch | **33** (30–35) | 49 (44–52) | 30/30 | 32 / 38 | 474 / 580 | 16 | 58 ms | 0.002 | 0/30 |
| Port, prefetch: false | **42** (34–47) | 51 (49–52) | 30/30 | 19 / 19 | 265 / 280 | 13 | 40 ms | 0.002 | 0/30 |

Loading ahead is paid for in requests and bytes: compare the two middle columns. "Before" counts what had been asked for by the time of the press, including the first page itself.

## Does the harness agree with itself?

The same build, served by a second process and measured as if it were another version. The difference should be about zero; a difference between two versions smaller than the ones here means nothing.

| Condition | Version | First ms | Second ms | Difference (95% interval) | Zero inside the interval |
| --- | ---: | ---: | ---: | ---: | ---: |
| Switch note, 150 ms, 9 Mbit/s (4G-like) | Original, as published | 197 | 199 | 1.4 (-2.5 to 5.9) | yes |
| Switch note, 150 ms, 9 Mbit/s (4G-like) | Port, Markless default prefetch | 274 | 267 | -7.0 (-21.0 to 9.5) | yes |
| Switch note, none added | Original, as published | 45 | 46 | 1.0 (-1.9 to 3.6) | yes |
| Switch note, none added | Port, Markless default prefetch | 33 | 33 | -0.0 (-2.6 to 3.1) | yes |

## The servers alone

No browser, no proxy, one request at a time, signed in; 100 requests each. Milliseconds to the last byte: median (95th percentile), then the compressed size.

| Version | notes page | note switch request | users page | edit page | note page | profile page |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, every link "viewport", prefetched data kept 10 s | 3.1 (3.8), 5.8 KB | 2.0 (2.6), 1.4 KB | 3.1 (4.2), 5.7 KB | 3.8 (4.7), 7.3 KB | 3.4 (4.1), 6.8 KB | 3.0 (3.9), 5.4 KB |
| Original, as published | 3.1 (3.6), 5.8 KB | 2.0 (2.5), 1.4 KB | 3.1 (3.9), 5.7 KB | 3.7 (4.8), 7.3 KB | 3.4 (4.2), 6.8 KB | 2.9 (3.6), 5.4 KB |
| Original, every link prefetch="intent" | 3.0 (3.8), 5.8 KB | 2.0 (2.4), 1.4 KB | 3.0 (4.0), 5.7 KB | 3.7 (4.6), 7.3 KB | 3.4 (4.5), 6.8 KB | 2.9 (3.8), 5.4 KB |
| Original, every link prefetch="viewport" | 3.1 (3.8), 5.8 KB | 2.0 (2.5), 1.4 KB | 3.0 (4.1), 5.7 KB | 3.8 (4.5), 7.3 KB | 3.4 (4.1), 6.8 KB | 2.9 (3.7), 5.4 KB |
| Original, every link "intent", prefetched data kept 10 s | 3.0 (3.9), 5.8 KB | 2.0 (2.5), 1.4 KB | 3.0 (3.9), 5.7 KB | 3.8 (4.5), 7.3 KB | 3.4 (4.9), 6.8 KB | 3.0 (3.8), 5.4 KB |
| Port, Markless default prefetch | 5.3 (6.3), 24.0 KB | 5.3 (6.5), 14.8 KB | 4.8 (5.5), 23.2 KB | 7.0 (8.3), 27.5 KB | 6.3 (7.3), 25.8 KB | 4.9 (5.9), 23.7 KB |
| Port, prefetch: false | 5.4 (6.3), 24.0 KB | 5.3 (6.3), 14.8 KB | 4.8 (5.6), 23.2 KB | 7.0 (8.2), 27.5 KB | 6.2 (7.4), 25.8 KB | 5.0 (6.0), 23.7 KB |

## Every condition

### Switch note, pressed as soon as the page appeared; network none added; chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **44** (42–46) | 63 (49–70) | 30/30 | 31 / 32 | 320 / 325 | 35 | 50 ms | 0.000 | 5/30 |
| Original, every link prefetch="intent" | **46** (45–48) | 65 (50–67) | 30/30 | 31 / 32 | 319 / 324 | 34 | 49 ms | 0.000 | 7/30 |
| Original, every link prefetch="viewport" | **50** (47–56) | 65 (61–84) | 30/30 | 32 / 56 | 319 / 397 | 47 | 55 ms | 0.000 | 3/30 |
| Original, every link "intent", prefetched data kept 10 s | **43** (42–47) | 64 (50–69) | 30/30 | 31 / 32 | 320 / 324 | 35 | 51 ms | 0.000 | 4/30 |
| Original, every link "viewport", prefetched data kept 10 s | **49** (46–54) | 65 (60–81) | 30/30 | 31 / 56 | 320 / 398 | 46 | 56 ms | 0.000 | 10/30 |
| Port, Markless default prefetch | **38** (35–45) | 51 (47–53) | 30/30 | 19 / 32 | 274 / 483 | 12 | 51 ms | 0.002 | 0/30 |
| Port, prefetch: false | **49** (48–50) | 64 (53–71) | 30/30 | 18 / 19 | 259 / 280 | 11 | 43 ms | 0.002 | 0/30 |

### Switch note, pressed as soon as the page appeared, after 200 ms of hovering; network none added; chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **28** (26–32) | 42 (37–44) | 30/30 | 33 / 33 | 325 / 327 | 40 | 46 ms | 0.002 | 0/30 |
| Original, every link prefetch="intent" | **30** (28–34) | 41 (38–44) | 30/30 | 33 / 33 | 323 / 327 | 40 | 47 ms | 0.002 | 0/30 |
| Original, every link prefetch="viewport" | **28** (26–33) | 41 (38–43) | 30/30 | 56 / 56 | 396 / 401 | 52 | 44 ms | 0.002 | 0/30 |
| Original, every link "intent", prefetched data kept 10 s | **28** (26–31) | 36 (32–40) | 30/30 | 32 / 32 | 324 / 324 | 40 | 127 ms | 0.002 | 0/30 |
| Original, every link "viewport", prefetched data kept 10 s | **29** (26–31) | 39 (34–40) | 30/30 | 55 / 55 | 394 / 399 | 53 | 214 ms | 0.002 | 0/30 |
| Port, Markless default prefetch | **31** (29–33) | 40 (36–42) | 30/30 | 32 / 38 | 471 / 580 | 15 | 120 ms | 0.002 | 0/30 |
| Port, prefetch: false | **32** (31–35) | 39 (37–50) | 30/30 | 19 / 19 | 265 / 280 | 12 | 36 ms | 0.002 | 0/30 |

### Switch note, pressed 0.5 s after the page appeared, after 200 ms of hovering; network none added; chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **46** (45–49) | 55 (52–58) | 30/30 | 33 / 33 | 322 / 327 | 46 | 60 ms | 0.002 | 0/30 |
| Original, every link prefetch="intent" | **47** (46–50) | 56 (51–58) | 30/30 | 33 / 33 | 322 / 327 | 47 | 60 ms | 0.002 | 0/30 |
| Original, every link prefetch="viewport" | **45** (43–47) | 53 (48–55) | 30/30 | 55 / 56 | 393 / 401 | 56 | 57 ms | 0.002 | 0/30 |
| Original, every link "intent", prefetched data kept 10 s | **47** (45–48) | 54 (51–54) | 30/30 | 32 / 32 | 320 / 324 | 47 | 160 ms | 0.002 | 0/30 |
| Original, every link "viewport", prefetched data kept 10 s | **44** (42–49) | 52 (51–54) | 30/30 | 54 / 55 | 390 / 399 | 56 | 738 ms | 0.002 | 0/30 |
| Port, Markless default prefetch | **35** (32–37) | 50 (45–51) | 30/30 | 33 / 39 | 483 / 584 | 17 | 242 ms | 0.002 | 0/30 |
| Port, prefetch: false | **46** (41–48) | 54 (51–60) | 30/30 | 19 / 19 | 262 / 280 | 13 | 45 ms | 0.002 | 0/30 |

### Switch note, pressed 3 s after the page appeared; network none added; chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **46** (45–47) | 52 (49–53) | 30/30 | 32 / 32 | 319 / 324 | 39 | 61 ms | 0.002 | 0/30 |
| Original, every link prefetch="intent" | **47** (44–47) | 50 (48–57) | 30/30 | 32 / 32 | 319 / 324 | 40 | 60 ms | 0.002 | 0/30 |
| Original, every link prefetch="viewport" | **46** (45–48) | 50 (49–51) | 30/30 | 55 / 56 | 393 / 401 | 53 | 61 ms | 0.002 | 0/30 |
| Original, every link "intent", prefetched data kept 10 s | **46** (44–48) | 51 (49–52) | 30/30 | 32 / 32 | 320 / 324 | 40 | 62 ms | 0.002 | 0/30 |
| Original, every link "viewport", prefetched data kept 10 s | **48** (45–48) | 51 (49–51) | 30/30 | 54 / 55 | 391 / 399 | 53 | 3.0 s | 0.002 | 0/30 |
| Port, Markless default prefetch | **32** (31–33) | 48 (36–48) | 30/30 | 32 / 38 | 473 / 580 | 16 | 54 ms | 0.002 | 0/30 |
| Port, prefetch: false | **39** (33–47) | 53 (50–59) | 30/30 | 19 / 19 | 264 / 280 | 13 | 42 ms | 0.002 | 0/30 |

### Switch note, pressed 3 s after the page appeared, after 200 ms of hovering; network none added; chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **47** (46–49) | 52 (50–55) | 30/30 | 33 / 33 | 322 / 327 | 46 | 58 ms | 0.002 | 0/30 |
| Original, every link prefetch="intent" | **49** (47–51) | 55 (53–56) | 30/30 | 33 / 33 | 322 / 327 | 47 | 63 ms | 0.002 | 0/30 |
| Original, every link prefetch="viewport" | **46** (44–48) | 54 (50–56) | 30/30 | 55 / 56 | 392 / 401 | 56 | 58 ms | 0.002 | 0/30 |
| Original, every link "intent", prefetched data kept 10 s | **47** (44–49) | 54 (52–55) | 30/30 | 32 / 32 | 320 / 324 | 48 | 161 ms | 0.002 | 0/30 |
| Original, every link "viewport", prefetched data kept 10 s | **47** (45–48) | 51 (50–54) | 30/30 | 54 / 55 | 391 / 399 | 56 | 3.2 s | 0.002 | 0/30 |
| Port, Markless default prefetch | **36** (33–39) | 50 (46–52) | 30/30 | 33 / 39 | 480 / 583 | 17 | 256 ms | 0.002 | 0/30 |
| Port, prefetch: false | **48** (47–50) | 56 (51–59) | 30/30 | 18 / 19 | 262 / 280 | 13 | 45 ms | 0.002 | 0/30 |

### Switch note, pressed 0.5 s after the page appeared; network 40 ms; chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **85** (80–95) | 99 (91–102) | 10/10 | 31 / 32 | 318 / 322 | 39 | 52 ms | 0.006 | 0/10 |
| Original, every link prefetch="intent" | **80** (73–96) | 97 (84–98) | 10/10 | 31 / 32 | 317 / 322 | 39 | 49 ms | 0.006 | 0/10 |
| Original, every link prefetch="viewport" | **81** (78–86) | 93 (83–97) | 10/10 | 53 / 56 | 389 / 400 | 52 | 51 ms | 0.006 | 0/10 |
| Original, every link "intent", prefetched data kept 10 s | **83** (82–92) | 97 (86–98) | 10/10 | 31 / 32 | 317 / 322 | 39 | 52 ms | 0.006 | 0/10 |
| Original, every link "viewport", prefetched data kept 10 s | **45** (41–49) | 51 (47–54) | 10/10 | 53 / 55 | 389 / 397 | 52 | 522 ms | 0.006 | 0/10 |
| Port, Markless default prefetch | **55** (33–80) | 80 (74–81) | 10/10 | 32 / 38 | 463 / 579 | 17 | 220 ms | 0.006 | 0/10 |
| Port, prefetch: false | **131** (128–134) | 135 (133–136) | 10/10 | 18 / 19 | 252 / 278 | 14 | 52 ms | 0.006 | 0/10 |

### Switch note, pressed as soon as the page appeared; network 150 ms, 9 Mbit/s (4G-like); chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **206** (194–214) | 217 (212–217) | 10/10 | 31 / 32 | 275 / 328 | 22 | 126 ms | 0.000 | 10/10 |
| Original, every link prefetch="intent" | **214** (198–218) | 221 (216–222) | 10/10 | 31 / 32 | 266 / 328 | 22 | 137 ms | 0.000 | 10/10 |
| Original, every link prefetch="viewport" | **194** (193–197) | 199 (196–201) | 10/10 | 31 / 76 | 271 / 471 | 33 | 120 ms | 0.000 | 10/10 |
| Original, every link "intent", prefetched data kept 10 s | **202** (200–215) | 218 (210–218) | 10/10 | 31 / 32 | 269 / 328 | 22 | 133 ms | 0.000 | 10/10 |
| Original, every link "viewport", prefetched data kept 10 s | **201** (197–220) | 230 (212–238) | 10/10 | 31 / 76 | 266 / 471 | 33 | 130 ms | 0.000 | 10/10 |
| Port, Markless default prefetch | **302** (298–313) | 328 (308–337) | 10/10 | 17 / 41 | 40 / 680 | 9 | 226 ms | 0.000 | 10/10 |
| Port, prefetch: false | **311** (301–317) | 324 (315–329) | 10/10 | 17 / 27 | 40 / 468 | 5 | 225 ms | 0.000 | 10/10 |

### Switch note, pressed 0.5 s after the page appeared; network 150 ms, 9 Mbit/s (4G-like); chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **197** (194–201) | 215 (208–216) | 30/30 | 32 / 33 | 318 / 325 | 54 | 129 ms | 0.002 | 0/30 |
| Original, every link prefetch="intent" | **199** (196–200) | 213 (207–218) | 30/30 | 32 / 33 | 318 / 325 | 53 | 128 ms | 0.002 | 0/30 |
| Original, every link prefetch="viewport" | **198** (196–200) | 213 (208–218) | 30/30 | 54 / 56 | 389 / 401 | 65 | 133 ms | 0.002 | 0/30 |
| Original, every link "intent", prefetched data kept 10 s | **196** (195–201) | 214 (212–216) | 30/30 | 32 / 33 | 318 / 325 | 53 | 129 ms | 0.002 | 0/30 |
| Original, every link "viewport", prefetched data kept 10 s | **47** (44–48) | 51 (50–53) | 30/30 | 53 / 55 | 389 / 399 | 64 | 423 ms | 0.002 | 0/30 |
| Port, Markless default prefetch | **274** (268–280) | 294 (285–299) | 30/30 | 31 / 38 | 262 / 487 | 22 | 209 ms | 0.002 | 0/30 |
| Port, prefetch: false | **377** (367–383) | 388 (386–389) | 30/30 | 18 / 19 | 252 / 280 | 18 | 140 ms | 0.002 | 0/30 |

### Switch note, pressed 0.5 s after the page appeared, after 200 ms of hovering; network 150 ms, 9 Mbit/s (4G-like); chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **266** (255–273) | 279 (269–279) | 10/10 | 32 / 33 | 318 / 325 | 53 | 120 ms | 0.006 | 0/10 |
| Original, every link prefetch="intent" | **259** (254–267) | 284 (262–287) | 10/10 | 32 / 33 | 318 / 325 | 53 | 114 ms | 0.006 | 0/10 |
| Original, every link prefetch="viewport" | **198** (190–204) | 210 (200–214) | 10/10 | 54 / 56 | 389 / 399 | 63 | 118 ms | 0.006 | 0/10 |
| Original, every link "intent", prefetched data kept 10 s | **111** (89–116) | 118 (114–119) | 10/10 | 32 / 32 | 318 / 322 | 53 | 121 ms | 0.006 | 0/10 |
| Original, every link "viewport", prefetched data kept 10 s | **41** (33–46) | 49 (42–51) | 10/10 | 53 / 55 | 389 / 397 | 64 | 606 ms | 0.006 | 0/10 |
| Port, Markless default prefetch | **152** (145–169) | 169 (161–170) | 10/10 | 32 / 38 | 324 / 566 | 20 | 256 ms | 0.006 | 0/10 |
| Port, prefetch: false | **371** (369–378) | 383 (373–383) | 10/10 | 18 / 19 | 252 / 278 | 17 | 126 ms | 0.006 | 0/10 |

### Switch note, pressed 0.5 s after the page appeared; network 400 ms, 400 kbit/s (slow 3G-like); chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **1,479** (1,260–1,968) | 2,183 (1,499–2,398) | 6/6 | 31 / 35 | 250 / 446 | 38 | 1.2 s | 0.015 | 6/6 |
| Original, every link prefetch="intent" | **1,477** (1,265–2,004) | 2,237 (1,496–2,470) | 6/6 | 31 / 35 | 250 / 445 | 34 | 1.2 s | 0.010 | 6/6 |
| Original, every link prefetch="viewport" | **1,532** (1,252–1,978) | 2,188 (1,533–2,398) | 6/6 | 31 / 57 | 250 / 517 | 54 | 1.3 s | 0.010 | 6/6 |
| Original, every link "intent", prefetched data kept 10 s | **1,479** (1,263–1,950) | 2,164 (1,501–2,378) | 6/6 | 31 / 35 | 250 / 445 | 36 | 1.2 s | 0.010 | 6/6 |
| Original, every link "viewport", prefetched data kept 10 s | **1,459** (1,252–1,939) | 2,160 (1,479–2,380) | 6/6 | 31 / 57 | 250 / 517 | 56 | 1.2 s | 0.015 | 6/6 |
| Port, Markless default prefetch | **3,639** (3,354–3,781) | 3,847 (3,641–3,914) | 6/6 | 17 / 28 | 46 / 471 | 7 | 3.4 s | 0.000 | 6/6 |
| Port, prefetch: false | **3,635** (3,452–3,780) | 3,847 (3,638–3,914) | 6/6 | 17 / 28 | 46 / 471 | 7 | 3.4 s | 0.000 | 6/6 |

### Switch note, pressed 0.5 s after the page appeared; network 150 ms, 9 Mbit/s, urgent files first; chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **198** (190–200) | 203 (199–207) | 10/10 | 31 / 33 | 317 / 323 | 57 | 105 ms | 0.006 | 0/10 |
| Original, every link prefetch="intent" | **196** (193–202) | 216 (199–219) | 10/10 | 31 / 33 | 317 / 323 | 57 | 112 ms | 0.006 | 0/10 |
| Original, every link prefetch="viewport" | **198** (194–202) | 210 (200–215) | 10/10 | 53 / 56 | 388 / 399 | 70 | 116 ms | 0.006 | 0/10 |
| Original, every link "intent", prefetched data kept 10 s | **197** (183–200) | 201 (198–201) | 10/10 | 31 / 33 | 317 / 323 | 58 | 103 ms | 0.006 | 0/10 |
| Original, every link "viewport", prefetched data kept 10 s | **45** (43–47) | 50 (47–51) | 10/10 | 53 / 55 | 388 / 397 | 68 | 245 ms | 0.006 | 0/10 |
| Port, Markless default prefetch | **219** (209–266) | 282 (251–285) | 10/10 | 31 / 38 | 262 / 484 | 20 | 127 ms | 0.006 | 0/10 |
| Port, prefetch: false | **367** (365–383) | 384 (372–384) | 10/10 | 18 / 19 | 252 / 278 | 16 | 112 ms | 0.006 | 0/10 |

### Switch note, pressed 0.5 s after the page appeared; network 400 ms, 400 kbit/s, urgent files first; chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **616** (592–625) | 632 (619–634) | 10/10 | 30 / 53 | 92 / 589 | 40 | 383 ms | 0.001 | 10/10 |
| Original, every link prefetch="intent" | **607** (596–617) | 629 (613–638) | 10/10 | 30 / 53 | 92 / 589 | 38 | 377 ms | 0.005 | 10/10 |
| Original, every link prefetch="viewport" | **617** (602–623) | 638 (620–650) | 10/10 | 30 / 75 | 91 / 661 | 54 | 384 ms | 0.001 | 10/10 |
| Original, every link "intent", prefetched data kept 10 s | **606** (590–626) | 646 (613–647) | 10/10 | 30 / 53 | 92 / 589 | 38 | 375 ms | 0.001 | 10/10 |
| Original, every link "viewport", prefetched data kept 10 s | **602** (598–626) | 643 (614–646) | 10/10 | 30 / 75 | 91 / 661 | 55 | 373 ms | 0.010 | 10/10 |
| Port, Markless default prefetch | **868** (838–875) | 891 (872–895) | 10/10 | 16 / 30 | 45 / 476 | 7 | 632 ms | 0.000 | 10/10 |
| Port, prefetch: false | **874** (870–876) | 878 (874–879) | 10/10 | 16 / 30 | 45 / 476 | 6 | 634 ms | 0.000 | 10/10 |

### Switch note, pressed 0.5 s after the page appeared; network none added; chromium, processor 4x slower

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **63** (61–65) | 69 (64–73) | 10/10 | 31 / 32 | 318 / 322 | 142 | 56 ms | 0.006 | 0/10 |
| Original, every link prefetch="intent" | **63** (60–66) | 74 (64–80) | 10/10 | 31 / 32 | 318 / 322 | 146 | 59 ms | 0.006 | 0/10 |
| Original, every link prefetch="viewport" | **61** (58–69) | 75 (66–78) | 10/10 | 53 / 56 | 390 / 400 | 199 | 61 ms | 0.006 | 0/10 |
| Original, every link "intent", prefetched data kept 10 s | **64** (54–66) | 71 (65–73) | 10/10 | 31 / 32 | 317 / 322 | 146 | 57 ms | 0.006 | 0/10 |
| Original, every link "viewport", prefetched data kept 10 s | **63** (56–72) | 78 (68–79) | 10/10 | 53 / 55 | 389 / 397 | 200 | 455 ms | 0.006 | 0/10 |
| Port, Markless default prefetch | **42** (40–48) | 53 (44–56) | 10/10 | 32 / 38 | 466 / 579 | 56 | 266 ms | 0.006 | 0/10 |
| Port, prefetch: false | **51** (49–55) | 61 (53–64) | 10/10 | 18 / 19 | 260 / 278 | 46 | 39 ms | 0.006 | 0/10 |

### Switch note, pressed 0.5 s after the page appeared; network none added; firefox

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **25** (19–31) | 32 (30–33) | 10/10 | 33 / 33 | 325 / 328 | – | 23 ms | – | 0/10 |
| Original, every link prefetch="intent" | **32** (30–33) | 34 (32–34) | 10/10 | 32 / 33 | 324 / 328 | – | 26 ms | – | 0/10 |
| Original, every link prefetch="viewport" | **21** (18–27) | 33 (23–33) | 10/10 | 54 / 56 | 390 / 398 | – | 504 ms | – | 0/10 |
| Original, every link "intent", prefetched data kept 10 s | **25** (17–31) | 33 (31–34) | 10/10 | 33 / 33 | 324 / 328 | – | 25 ms | – | 0/10 |
| Original, every link "viewport", prefetched data kept 10 s | **31** (19–32) | 33 (31–33) | 10/10 | 54 / 56 | 390 / 398 | – | 504 ms | – | 0/10 |
| Port, Markless default prefetch | **26** (21–32) | 33 (28–33) | 10/10 | 33 / 39 | 472 / 582 | – | 245 ms | – | 0/10 |
| Port, prefetch: false | **33** (32–35) | 36 (34–36) | 10/10 | 19 / 20 | 269 / 285 | – | 22 ms | – | 0/10 |

### Switch note, pressed 0.5 s after the page appeared; network 150 ms, 9 Mbit/s (4G-like); firefox

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **182** (181–186) | 188 (184–188) | 10/10 | 33 / 34 | 324 / 329 | – | 103 ms | – | 0/10 |
| Original, every link prefetch="intent" | **190** (184–198) | 202 (197–204) | 10/10 | 32 / 34 | 323 / 328 | – | 108 ms | – | 0/10 |
| Original, every link prefetch="viewport" | **29** (22–31) | 32 (31–32) | 10/10 | 52 / 56 | 371 / 398 | – | 285 ms | – | 0/10 |
| Original, every link "intent", prefetched data kept 10 s | **184** (182–188) | 195 (186–201) | 10/10 | 32 / 34 | 323 / 328 | – | 105 ms | – | 0/10 |
| Original, every link "viewport", prefetched data kept 10 s | **31** (22–32) | 32 (31–32) | 10/10 | 52 / 56 | 375 / 398 | – | 312 ms | – | 0/10 |
| Port, Markless default prefetch | **199** (195–241) | 282 (199–282) | 10/10 | 20 / 34 | 255 / 487 | – | 114 ms | – | 0/10 |
| Port, prefetch: false | **384** (377–397) | 401 (387–404) | 10/10 | 18 / 20 | 256 / 285 | – | 114 ms | – | 0/10 |

### Switch note, pressed 0.5 s after the page appeared; network none added; webkit

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **32** (29–36) | 37 (33–38) | 10/10 | 32 / 33 | 326 / 330 | – | 25 ms | – | 0/10 |
| Original, every link prefetch="intent" | **34** (27–36) | 38 (35–39) | 10/10 | 32 / 33 | 326 / 330 | – | 25 ms | – | 0/10 |
| Original, every link prefetch="viewport" | **31** (24–35) | 38 (32–38) | 10/10 | 39 / 40 | 351 / 355 | – | 23 ms | – | 0/10 |
| Original, every link "intent", prefetched data kept 10 s | **34** (27–35) | 35 (34–35) | 10/10 | 32 / 33 | 326 / 330 | – | 23 ms | – | 0/10 |
| Original, every link "viewport", prefetched data kept 10 s | **31** (28–34) | 36 (33–37) | 10/10 | 39 / 40 | 351 / 355 | – | 26 ms | – | 0/10 |
| Port, Markless default prefetch | **31** (25–33) | 36 (32–36) | 10/10 | 21 / 34 | 273 / 489 | – | 22 ms | – | 0/10 |
| Port, prefetch: false | **33** (33–34) | 36 (34–37) | 10/10 | 20 / 21 | 270 / 288 | – | 21 ms | – | 0/10 |

### Switch note, pressed 0.5 s after the page appeared; network 150 ms, 9 Mbit/s (4G-like); webkit

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **186** (180–189) | 191 (187–191) | 10/10 | 32 / 33 | 326 / 330 | – | 99 ms | – | 0/10 |
| Original, every link prefetch="intent" | **185** (178–189) | 191 (186–191) | 10/10 | 32 / 33 | 326 / 330 | – | 100 ms | – | 0/10 |
| Original, every link prefetch="viewport" | **185** (183–188) | 191 (187–191) | 10/10 | 39 / 40 | 350 / 355 | – | 102 ms | – | 0/10 |
| Original, every link "intent", prefetched data kept 10 s | **185** (180–187) | 189 (186–190) | 10/10 | 32 / 33 | 326 / 330 | – | 99 ms | – | 0/10 |
| Original, every link "viewport", prefetched data kept 10 s | **187** (182–191) | 198 (189–204) | 10/10 | 39 / 40 | 350 / 355 | – | 102 ms | – | 0/10 |
| Port, Markless default prefetch | **191** (188–193) | 193 (192–193) | 10/10 | 21 / 34 | 256 / 490 | – | 111 ms | – | 0/10 |
| Port, prefetch: false | **526** (492–529) | 531 (529–532) | 10/10 | 19 / 21 | 255 / 288 | – | 111 ms | – | 0/10 |

### Ten fast clicks, last one, pressed 0.5 s after the page appeared; network none added; chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **35** (32–37) | 39 (37–40) | 10/10 | 47 / 47 | 459 / 461 | 89 | 37 ms | 0.007 | 0/10 |
| Original, every link prefetch="intent" | **34** (32–36) | 37 (35–37) | 10/10 | 47 / 47 | 459 / 461 | 90 | 35 ms | 0.007 | 0/10 |
| Original, every link prefetch="viewport" | **34** (29–36) | 38 (35–39) | 10/10 | 87 / 89 | 588 / 597 | 109 | 35 ms | 0.007 | 0/10 |
| Original, every link "intent", prefetched data kept 10 s | **34** (33–36) | 39 (35–40) | 10/10 | 47 / 47 | 459 / 461 | 90 | 33 ms | 0.007 | 0/10 |
| Original, every link "viewport", prefetched data kept 10 s | **34** (33–38) | 43 (35–47) | 10/10 | 69 / 70 | 534 / 537 | 124 | 1.4 s | 0.007 | 0/10 |
| Port, Markless default prefetch | **17** (16–19) | 20 (17–21) | 10/10 | 63 / 65 | 1,009 / 1,043 | 40 | 873 ms | 0.007 | 0/10 |
| Port, prefetch: false | **36** (35–37) | 37 (36–38) | 10/10 | 34 / 34 | 523 / 538 | 33 | 33 ms | 0.007 | 0/10 |

### Ten fast clicks, last one, pressed 0.5 s after the page appeared; network 150 ms, 9 Mbit/s (4G-like); chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **201** (189–215) | 219 (206–221) | 10/10 | 42 / 44 | 344 / 368 | 97 | 123 ms | 0.000 | 0/10 |
| Original, every link prefetch="intent" | **203** (188–215) | 216 (208–217) | 10/10 | 43 / 44 | 345 / 368 | 101 | 123 ms | 0.000 | 0/10 |
| Original, every link prefetch="viewport" | **199** (190–203) | 214 (200–220) | 10/10 | 63 / 66 | 413 / 445 | 106 | 122 ms | 0.000 | 0/10 |
| Original, every link "intent", prefetched data kept 10 s | **189** (183–201) | 207 (195–212) | 10/10 | 42 / 43 | 344 / 368 | 100 | 113 ms | 0.000 | 0/10 |
| Original, every link "viewport", prefetched data kept 10 s | **36** (33–36) | 38 (36–39) | 10/10 | 69 / 70 | 514 / 536 | 129 | 1.3 s | 0.007 | 0/10 |
| Port, Markless default prefetch | **212** (203–215) | 218 (214–219) | 10/10 | 42 / 49 | 509 / 671 | 30 | 131 ms | 0.000 | 0/10 |
| Port, prefetch: false | **217** (208–226) | 232 (220–234) | 10/10 | 28 / 29 | 392 / 444 | 24 | 132 ms | 0.000 | 0/10 |

### Users → profile, pressed 0.5 s after the page appeared; network none added; chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **48** (44–50) | 58 (48–59) | 10/10 | 34 / 40 | 317 / 368 | 48 | 47 ms | 0.000 | 0/10 |
| Original, every link prefetch="intent" | **49** (44–52) | 56 (50–58) | 10/10 | 34 / 40 | 316 / 367 | 49 | 46 ms | 0.000 | 0/10 |
| Original, every link prefetch="viewport" | **45** (42–51) | 56 (49–57) | 10/10 | 44 / 73 | 349 / 468 | 60 | 45 ms | 0.000 | 0/10 |
| Original, every link "intent", prefetched data kept 10 s | **46** (43–52) | 55 (46–57) | 10/10 | 35 / 40 | 317 / 367 | 49 | 41 ms | 0.000 | 0/10 |
| Original, every link "viewport", prefetched data kept 10 s | **47** (43–50) | 50 (48–51) | 10/10 | 43 / 69 | 348 / 458 | 64 | 541 ms | 0.000 | 0/10 |
| Port, Markless default prefetch | **45** (44–47) | 50 (46–52) | 10/10 | 31 / 53 | 390 / 687 | 20 | 45 ms | 0.000 | 0/10 |
| Port, prefetch: false | **58** (51–64) | 70 (61–74) | 10/10 | 21 / 31 | 252 / 367 | 17 | 42 ms | 0.000 | 0/10 |

### Profile → notes, pressed 0.5 s after the page appeared; network none added; chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **32** (31–34) | 37 (33–37) | 10/10 | 40 / 40 | 365 / 368 | 48 | 33 ms | 0.000 | 0/10 |
| Original, every link prefetch="intent" | **31** (30–34) | 37 (32–38) | 10/10 | 40 / 40 | 364 / 367 | 49 | 29 ms | 0.000 | 0/10 |
| Original, every link prefetch="viewport" | **33** (31–35) | 38 (34–39) | 10/10 | 54 / 73 | 411 / 468 | 60 | 35 ms | 0.000 | 0/10 |
| Original, every link "intent", prefetched data kept 10 s | **32** (30–33) | 34 (33–35) | 10/10 | 40 / 40 | 364 / 367 | 49 | 30 ms | 0.000 | 0/10 |
| Original, every link "viewport", prefetched data kept 10 s | **33** (31–34) | 37 (34–39) | 10/10 | 52 / 69 | 406 / 458 | 64 | 549 ms | 0.000 | 0/10 |
| Port, Markless default prefetch | **34** (31–36) | 37 (35–38) | 10/10 | 44 / 53 | 544 / 687 | 20 | 32 ms | 0.000 | 0/10 |
| Port, prefetch: false | **34** (32–38) | 39 (36–39) | 10/10 | 31 / 31 | 353 / 367 | 17 | 28 ms | 0.000 | 0/10 |

### Users → profile, pressed 0.5 s after the page appeared; network 150 ms, 9 Mbit/s (4G-like); chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **365** (361–367) | 369 (366–369) | 10/10 | 35 / 41 | 317 / 368 | 68 | 283 ms | 0.000 | 0/10 |
| Original, every link prefetch="intent" | **298** (291–300) | 306 (299–311) | 10/10 | 34 / 42 | 316 / 371 | 68 | 216 ms | 0.000 | 0/10 |
| Original, every link prefetch="viewport" | **201** (194–213) | 214 (203–215) | 10/10 | 44 / 72 | 349 / 465 | 80 | 123 ms | 0.000 | 0/10 |
| Original, every link "intent", prefetched data kept 10 s | **300** (295–308) | 315 (302–315) | 10/10 | 34 / 42 | 316 / 371 | 70 | 217 ms | 0.000 | 0/10 |
| Original, every link "viewport", prefetched data kept 10 s | **46** (42–48) | 52 (46–55) | 10/10 | 43 / 69 | 348 / 458 | 74 | 420 ms | 0.000 | 0/10 |
| Port, Markless default prefetch | **239** (233–248) | 253 (245–255) | 10/10 | 30 / 53 | 251 / 630 | 28 | 172 ms | 0.000 | 0/10 |
| Port, prefetch: false | **392** (384–401) | 406 (396–406) | 10/10 | 21 / 31 | 244 / 367 | 23 | 142 ms | 0.000 | 0/10 |

### Profile → notes, pressed 0.5 s after the page appeared; network 150 ms, 9 Mbit/s (4G-like); chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **186** (184–188) | 194 (187–197) | 10/10 | 40 / 41 | 363 / 368 | 68 | 107 ms | 0.000 | 0/10 |
| Original, every link prefetch="intent" | **185** (184–188) | 196 (187–202) | 10/10 | 41 / 42 | 365 / 371 | 68 | 108 ms | 0.000 | 0/10 |
| Original, every link prefetch="viewport" | **182** (180–186) | 190 (185–193) | 10/10 | 54 / 72 | 409 / 465 | 80 | 106 ms | 0.000 | 0/10 |
| Original, every link "intent", prefetched data kept 10 s | **185** (184–189) | 197 (186–201) | 10/10 | 41 / 42 | 365 / 371 | 70 | 107 ms | 0.000 | 0/10 |
| Original, every link "viewport", prefetched data kept 10 s | **33** (31–35) | 35 (34–35) | 10/10 | 52 / 69 | 406 / 458 | 74 | 473 ms | 0.000 | 0/10 |
| Port, Markless default prefetch | **185** (182–188) | 196 (185–201) | 10/10 | 44 / 53 | 482 / 630 | 28 | 107 ms | 0.000 | 0/10 |
| Port, prefetch: false | **217** (209–220) | 222 (219–223) | 10/10 | 31 / 31 | 329 / 367 | 23 | 129 ms | 0.000 | 0/10 |

### Open edit page, pressed 0.5 s after the page appeared; network none added; chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **49** (45–56) | 66 (52–72) | 10/10 | 33 / 35 | 323 / 328 | 44 | 49 ms | 0.000 | 0/10 |
| Original, every link prefetch="intent" | **48** (46–57) | 59 (52–60) | 10/10 | 32 / 35 | 320 / 328 | 45 | 46 ms | 0.000 | 0/10 |
| Original, every link prefetch="viewport" | **46** (44–51) | 57 (48–59) | 10/10 | 54 / 55 | 390 / 395 | 54 | 44 ms | 0.000 | 0/10 |
| Original, every link "intent", prefetched data kept 10 s | **50** (47–58) | 63 (54–66) | 10/10 | 33 / 35 | 320 / 328 | 44 | 48 ms | 0.000 | 0/10 |
| Original, every link "viewport", prefetched data kept 10 s | **47** (45–49) | 53 (48–56) | 10/10 | 53 / 54 | 389 / 392 | 56 | 525 ms | 0.000 | 0/10 |
| Port, Markless default prefetch | **49** (46–52) | 58 (49–59) | 10/10 | 33 / 39 | 477 / 589 | 16 | 43 ms | 0.000 | 0/10 |
| Port, prefetch: false | **60** (54–68) | 75 (62–76) | 10/10 | 18 / 23 | 264 / 334 | 13 | 44 ms | 0.000 | 0/10 |

### Open edit page, pressed 0.5 s after the page appeared; network 150 ms, 9 Mbit/s (4G-like); chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **369** (365–377) | 384 (371–385) | 10/10 | 32 / 35 | 319 / 328 | 56 | 286 ms | 0.000 | 0/10 |
| Original, every link prefetch="intent" | **303** (294–315) | 323 (308–326) | 10/10 | 31 / 36 | 318 / 331 | 57 | 219 ms | 0.000 | 0/10 |
| Original, every link prefetch="viewport" | **209** (200–218) | 227 (214–231) | 10/10 | 54 / 55 | 389 / 395 | 67 | 130 ms | 0.000 | 0/10 |
| Original, every link "intent", prefetched data kept 10 s | **303** (300–311) | 320 (304–321) | 10/10 | 32 / 36 | 318 / 331 | 59 | 215 ms | 0.000 | 0/10 |
| Original, every link "viewport", prefetched data kept 10 s | **53** (45–61) | 63 (58–63) | 10/10 | 53 / 54 | 389 / 392 | 64 | 419 ms | 0.000 | 0/10 |
| Port, Markless default prefetch | **305** (286–315) | 318 (307–320) | 10/10 | 33 / 39 | 263 / 496 | 21 | 221 ms | 0.000 | 0/10 |
| Port, prefetch: false | **429** (424–434) | 437 (431–439) | 10/10 | 18 / 23 | 252 / 334 | 17 | 181 ms | 0.000 | 0/10 |

### Back, 0.5 s between steps; network none added; chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **33** (20–41) | 41 (37–42) | 10/10 | 35 / 36 | 346 / 350 | 62 | 27 ms | 0.014 | 0/10 |
| Original, every link prefetch="intent" | **32** (19–34) | 35 (34–36) | 10/10 | 35 / 36 | 345 / 349 | 62 | 28 ms | 0.014 | 0/10 |
| Original, every link prefetch="viewport" | **30** (25–33) | 36 (32–37) | 10/10 | 61 / 66 | 429 / 446 | 80 | 25 ms | 0.014 | 0/10 |
| Original, every link "intent", prefetched data kept 10 s | **33** (27–36) | 38 (34–39) | 10/10 | 35 / 36 | 345 / 350 | 61 | 31 ms | 0.014 | 0/10 |
| Original, every link "viewport", prefetched data kept 10 s | **32** (20–40) | 42 (37–42) | 10/10 | 57 / 57 | 419 / 419 | 81 | 1.6 s | 0.014 | 0/10 |
| Port, Markless default prefetch | **19** (16–32) | 38 (29–38) | 10/10 | 44 / 49 | 676 / 735 | 25 | 504 ms | 0.014 | 0/10 |
| Port, prefetch: false | **18** (17–21) | 37 (19–38) | 10/10 | 21 / 23 | 313 / 322 | 20 | 1.1 s | 0.014 | 0/10 |

### Forward, 0.5 s between steps; network none added; chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **31** (27–33) | 34 (31–34) | 10/10 | 36 / 36 | 349 / 350 | 62 | 26 ms | 0.007 | 0/10 |
| Original, every link prefetch="intent" | **31** (19–33) | 35 (33–36) | 10/10 | 36 / 36 | 348 / 349 | 62 | 26 ms | 0.007 | 0/10 |
| Original, every link prefetch="viewport" | **31** (23–33) | 34 (31–35) | 10/10 | 64 / 66 | 439 / 446 | 80 | 30 ms | 0.007 | 0/10 |
| Original, every link "intent", prefetched data kept 10 s | **31** (23–33) | 35 (32–35) | 10/10 | 36 / 36 | 348 / 350 | 61 | 26 ms | 0.007 | 0/10 |
| Original, every link "viewport", prefetched data kept 10 s | **25** (17–29) | 34 (26–35) | 10/10 | 57 / 57 | 419 / 419 | 81 | 2.1 s | 0.007 | 0/10 |
| Port, Markless default prefetch | **17** (15–19) | 27 (18–34) | 10/10 | 48 / 49 | 715 / 735 | 25 | 509 ms | 0.007 | 0/10 |
| Port, prefetch: false | **19** (16–33) | 34 (22–35) | 10/10 | 22 / 23 | 317 / 322 | 20 | 1.1 s | 0.007 | 0/10 |

### Back, 0.5 s between steps; network 150 ms, 9 Mbit/s (4G-like); chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **182** (181–186) | 193 (184–197) | 10/10 | 37 / 38 | 346 / 352 | 84 | 101 ms | 0.014 | 0/10 |
| Original, every link prefetch="intent" | **183** (182–186) | 194 (184–201) | 10/10 | 37 / 38 | 346 / 351 | 85 | 103 ms | 0.014 | 0/10 |
| Original, every link prefetch="viewport" | **185** (183–189) | 194 (187–196) | 10/10 | 61 / 66 | 428 / 446 | 102 | 103 ms | 0.014 | 0/10 |
| Original, every link "intent", prefetched data kept 10 s | **184** (183–189) | 190 (187–191) | 10/10 | 37 / 38 | 346 / 351 | 86 | 102 ms | 0.014 | 0/10 |
| Original, every link "viewport", prefetched data kept 10 s | **21** (18–33) | 38 (29–39) | 10/10 | 57 / 57 | 419 / 419 | 90 | 1.5 s | 0.014 | 0/10 |
| Port, Markless default prefetch | **22** (16–32) | 36 (28–39) | 10/10 | 46 / 55 | 617 / 738 | 33 | 432 ms | 0.014 | 0/10 |
| Port, prefetch: false | **20** (15–32) | 36 (29–36) | 10/10 | 21 / 23 | 313 / 322 | 27 | 1.4 s | 0.014 | 0/10 |

### Forward, 0.5 s between steps; network 150 ms, 9 Mbit/s (4G-like); chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **183** (181–183) | 185 (183–186) | 10/10 | 38 / 38 | 349 / 352 | 84 | 104 ms | 0.007 | 0/10 |
| Original, every link prefetch="intent" | **183** (179–187) | 189 (185–190) | 10/10 | 38 / 38 | 349 / 351 | 85 | 102 ms | 0.007 | 0/10 |
| Original, every link prefetch="viewport" | **182** (178–191) | 201 (183–203) | 10/10 | 64 / 66 | 438 / 446 | 102 | 102 ms | 0.007 | 0/10 |
| Original, every link "intent", prefetched data kept 10 s | **184** (182–189) | 195 (185–196) | 10/10 | 38 / 38 | 349 / 351 | 86 | 102 ms | 0.007 | 0/10 |
| Original, every link "viewport", prefetched data kept 10 s | **25** (19–31) | 36 (27–37) | 10/10 | 57 / 57 | 419 / 419 | 90 | 2.0 s | 0.007 | 0/10 |
| Port, Markless default prefetch | **16** (14–32) | 36 (25–38) | 10/10 | 52 / 55 | 700 / 738 | 33 | 429 ms | 0.007 | 0/10 |
| Port, prefetch: false | **17** (13–33) | 35 (27–36) | 10/10 | 22 / 23 | 318 / 322 | 27 | 1.2 s | 0.007 | 0/10 |

### First full load; network none added; chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **62** (56–64) | 64 (64–64) | 10/10 | – / 31 | – / 317 | 28 | 62 ms | 0.000 | 0/10 |
| Original, every link prefetch="intent" | **56** (52–60) | 64 (56–64) | 10/10 | – / 31 | – / 317 | 28 | 57 ms | 0.000 | 0/10 |
| Original, every link prefetch="viewport" | **58** (52–64) | 64 (62–64) | 10/10 | – / 53 | – / 389 | 40 | 62 ms | 0.000 | 0/10 |
| Original, every link "intent", prefetched data kept 10 s | **64** (56–66) | 68 (64–68) | 10/10 | – / 31 | – / 317 | 28 | 65 ms | 0.000 | 0/10 |
| Original, every link "viewport", prefetched data kept 10 s | **52** (44–60) | 64 (56–68) | 10/10 | – / 53 | – / 389 | 39 | 57 ms | 0.000 | 0/10 |
| Port, Markless default prefetch | **56** (54–64) | 66 (60–68) | 10/10 | – / 31 | – / 462 | 10 | 58 ms | 0.000 | 0/10 |
| Port, prefetch: false | **60** (56–62) | 64 (60–64) | 10/10 | – / 17 | – / 251 | 9 | 57 ms | 0.000 | 0/10 |

### First full load; network 150 ms, 9 Mbit/s (4G-like); chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **852** (844–856) | 862 (852–864) | 10/10 | – / 31 | – / 317 | 36 | 469 ms | 0.000 | 0/10 |
| Original, every link prefetch="intent" | **856** (844–858) | 864 (856–868) | 10/10 | – / 31 | – / 317 | 37 | 476 ms | 0.000 | 0/10 |
| Original, every link prefetch="viewport" | **854** (848–872) | 874 (863–876) | 10/10 | – / 53 | – / 389 | 52 | 476 ms | 0.000 | 0/10 |
| Original, every link "intent", prefetched data kept 10 s | **854** (844–860) | 870 (856–872) | 10/10 | – / 31 | – / 317 | 36 | 474 ms | 0.000 | 0/10 |
| Original, every link "viewport", prefetched data kept 10 s | **856** (852–860) | 866 (856–868) | 10/10 | – / 53 | – / 389 | 50 | 478 ms | 0.000 | 0/10 |
| Port, Markless default prefetch | **534** (522–536) | 538 (536–540) | 10/10 | – / 31 | – / 462 | 18 | 146 ms | 0.000 | 0/10 |
| Port, prefetch: false | **532** (524–540) | 540 (536–540) | 10/10 | – / 17 | – / 251 | 14 | 146 ms | 0.000 | 0/10 |

### First full load; network 400 ms, 400 kbit/s (slow 3G-like); chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **5,654** (5,652–5,668) | 5,670 (5,655–5,672) | 6/6 | – / 31 | – / 319 | 43 | 4.6 s | 0.000 | 0/6 |
| Original, every link prefetch="intent" | **5,656** (5,644–5,668) | 5,670 (5,656–5,672) | 6/6 | – / 31 | – / 319 | 44 | 4.6 s | 0.000 | 0/6 |
| Original, every link prefetch="viewport" | **5,656** (5,644–5,660) | 5,660 (5,656–5,660) | 6/6 | – / 53 | – / 390 | 54 | 4.6 s | 0.000 | 0/6 |
| Original, every link "intent", prefetched data kept 10 s | **5,656** (5,640–5,672) | 5,674 (5,662–5,676) | 6/6 | – / 31 | – / 319 | 46 | 4.6 s | 0.000 | 0/6 |
| Original, every link "viewport", prefetched data kept 10 s | **5,654** (5,638–5,662) | 5,665 (5,655–5,668) | 6/6 | – / 53 | – / 390 | 57 | 4.6 s | 0.000 | 0/6 |
| Port, Markless default prefetch | **1,620** (1,610–1,624) | 1,624 (1,620–1,624) | 6/6 | – / 17 | – / 253 | 14 | 587 ms | 0.000 | 0/6 |
| Port, prefetch: false | **1,624** (1,620–1,630) | 1,631 (1,624–1,632) | 6/6 | – / 17 | – / 253 | 15 | 592 ms | 0.000 | 0/6 |

### First full load; network 150 ms, 9 Mbit/s, urgent files first; chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **694** (688–700) | 702 (698–704) | 10/10 | – / 31 | – / 317 | 38 | 310 ms | 0.000 | 0/10 |
| Original, every link prefetch="intent" | **692** (686–700) | 704 (696–708) | 10/10 | – / 31 | – / 317 | 40 | 309 ms | 0.000 | 0/10 |
| Original, every link prefetch="viewport" | **694** (686–700) | 708 (696–712) | 10/10 | – / 53 | – / 388 | 56 | 311 ms | 0.000 | 0/10 |
| Original, every link "intent", prefetched data kept 10 s | **686** (682–700) | 706 (696–708) | 10/10 | – / 31 | – / 317 | 39 | 304 ms | 0.000 | 0/10 |
| Original, every link "viewport", prefetched data kept 10 s | **688** (684–700) | 711 (692–716) | 10/10 | – / 53 | – / 388 | 52 | 305 ms | 0.000 | 0/10 |
| Port, Markless default prefetch | **532** (520–544) | 551 (539–556) | 10/10 | – / 31 | – / 463 | 17 | 144 ms | 0.000 | 0/10 |
| Port, prefetch: false | **526** (516–536) | 536 (532–536) | 10/10 | – / 17 | – / 251 | 13 | 132 ms | 0.000 | 0/10 |

### First full load; network 400 ms, 400 kbit/s, urgent files first; chromium

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Age of data shown | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original, as published | **2,406** (2,392–2,418) | 2,422 (2,412–2,424) | 10/10 | – / 31 | – / 317 | 43 | 1.4 s | 0.000 | 0/10 |
| Original, every link prefetch="intent" | **2,412** (2,404–2,416) | 2,424 (2,412–2,428) | 10/10 | – / 31 | – / 317 | 44 | 1.4 s | 0.000 | 0/10 |
| Original, every link prefetch="viewport" | **2,396** (2,388–2,416) | 2,418 (2,404–2,420) | 10/10 | – / 53 | – / 388 | 60 | 1.4 s | 0.000 | 0/10 |
| Original, every link "intent", prefetched data kept 10 s | **2,406** (2,394–2,416) | 2,418 (2,412–2,420) | 10/10 | – / 31 | – / 317 | 43 | 1.4 s | 0.000 | 0/10 |
| Original, every link "viewport", prefetched data kept 10 s | **2,402** (2,392–2,410) | 2,416 (2,408–2,416) | 10/10 | – / 53 | – / 388 | 62 | 1.4 s | 0.000 | 0/10 |
| Port, Markless default prefetch | **1,620** (1,616–1,624) | 1,631 (1,622–1,636) | 10/10 | – / 17 | – / 251 | 15 | 585 ms | 0.000 | 0/10 |
| Port, prefetch: false | **1,618** (1,616–1,626) | 1,634 (1,620–1,636) | 10/10 | – / 17 | – / 251 | 15 | 585 ms | 0.000 | 0/10 |

## What went wrong

Nothing: every sample ended on the right page.
