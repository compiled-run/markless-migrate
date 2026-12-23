# Speed beside the original: `full`

Taken 2026-12-23T00:57 to 2026-12-23T01:58 UTC; 576 samples in 35 short runs; order seed 543313458; the mouse button held 80 ms.
Original at `cc38b9983aa2`, port at `c45ec9de3ba4` (Markless 0.25.0 from origin/integration/ready 9ed31dbe8).
Apple M5 Pro, 18 cores, 64 GB, Darwin 27.2.0, Node v24.22.3; Chromium 156.0.8078.4 (Playwright 1.64.1).
Processor of the whole machine just before each run: median 30%, from 22% to 89% busy; during it: median 45%, from 30% to 91%. 18 of 35 runs started under the limit; the others started after the longest wait allowed.

## Network: none added

| What | Original ms | Port ms | Port minus original (95% interval) | First | Requests, original / port | KB, original / port |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| First load: home | 46 | 58 | 12 (4 to 20) | **original** | 337 / 173 | 1,498 / 1,100 |
| First load: a shelf of 40 products | 52 | 56 | 4 (0 to 14) | no difference | 232 / 114 | 1,389 / 956 |
| First load: a shelf of 40 products, processor 4x slower | 136 | 122 | -14 (-56 to 12) | no difference | 232 / 114 | 1,399 / 956 |
| First load: a product | 52 | 52 | 0 (-8 to 12) | no difference | 196 / 97 | 1,128 / 813 |
| Category to shelf | 29 | 19 | -9 (-14 to 3) | no difference | 323 / 155 | 2,123 / 1,368 |
| Category to shelf, pressed at once | 58 | 39 | -19 (-30 to 21) | no difference | 250 / 139 | 1,274 / 1,014 |
| Category to shelf, processor 4x slower | 75 | 69 | -6 (-29 to 21) | no difference | 323 / 155 | 2,118 / 1,368 |
| Shelf to product | 22 | 24 | 2 (-5 to 4) | no difference | 323 / 155 | 2,123 / 1,368 |
| Shelf to product, pressed at once | 35 | 38 | 3 (-2 to 5) | no difference | 250 / 139 | 1,274 / 1,014 |
| Shelf to product, processor 4x slower | 46 | 71 | 25 (18 to 45) | **original** | 323 / 155 | 2,118 / 1,368 |
| Search: first letter to first result | 30 | 34 | 4 (-0 to 24) | no difference | 222 / 103 | 1,343 / 821 |
| Add to cart: press to "Item added" | 115 | 116 | 2 (-6 to 9) | no difference | 251 / 100 | 1,392 / 835 |
| Add to cart: press to the count in the header | 111 | 117 | 6 (-1 to 8) | no difference | 251 / 100 | 1,392 / 835 |
| Product to order, one thing in the cart | 24 | 40 | 17 (-1 to 23) | no difference | 201 / 104 | 1,205 / 875 |

## Network: 150 ms, 9 Mbit/s (4G-like)

| What | Original ms | Port ms | Port minus original (95% interval) | First | Requests, original / port | KB, original / port |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| First load: home | 588 | 588 | 0 (-8 to 76) | no difference | 388 / 173 | 1,558 / 1,100 |
| First load: a shelf of 40 products | 514 | 584 | 70 (-8 to 86) | no difference | 261 / 114 | 1,428 / 956 |
| First load: a product | 592 | 588 | -4 (-10 to 44) | no difference | 219 / 97 | 1,160 / 813 |
| Category to shelf | 336 | 38 | -298 (-305 to -278) | port | 330 / 152 | 1,952 / 1,272 |
| Category to shelf, pressed at once | 315 | 409 | 94 (14 to 99) | **original** | 252 / 131 | 1,470 / 1,108 |
| Shelf to product | 140 | 21 | -119 (-252 to -108) | port | 330 / 152 | 1,952 / 1,272 |
| Shelf to product, pressed at once | 303 | 316 | 13 (-68 to 30) | no difference | 252 / 131 | 1,470 / 1,108 |
| Search: first letter to first result | 167 | 176 | 8 (-0 to 18) | no difference | 253 / 103 | 1,387 / 821 |
| Add to cart: press to "Item added" | 266 | 264 | -2 (-6 to 3) | no difference | 221 / 100 | 1,209 / 834 |
| Add to cart: press to the count in the header | 270 | 262 | -8 (-11 to -0) | port | 221 / 100 | 1,211 / 815 |
| Product to order, one thing in the cart | 136 | 193 | 57 (-50 to 141) | no difference | 200 / 99 | 1,080 / 803 |

## Network: 150 ms, 9 Mbit/s, urgent files first

| What | Original ms | Port ms | Port minus original (95% interval) | First | Requests, original / port | KB, original / port |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| First load: home | 592 | 588 | -4 (-8 to 2) | no difference | 388 / 173 | 1,558 / 1,100 |
| First load: a shelf of 40 products | 508 | 590 | 82 (38 to 104) | **original** | 261 / 114 | 1,430 / 956 |
| First load: a product | 554 | 588 | 34 (-8 to 82) | no difference | 219 / 97 | 1,162 / 813 |
| Category to shelf | 331 | 32 | -299 (-314 to -279) | port | 329 / 151 | 1,948 / 1,271 |
| Shelf to product | 271 | 21 | -250 (-315 to -148) | port | 329 / 151 | 1,948 / 1,271 |
| Search: first letter to first result | 168 | 165 | -4 (-8 to 2) | no difference | 253 / 103 | 1,386 / 821 |
| Add to cart: press to "Item added" | 265 | 260 | -5 (-10 to 7) | no difference | 219 / 100 | 1,208 / 835 |

Requests and bytes are of the whole visit, everything loaded ahead included.

## Does the harness agree with itself?

The same build, served by a second process and measured as if it were another version. The difference should be about zero; a difference between two versions smaller than the ones here means nothing.

| Condition | Version | First ms | Second ms | Difference (95% interval) | Zero inside the interval |
| --- | ---: | ---: | ---: | ---: | ---: |
| Category to shelf, none added | Original | 29 | 32 | 2.9 (-4.0 to 7.3) | yes |
| Category to shelf, none added | Markless port | 19 | 34 | 15.1 (-1.8 to 22.4) | yes |
| Shelf to product, none added | Original | 22 | 23 | 0.5 (-7.0 to 4.6) | yes |
| Shelf to product, none added | Markless port | 24 | 24 | 0.3 (-3.6 to 5.3) | yes |
| Category to shelf, 150 ms, 9 Mbit/s (4G-like) | Original | 336 | 337 | 0.5 (-51.9 to 9.3) | yes |
| Category to shelf, 150 ms, 9 Mbit/s (4G-like) | Markless port | 38 | 38 | -0.3 (-26.4 to 8.8) | yes |
| Shelf to product, 150 ms, 9 Mbit/s (4G-like) | Original | 140 | 191 | 50.3 (-95.3 to 164.4) | yes |
| Shelf to product, 150 ms, 9 Mbit/s (4G-like) | Markless port | 21 | 22 | 0.9 (-8.1 to 7.8) | yes |

## Every condition

### Category to shelf, 1 s after the page appeared; network 150 ms, 9 Mbit/s, urgent files first

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **331** (326–343) | 348 (331–354) | 6/6 | 79 / 329 | 816 / 1,948 | 265 | 0.000 | 0/6 |
| Markless port | **32** (21–52) | 57 (33–63) | 6/6 | 108 / 151 | 741 / 1,271 | 22 | 0.004 | 0/6 |

### Shelf to product, 1 s after the page appeared; network 150 ms, 9 Mbit/s, urgent files first

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **271** (169–333) | 333 (298–333) | 6/6 | 211 / 329 | 1,501 / 1,948 | 265 | 0.000 | 0/6 |
| Markless port | **21** (16–28) | 29 (22–29) | 6/6 | 151 / 151 | 1,271 / 1,271 | 22 | 0.004 | 0/6 |

### First load: a product; network 150 ms, 9 Mbit/s, urgent files first

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **554** (506–594) | 595 (571–596) | 6/6 | – / 219 | – / 1,162 | 39 | 0.000 | 0/6 |
| Markless port | **588** (582–596) | 600 (588–604) | 6/6 | – / 97 | – / 813 | 10 | 0.000 | 0/6 |

### Product to order, one thing in the cart, 1 s after the page appeared; network none added

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **24** (18–30) | 38 (28–39) | 12/12 | 196 / 201 | 1,150 / 1,205 | 39 | 0.000 | 0/12 |
| Markless port | **40** (24–43) | 46 (42–48) | 12/12 | 101 / 104 | 842 / 875 | 14 | 0.000 | 0/12 |

### First load: a product; network none added

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **52** (46–60) | 72 (58–72) | 12/12 | – / 196 | – / 1,128 | 33 | 0.000 | 0/12 |
| Markless port | **52** (48–60) | 68 (58–72) | 12/12 | – / 97 | – / 813 | 9 | 0.000 | 0/12 |

### Category to shelf, 1 s after the page appeared; network none added

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **29** (27–33) | 39 (31–42) | 12/12 | 207 / 323 | 1,336 / 2,123 | 52 | 0.000 | 0/12 |
| Markless port | **19** (18–32) | 41 (27–46) | 12/12 | 122 / 155 | 1,012 / 1,368 | 20 | 0.004 | 0/12 |

### Shelf to product, 1 s after the page appeared; network none added

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **22** (20–27) | 30 (26–33) | 12/12 | 322 / 323 | 2,096 / 2,123 | 52 | 0.000 | 0/12 |
| Markless port | **24** (20–25) | 29 (24–30) | 12/12 | 155 / 155 | 1,367 / 1,368 | 20 | 0.004 | 0/12 |

### Category to shelf, as soon as the page appeared, the mouse not resting there first; network 150 ms, 9 Mbit/s (4G-like)

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **315** (312–395) | 416 (357–424) | 12/12 | 32 / 252 | 46 / 1,470 | 39 | 0.000 | 12/12 |
| Markless port | **409** (407–413) | 427 (412–433) | 12/12 | 33 / 131 | 40 / 1,108 | 13 | 0.004 | 12/12 |

### Shelf to product, as soon as the page appeared, the mouse not resting there first; network 150 ms, 9 Mbit/s (4G-like)

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **303** (288–383) | 399 (378–400) | 12/12 | 77 / 252 | 401 / 1,470 | 39 | 0.000 | 12/12 |
| Markless port | **316** (308–321) | 327 (320–327) | 12/12 | 83 / 131 | 369 / 1,108 | 13 | 0.004 | 0/12 |

### First load: home; network none added

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **46** (40–52) | 60 (50–64) | 12/12 | – / 337 | – / 1,498 | 42 | 0.000 | 0/12 |
| Markless port | **58** (56–62) | 70 (60–72) | 12/12 | – / 173 | – / 1,100 | 13 | 0.000 | 0/12 |

### Category to shelf, as soon as the page appeared, the mouse not resting there first; network none added

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **58** (47–67) | 94 (64–123) | 12/12 | 32 / 250 | 367 / 1,274 | 58 | 0.000 | 0/12 |
| Markless port | **39** (33–76) | 117 (46–117) | 12/12 | 36 / 139 | 330 / 1,014 | 20 | 0.004 | 0/12 |

### Shelf to product, as soon as the page appeared, the mouse not resting there first; network none added

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **35** (34–39) | 44 (38–47) | 12/12 | 154 / 250 | 656 / 1,274 | 58 | 0.000 | 0/12 |
| Markless port | **38** (36–40) | 74 (39–113) | 12/12 | 137 / 139 | 999 / 1,014 | 20 | 0.004 | 0/12 |

### Search: first letter to first result, 1 s after the page appeared; network 150 ms, 9 Mbit/s (4G-like)

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **167** (165–169) | 171 (169–173) | 12/12 | 125 / 253 | 764 / 1,387 | 46 | 0.000 | 0/12 |
| Markless port | **176** (167–185) | 192 (183–193) | 12/12 | 91 / 103 | 653 / 821 | 12 | 0.000 | 0/12 |

### Add to cart: press to "Item added", 1 s after the page appeared; network 150 ms, 9 Mbit/s (4G-like)

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **266** (265–270) | 271 (269–272) | 12/12 | 129 / 221 | 831 / 1,209 | 43 | 0.008 | 0/12 |
| Markless port | **264** (262–269) | 276 (265–280) | 12/12 | 94 / 100 | 722 / 834 | 13 | 0.008 | 0/12 |

### Search: first letter to first result, 1 s after the page appeared; network 150 ms, 9 Mbit/s, urgent files first

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **168** (165–172) | 173 (169–174) | 6/6 | 125 / 253 | 767 / 1,386 | 46 | 0.000 | 0/6 |
| Markless port | **165** (162–170) | 171 (165–171) | 6/6 | 91 / 103 | 653 / 821 | 11 | 0.000 | 0/6 |

### Search: first letter to first result, 1 s after the page appeared; network none added

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **30** (27–32) | 52 (32–55) | 12/12 | 196 / 222 | 1,128 / 1,343 | 38 | 0.000 | 0/12 |
| Markless port | **34** (31–53) | 56 (53–59) | 12/12 | 97 / 103 | 813 / 821 | 11 | 0.000 | 0/12 |

### Category to shelf, 1 s after the page appeared; network 150 ms, 9 Mbit/s (4G-like)

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **336** (330–342) | 350 (341–351) | 12/12 | 79 / 330 | 806 / 1,952 | 253 | 0.000 | 0/12 |
| Markless port | **38** (35–57) | 83 (51–107) | 12/12 | 109 / 152 | 743 / 1,272 | 22 | 0.004 | 0/12 |

### Shelf to product, 1 s after the page appeared; network 150 ms, 9 Mbit/s (4G-like)

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **140** (134–273) | 332 (220–337) | 12/12 | 212 / 330 | 1,501 / 1,952 | 253 | 0.000 | 0/12 |
| Markless port | **21** (17–29) | 37 (26–45) | 12/12 | 152 / 152 | 1,270 / 1,272 | 22 | 0.004 | 0/12 |

### First load: a product; network 150 ms, 9 Mbit/s (4G-like)

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **592** (542–596) | 601 (594–608) | 12/12 | – / 219 | – / 1,160 | 37 | 0.000 | 0/12 |
| Markless port | **588** (584–592) | 598 (592–600) | 12/12 | – / 97 | – / 813 | 10 | 0.000 | 0/12 |

### Add to cart: press to the count in the header, 1 s after the page appeared; network 150 ms, 9 Mbit/s (4G-like)

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **270** (264–271) | 274 (271–277) | 12/12 | 129 / 221 | 831 / 1,211 | 45 | 0.008 | 0/12 |
| Markless port | **262** (260–266) | 272 (265–277) | 12/12 | 93 / 100 | 712 / 815 | 13 | 0.008 | 0/12 |

### First load: home; network 150 ms, 9 Mbit/s (4G-like)

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **588** (514–594) | 608 (592–608) | 12/12 | – / 388 | – / 1,558 | 55 | 0.000 | 0/12 |
| Markless port | **588** (584–592) | 600 (592–600) | 12/12 | – / 173 | – / 1,100 | 18 | 0.000 | 0/12 |

### Add to cart: press to the count in the header, 1 s after the page appeared; network none added

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **111** (109–117) | 157 (115–204) | 12/12 | 196 / 251 | 1,128 / 1,392 | 42 | 0.008 | 0/12 |
| Markless port | **117** (112–119) | 127 (119–131) | 12/12 | 97 / 100 | 813 / 835 | 12 | 0.008 | 0/12 |

### Product to order, one thing in the cart, 1 s after the page appeared; network 150 ms, 9 Mbit/s (4G-like)

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **136** (52–236) | 297 (198–321) | 12/12 | 130 / 200 | 846 / 1,080 | 47 | 0.000 | 0/12 |
| Markless port | **193** (129–200) | 205 (199–209) | 12/12 | 96 / 99 | 736 / 803 | 14 | 0.000 | 0/12 |

### Category to shelf, 1 s after the page appeared; network none added, processor 4x slower

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **75** (66–98) | 107 (77–116) | 6/6 | 207 / 323 | 1,336 / 2,118 | 281 | 0.000 | 0/6 |
| Markless port | **69** (65–93) | 102 (70–112) | 6/6 | 122 / 155 | 1,012 / 1,368 | 111 | 0.004 | 0/6 |

### Shelf to product, 1 s after the page appeared; network none added, processor 4x slower

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **46** (40–53) | 56 (46–58) | 6/6 | 322 / 323 | 2,102 / 2,118 | 281 | 0.000 | 0/6 |
| Markless port | **71** (65–90) | 90 (72–91) | 6/6 | 155 / 155 | 1,368 / 1,368 | 111 | 0.004 | 0/6 |

### First load: a shelf of 40 products; network 150 ms, 9 Mbit/s, urgent files first

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **508** (492–552) | 568 (508–584) | 6/6 | – / 261 | – / 1,430 | 42 | 0.000 | 0/6 |
| Markless port | **590** (580–602) | 605 (592–608) | 6/6 | – / 114 | – / 956 | 13 | 0.000 | 0/6 |

### First load: a shelf of 40 products; network 150 ms, 9 Mbit/s (4G-like)

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **514** (498–592) | 602 (555–604) | 12/12 | – / 261 | – / 1,428 | 43 | 0.000 | 0/12 |
| Markless port | **584** (582–588) | 593 (586–600) | 12/12 | – / 114 | – / 956 | 12 | 0.000 | 0/12 |

### First load: a shelf of 40 products; network none added, processor 4x slower

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **136** (122–172) | 174 (138–176) | 6/6 | – / 232 | – / 1,399 | 164 | 0.000 | 0/6 |
| Markless port | **122** (108–144) | 146 (125–148) | 6/6 | – / 114 | – / 956 | 51 | 0.000 | 0/6 |

### Add to cart: press to "Item added", 1 s after the page appeared; network none added

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **115** (109–121) | 128 (120–136) | 12/12 | 196 / 251 | 1,128 / 1,392 | 41 | 0.008 | 0/12 |
| Markless port | **116** (112–120) | 126 (119–128) | 12/12 | 97 / 100 | 813 / 835 | 13 | 0.008 | 0/12 |

### First load: a shelf of 40 products; network none added

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **52** (46–56) | 65 (54–72) | 12/12 | – / 232 | – / 1,389 | 34 | 0.000 | 0/12 |
| Markless port | **56** (56–64) | 68 (62–72) | 12/12 | – / 114 | – / 956 | 11 | 0.000 | 0/12 |

### First load: home; network 150 ms, 9 Mbit/s, urgent files first

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **592** (588–594) | 595 (592–596) | 6/6 | – / 388 | – / 1,558 | 52 | 0.000 | 0/6 |
| Markless port | **588** (584–594) | 595 (588–596) | 6/6 | – / 173 | – / 1,100 | 16 | 0.000 | 0/6 |

### Add to cart: press to "Item added", 1 s after the page appeared; network 150 ms, 9 Mbit/s, urgent files first

| Version | Median ms (95% interval) | 95th percentile ms (interval) | Right page | Requests before / total | KB before / total | Script ms, whole journey | Layout shift | Whole new document |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Original | **265** (263–269) | 271 (265–272) | 6/6 | 129 / 219 | 832 / 1,208 | 42 | 0.008 | 0/6 |
| Markless port | **260** (256–271) | 276 (261–280) | 6/6 | 93 / 100 | 722 / 835 | 12 | 0.008 | 0/6 |

## What went wrong

Nothing: every sample ended on the right page.
