# Converting pages

How `plan`, `usage` and `convert` read the old site and write the Markless app, and what happens after. Back to the [overview](../README.md).

## The reuse rule

Never redo work whose inputs did not change. The original site is frozen: anything observed from it (convert's captures, check's recordings and explorations) is stored once and reused until the code that would produce that exact observation changes. A change that makes stored work stale must say so in its pull request: which kinds, how many routes, the minutes it costs to redo, and why it cannot be avoided. A whole-site convert or check that reuses less than it could is a defect to fix, not a cost to accept.

The rest of the repository's rules: [CLAUDE.md](../CLAUDE.md).

## What the old site uses, and what the port may ship

`plan` also writes `.migrate/usage.json`, the semantic usage inventory: every behaviour the old pages use in the
browser, read from each page's markup (served, or the old build output with `--built`), the syntax tree of every
script the pages run (yuku), the theme config and the library scan, each with the routes that use it and where it
lives (a source file and line, or a page and element). For example, from htmx.org's own pages: `hx-post` on an
input with `keyup changed delay:500ms` swapping `outerHTML` into `#search-results`; `on click toggle .show on
#nav` (a _hyperscript feature); `classes="add appear:100ms"` (class-tools); the GitHub star button that
`buttons.js` frames; and every fake endpoint `/js/demo.js` serves (`onGet("/contact/1/edit")`). From a Docusaurus
site: the colour-mode toggle with `respectPrefersColorScheme: true` from `docusaurus.config.ts`, the DocSearch
dialog, the docs sidebar, tabs and the inline script that sets `data-theme` before the page paints.

`.migrate/obligations.json` lists the checks each behaviour must pass, with steps a checker can run ("theme toggle:
click it 3 times (system → light → dark → system) with the OS in light mode, then in dark mode", "search: close by
Escape, by clicking the backdrop and by its close button, during and after the open animation", "GitHub button:
the frame's box and inline style equal the old page's"). Each obligation names the mechanism that performs it;
those this checker does not have yet (sequences, pinned animation frames, in-place navigation against a fresh
load, loads with stored state preset) are counted as unchecked, never as passed. `usage` prints used /
implemented / checked: a behaviour is implemented when `.migrate/usage-map.json` names the file (or the
`@markless/ui` family) that implements it and the new app has it.

No other framework's runtime is kept: React, Vue, Svelte, Qwik, htmx, Alpine, _hyperscript, jQuery or a framework's
component bundle never ships in the port; what the pages use of it is implemented in Markless. JavaScript-only
libraries (Chart.js, Leaflet, Monaco, Sortable, Rive...) are kept as they are during the migration and listed as
kept libraries; `upgrade` measures them afterwards (below). Only
static assets (CSS and the pages' own `<style>` blocks, fonts, images, SVG, media) are copied byte for byte. Two
guards hold this, and `run` applies both to every route it checks:

- `guard build` reads every script and inline script of the new app's build output and fails when one defines
  another framework's runtime (recognised by what its code defines, so a page whose text talks about htmx is not
  one). `foreignRuntimeGuard()` in `src/client/guard.ts` does the same inside `vite build`.
- `guard page` loads each route on the old app twice and on the new one once, and fails when a static asset the
  old page loads is missing or has other bytes, a `<style>` the old page is served with is gone, an inline style
  differs, a frame or a sized element has another box (beyond 1 px), or the new page runs another framework's
  runtime. What differs between the two old loads is left out and listed. An intended addition (the licence badge
  on a demo copy) goes in `.migrate/guard-allow.json` with its reason (`{ "allow": [{ "subject":
  "div.port-attribution*", "reason": "licence badge for this demo copy" }] }`) and is then listed, not red; a
  foreign runtime is never allowed.

`guard build` tells a runtime a page loads from a file that is only served: a file counts as loaded when the
app's bundles or built pages name its URL (or a file they load does). htmx.org serves htmx.js, its source and
its test suite as downloads; those pass, listed as allowed, while a page that loads htmx fails.

## Converting pages

`convert` writes the Markless app from the old site instead of leaving every page to the agent. Each HTML
route is loaded the way `check` loads it, but with motion allowed (`prefers-reduced-motion: no-preference`, as
most visitors browse; every capture convert takes of the old site runs that way, through `captureEnv`), and the
document a visitor's browser ends up with becomes the page's `.tsui`. When the page's scripts ask for the motion
preference (`matchMedia('(prefers-reduced-motion: ...)')`), the same document under reduced motion is recorded beside
it in the capture (`reducedMotion`), so what differs for those visitors is on record, and the port is never written
from it; a page that never asks shows them the same document and is captured once: the old framework's runtime is left out (its scripts, its server state and streaming scripts, its
marker attributes and elements), plain scripts and every other tag stay as they were, and inline `<style>`
blocks become stylesheet files. Regions several pages render alike (a header, a docs sidebar) are written once
as components that take the page's path; the current page's link and per-page values are expressions.
Every control ARIA marks as holding content back (`aria-expanded="false"`, an unselected tab, a tooltip
trigger) is used on the old page, and what it shows is kept in an inert `<template>` next to it. A menu the old page
opens where its control is, rather than at the end of the body (a Radix menu it does not portal), is written there,
in the same parent and before the same sibling, hidden until its part opens it, so the stylesheet rules that reach it
through the elements around it still match. A popover the old page portals into a container of the page rather than the
body is written in that container the same way. Only what the old page portals to the end of the body is written there.
A menubar's menus are written in place too: the menubar part counts as its triggers only the items whose nearest menu or
menubar is the bar, not the items of a menu written inside it. A Radix menu the old page opened without making the page
modal (body pointer events left on, nothing else marked `aria-hidden`, no scroll lock: the source's `modal={false}`)
gets `data-mm-modal="false"` on its content, and its part opens it the same way. A control inside a menu written in place that opens
something of its own (a submenu, a colour picker's popover) is used with the menu open, and what it opens is written where
it mounted too: a submenu inside the menu's content, a popover in its container. Its control is found in the menu's
recorded content, not the page as it loaded, and the focus guards the menu put at the start of the body are taken off its
recorded paths. A submenu also captured by hovering its trigger, as a layer at the end of the body, is then left out.

A convert of an unchanged original at an unchanged commit writes the same bytes. Pages are frozen as `check` freezes them
(clock, `Math.random`, `crypto.getRandomValues`, `crypto.randomUUID`), and convert's browser also seeds the secret keys a
page makes with `crypto.subtle.generateKey` (AES and HMAC keys, such as the key in a share link), from the freeze's own seed
and a stream of their own, so the bytes drawn after a key are not shifted (`src/convert/seed-keys.ts`). A key pair stays the
browser's own. `check` does not seed keys: it compares a value the original draws at random by its shape.

Radix puts a pair of focus guards (empty spans that take Tab, `data-radix-focus-guard`) at the start and the end of the body
while a popover, menu or dialog is open. A part never adds page nodes, so convert writes the pair the uses recorded: once per
page, first and last in the page's own markup, hidden, with `data-mm-guards-for` listing the layers whose opening put them
there. The layer port shows them while one of those layers is open and hides them when the last closes. They carry no
`data-radix-focus-guard`, as the Dialog port's engine moves and removes the spans that do. A visitor sees nothing of them;
what they change is that opening such a layer changes the page outside it, as on the old page.

`convert --block <host>` (repeatable) keeps every capture off that host, as check's `--block` does: a request or a WebSocket
to it is stopped before it leaves, so a control that writes to a third party's service (a collaboration room, a database) can
be captured without writing there. The hosts are part of what a recording is keyed by, so a capture made without them is never
reused. What a declared state's steps sent to such a host is recorded in its capture (`blocked`: the step, `websocket` or the
request's resource type, the method and the URL) and printed by convert, for the port to send the same request at the same
step.

An app that shows its pages only to a signed-in visitor is converted signed in: `convert --auth .migrate/auth.json
--role <name>` (the auth file `plan` writes and `check` reads; `--role` may be left out when the file names one role)
signs in once, from the role's storage state or login steps, and `captureEnv` gives every capture that session. The
pages plan reached as that role are converted as well, even where a visitor who is not signed in is sent elsewhere.
`--header`, `--cookie` and `--user-agent` go with every capture and with the sign-in, as for `plan` and `check`. Each
page's recording key holds the role and those values (not the session, which is new on every sign-in), so a page
recorded signed out is never read back signed in.

The page is written from the desktop capture (1280 px wide). When the old page's script mounts other markup at the
phone's width (390 px), not just other styles (a drawing app's bottom toolbar instead of its top one), the port holds
both. Convert pairs the two documents' elements from the body down, child by child, by tag and then by the same
markup, id or a shared class, and keeps the whole subtrees only one of them has. A difference of attributes, classes or
text alone is never such a subtree, nor is one more or fewer of a repeated child (a chart's ticks), nor what a control's
layer shows. Only a route whose phone document has a subtree of its own is probed: the old page is loaded at the
desktop width and resized to the phone's, then back, and the widths between are halved (at most 10 times) to find
the narrowest width that shows the desktop markup, say 600 px. A page that does not render again on resize is loaded
afresh at each width instead; one that shows its phone markup only on a phone device, or whose desktop markup does not
come back, gets no copies. Each copy's top element is marked with the media query it is shown under
(`data-mm-media="(min-width: 600px)"` on the desktop one, `data-mm-media="(max-width: 599.98px)"` on the phone one,
written where the phone page mounted it), and the page's stylesheet hides each one where its query does not apply, so
the first paint is right with no script and a resize shows the other. A class only one width gives an element both
widths show (a root's phone class) is no copy either: the element keeps its desktop classes and names the phone's own in
`data-mm-phone-class` and the desktop's own in `data-mm-desktop-class`, and every shipped stylesheet's rule naming such a
class is written for both widths in its place and with its specificity, so each width has its look from the first paint:
the desktop's class stops matching that element below the breakpoint (`:not(:where(...))`, with the rule following under
the desktop's query), and the phone's class matches it through its mark under the phone's. Ids in the phone copy that the page holds too
get a `-mobile` suffix, with the copy's own references (`for`, `aria-*`, `href="#..."`) following. Both copies are in the
document, and radios of one name and form are one group however hidden, so a radio group the desktop side holds too gets
a `-mobile` suffix on its name wherever phone markup holds it again: in a phone copy, in a layer a phone control opens,
and in what a phone state or toggle inserts. A group inside a form of the phone markup's own keeps its name. The controls of a
phone copy are used at the phone's width, as the desktop's are at its own: what each opens (a layer marked
`data-mm-viewport="mobile"`) and each toggle's states are recorded there, and bound on the copy's own element. A copy's
element never takes a binding the desktop capture made for another element, however alike the two look, so a phone
toggle keeps a state of its own. On a route with copies only, this costs one more load at the phone's size for each
pass of the reveal capture and one for the toggles. A part
tells which copy is live from the element it was handed: `matchMedia(el.closest('[data-mm-media]')?.dataset.mmMedia)`,
or none for markup both widths show. Learning a width costs about 12 probes on a route with copies and nothing on a
route without.

The old page renders only the layout for its width, so what a press inserts lands in that layout alone. In the port both
copies are in the document, and two toolbars (one in each copy) may drive one state: a phone press on a tool would then
render the desktop copy's panel for that tool too, hidden but paid for. So an arm a state or a toggle inserts inside a copy
reads that copy's media state too (`@if ((ds3) && vc1a2b3c4d)`), named from the query. Each such query gets a
`state(true)` on the page, so the page as built holds what it holds now and CSS still picks the copy for the first paint.
The copies whose arms are gated carry an `onVisible` that sets each state from `matchMedia` and again whenever the width
crosses the query: on a phone the desktop copy's open arms go once, after the first paint, and its arms never render after.
A page whose copies hold no arms gets no state and runs nothing for them.

Controls that switch state in place (checkboxes, switches, pressed buttons, radios) are used on the old page too, and
each state's markup is recorded so Markless state renders it. A control must come back to its first state when used
twice, or the page's capture fails, since a state the recording does not hold would be missing from the port. One
exception is decided from what the use did: a pressed button whose use unpressed the button pressed at load, and
stays pressed when used again, is one choice of a group when pressing that first button brings both back (a drawing
app's tool palette, a segmented control without `role="group"`). Every button found that way, with the one pressed
at load, is recorded as one single-choice group. A control that unpresses another which then cannot bring the page
back still fails the capture.

One tap on a choice may also open something beside it (a phone toolbar's tool button that chooses the tool and opens
its popover). Each choice is tapped once more while chosen: when it stays chosen and the page then holds fewer elements,
what the second tap took away is a state of its own, not the choice's. The choice is written as it stays (what the
page as loaded shows for the choice chosen at load, so no popover paints on the first load), and what the tap opened
in a `state(false)` beside the group's: a tap on a choice that is not chosen chooses it and opens it, a tap on the
chosen one opens or closes it, choosing another closes it, and what else reads the choice (a welcome screen shown
with the tool) reads the choice alone. The library's own dismissal (an outside tap, Escape) is a part's: it dispatches
`mmopened` with `detail: false` on the control, which closes what that control opened while it stays chosen, and
`mmset` choosing another control closes it too. The capture closes what the chosen control opened before it compares
the group's states with the page, and again once it is done: one more tap per choice and two per group.

What using a control changes elsewhere on the page is recorded for each state too: an element's attributes and text,
and the children a state adds, removes or replaces (the properties panel a drawing tool shows in a container that is
empty at load). The children such an element loaded with stay the page's own, each rendered in the states that hold
it, and a child put back as it was counts as the same one; what a state added is written where that state put it,
in one arm for the states that show it alike. A style declaration the old page's script set for the window (a canvas
sized to the viewport) is not a state of the control: a declaration whose value differs between the page's desktop
and phone captures, and is the same in every state of the control, is left out of what the control's state writes.

Some markup only appears after input convert cannot guess: a properties panel shown once a shape is drawn on a canvas
and selected, a dialog a plain menu item opens. A part never adds page nodes, so the site declares such states in
`lib/site/states.json`, each with a name and the steps that reach it from a fresh load:

```json
[
	{ "name": "shape-selected", "routes": "^/$", "steps": [
		{ "action": "click", "target": { "role": "button", "name": "Rectangle", "nth": 0 } },
		{ "action": "drag", "from": { "x": 300, "y": 450 }, "to": { "x": 500, "y": 600 } }
	] },
	{ "name": "export-open", "steps": [
		{ "action": "click", "target": { "role": "button", "name": "Menu", "nth": 0 } },
		{ "action": "click", "target": { "role": "menuitem", "name": "Export image", "nth": 0 } }
	] }
]
```

A step is one of `check`'s journey steps (`click`, `press`, `hover`, `fill` and the rest, on a control found by role,
accessible name and occurrence, replayed by check's own code), or a `drag` in viewport pixels at the desktop viewport
(1280 by 800): pointer down at `from`, `steps` moves (12 when absent) to `to`, pointer up, as the drawing journey drags.
A context menu is reached with `rightclick`: on a control (`{ "action": "rightclick", "target": { ... } }`, check's
step), or at a point in the same viewport pixels for a canvas (`{ "action": "rightclick", "at": { "x": 600, "y": 400 } }`).
The menu it opens is captured like any other added markup: in place where it mounted, or after the page root when
portaled to the body. Where such a menu shows usually comes from the pointer (an inline `top` and `left` the old
page set from the click), so a state whose own steps right-click is captured twice: once as declared, and once more on
a fresh load with each right click moved 24 px on both axes toward the viewport's centre (a right click on a control
lands up to 24 px from its centre, at most a quarter of its size, so it stays on the control). Every inline style declaration of what the state changed whose value
differs between the two captures (in markup it inserted in place, in what it added to the body, or on an element it
restyled) is written as a `state()` of the page, starting at the first capture's value, and the element's `style`
reads it (`style={"top: " + ds0v0 + "; left: " + ds0v1 + ";"}`). The part sets those values in the same `mmstate`
event that turns the state on, so Markless inserts the menu where it belongs and its first frame paints there, with
no observer moving it after:

```js
canvas.addEventListener('contextmenu', (event) => {
	event.preventDefault();
	event.target.dispatchEvent(new CustomEvent('mmstate', { bubbles: true, detail: { name: 'canvas-menu', on: true, values: { top: event.clientY, left: event.clientX } } }));
});
```

A value is named by its CSS property (`top`, `left`; a property that varies on a second element of the state is
`top-2`, and so on, in document order). A number is taken as pixels where the captured value was in pixels; any other
value is a string of CSS (`'calc(100% - 12px)'`). A value the event leaves out keeps the one it had; an event with
`values` and no `on` moves the state's markup without turning it on or off. A part that sends no values shows the
markup where the old page put it for the declared click. When the second capture differs otherwise (other markup,
other elements changed, other properties in a style) or a step of it fails, what the state changed is written with
its values as captured, and convert logs why. The second capture costs one more page load per such state.
`routes` is a pattern over the route; a state without it is declared on every route. Convert loads the route, replays
the steps and compares the page with how it loaded, as it does for a control's states: an element whose attributes or
text the state changed binds them to the state, and children the state added are written where they mounted, shown
only in the state, while the ones it removed are shown only outside it. What the state added at the end of the body (a
dialog portaled there) is written after the page root, shown only in the state. A step that fails fails the route's
capture, naming the state and the step; a state that changes nothing is logged. Each state is a `state(false)` of the
page; a part sets it by dispatching `mmstate` from inside the page root:
`el.dispatchEvent(new CustomEvent('mmstate', { bubbles: true, detail: { name: 'shape-selected', on: true } }))`. A
change another state already binds on the same attribute (a tool group's) is left to that state and logged.

A state the old page keeps in the browser across visits (a tip dismissed stays dismissed on a reload, read from local
storage as the page loads) is read before first paint from the old page's own local storage key, so a visitor whose browser
holds what the old site saved sees it from the first frame of the port too. Convert tells a kept state by reloading after the
steps, once with the page's local storage and cookies and once without, and judges each element the state changed on its own:
kept when, after the first reload, the page shows more of the elements the state put there and fewer of those it took away
than after the second. Only what the state changed is compared, each element by its tag, attributes and own text, so the rest
of a large element shows alike on both loads: an id the page makes anew on every load, or an Undo inside it that every load
starts disabled, does not hide that a note it holds was removed for good. Only a state reached from the page as loaded is
judged (no `after`, no `open`, nothing added at the end of the body, no `variants`).

A declared state is captured once what its steps started has run: after the last step the capture waits (at most 1 s, the
longest timeout the freeze counts as pending) until no timeout due within that time, animation frame or request the steps
made is left and the page has been still for a moment. A panel that fills in a value through a debounce (a size read 500 ms
after it opens) is captured with that value, on a fast machine as on a slow one.

Every reload judged here is judged once the page's scripts are still (at most 5 s): a page restores what it keeps at its own
pace (a saved scene read once its fonts are in, a timer), and one read sooner looks like a first visit. A load with only
some keys (or none) leaves the page first, for an empty document served at the page's own address, and sets the storage
there: a page that saves what it holds as it unloads (a scene written on pagehide, or a save its timer has not made yet) would
otherwise write over the keys just set on some loads and not others, and which states read as kept would differ from one
convert of the same site to the next. The key is found by
reloading with each key the state left a value in, alone: the first that takes away what the state removes, at least half as
much as the whole storage does, is its `storedIn`. What it removes is what the head script hides, and it is what is measured:
a small part of what the state added can differ with the stored contents (a toolbar icon a saved scene enables), and a state
that removes nothing is measured on all it changed. A key that every visit fills (a page keeping all its settings in one key)
is not one that decides the state, so each value other declared states left in the key is loaded alone too; one that takes
away less than half as much as the key's own value did holds another setting, and the state loses the key. The key is on when
it holds a value that is not empty (absent, `""`, `null`, `[]`, `{}`, `false`, `0`) and not what a fresh load leaves there.
So what a fresh load leaves must be the same for every visitor: the page is loaded once more with its clock a day, an hour and
a minute later and its randomness seeded otherwise, and a key whose fresh value differs then (settings saved with the moment
the page opened, or a name stamped with the date) is not one that decides the state, as a visitor's own first load would
read as the state on.

The state is a `state(false)` like any other. Markup a kept state removes carries `data-mm-unless="<name>"`; a script at the
top of the route's head sets `data-mm-<name>` on `<html>` from the key, and a rule on it hides that markup before first
paint. Once a part sends the state, `mmstate` adds or removes the attribute with it; an off state leaves none, so `<html>` on a
fresh load is as the old page has it. As the state turns on, `mmstate` also writes to the key the value the old
page leaves there, unless the key already says on, so a page whose own code that wrote it is a part's now (a welcome dialog a
part closes) still keeps it. Convert writes it only for a value the old page leaves alike when the steps are replayed at
another moment with other randomness (`storedIn.on`, a flag such as `true`): a value holding what the visit made (a saved
scene with fresh ids and times) is left to the page's own code, which the port still runs. Nothing is read from a cookie or on the server, so
the page is the same for every visitor and `cache apply` may build it ahead. A state the old page keeps only in part (Dismiss
hides a tip for good, and enables an Undo button that every load starts disabled) hides only what a reload restores; the
capture lists those elements in `savedDependents`, and a state kept whole is `saved`. A kept state with no key that decides
it is written as a state each visit reaches, and the log says so.

One popup can show other markup for what it opened on: a context menu lists Edit arrow when right-clicked on an arrow,
Group on several shapes, and only Paste on the empty canvas. A capture holds what one target showed, so the site lists
the others as `variants` of the declaration, each with a `key` and the steps that reach it from a fresh load in place of
the declaration's own:

```json
{ "name": "shape-menu", "routes": "^/$",
  "steps": [{ "action": "rightclick", "at": { "x": 90, "y": 70 } }],
  "variants": [
	{ "key": "arrow", "steps": [{ "action": "rightclick", "at": { "x": 290, "y": 70 } }] },
	{ "key": "text", "steps": [{ "action": "rightclick", "target": { "role": "button", "name": "Label", "nth": 0 } }] }
  ] }
```

Each variant is captured as a declared state of its own, replayed on its own load and written as any other: its items in
an arm of their own, its own `state(false)`. It shares the declaration's `routes`, `viewport`, `after` and `open`. A part
shows one by naming the declaration and the variant's key: `detail: { name: 'shape-menu', on: true, variant: 'arrow' }`
shows the arrow's items and hides the declaration's other variants, `variant` left out shows the declaration's own steps'
capture, and `on: false` hides whichever shows, so one variant shows at a time. Another state continues from a variant by
the name `shape-menu:arrow` in its `after`; that name is taken, as a declared state's name. Each variant costs one page
load, as a state does.

Markup a state inserts is used like the page's own. Convert turns on each choice of a toggle group and each declared state
whose inserted markup holds a control that holds content back (a colour picker's swatch with `aria-expanded="false"` in the
panel a tool shows), on a fresh load, and uses each such control as the page's own are used. What it opens is written
where it mounted, hidden until its part opens it, as a layer keyed `mm-in-<hash>`, and the control in the inserted markup
carries that key as `data-mm-key`, so the part finds the layer whichever copy of the markup is shown. An element there that
listens for the pointer arriving itself, with no ARIA mark (a tooltip wrapper whose `pointerenter` appends one tooltip to the
body), is found by its listeners as `check` finds hover targets, hovered, and keyed the same way; only what its hover
appended to the body is kept, never a change to the inserted markup itself. So every state that inserts markup is turned
on once, whether or not that markup holds a marked control. A control whose
centre lies under another element (a phone's fixed toolbar over a panel's last row) is pressed at the first point of its
box the page hits it at, as a tap on what shows of it would. A library's trigger in inserted markup that no capture
reached is written without the part (`data-mm-part`), never as a trigger that opens nothing. A popover portaled
into a container the page loaded with goes into that container. One that went into the inserted markup that holds its
trigger (a picker Radix renders where its trigger is, with no portal) is written there, in place: the capture records where
it mounted in that markup, convert marks that element (`data-mm-layer-at`, left out of the page) and writes the layer into
it wherever the markup is written, so it sits in the panel's own region, rules scoped to the panel match, and a state that
continues inside it is bound like one inside the page. One that went into inserted markup its trigger is not in is written
at the end of the body, inside copies of the elements it
mounted under, from the body's child down, so rules scoped to them (`.editor .panel .picker button`) still match. Each copy
keeps its tag and attributes but its id, `tabindex` and the `aria-*` that are not its name, gets `display: contents` (it
makes no box; the popover places itself) and is marked `data-mm-ancestor`. Its `role` and name (`aria-label`,
`aria-labelledby`, `aria-roledescription`) stay, so the open popover sits in the region or landmark that holds it on the
old page; a copy with no open layer inside is `display: none`, out of the accessibility tree, so the page's landmarks at
rest are its own. A class the page's script changes on the original (a theme class)
is not followed by the copies: the part that changes it changes the copies too. A page with layers gets one rule,
`[data-mm-layer][hidden], [data-mm-shown-with][hidden], [data-mm-shown-in][hidden] { display: none !important; }`, appended to
its stylesheet: the old page's own rules (`.editor .picker-pop { display: flex }`, matching now through the copies) would
otherwise outrank the browser's `[hidden]` and show a closed layer, fetching its background images. What a continuing
state shows or hides by attribute inside a layer is marked `data-mm-shown-in`, as the element's own style (a "No shades"
line with `display: flex`) would otherwise outrank `[hidden]` too. A page without layers gets no rule. Inserted markup alike in several states (two tools showing one panel) is used once, and every copy
is marked. Markup that several states insert at one place (a phone toolbar's own toggle and a declared state that presses
it) is written there once, shown while any of those states is on. The parts of the library the source renders are bound in inserted markup too (`data-mm-part`). Toggles inside
inserted markup are not captured yet: a change a control there makes is declared as a state that continues from another,
with `after`, either a declared state's name or the control whose choice inserted the markup:

```json
{ "name": "box-background", "routes": "^/$", "after": { "role": "button", "name": "Rectangle", "nth": 0 },
  "steps": [{ "action": "click", "target": { "role": "button", "name": "#ffc9c9", "nth": 0 } }] }
```

Its steps run after the other state's (or a click on the control), and it is compared with that state rather than the page
as loaded. What it changes inside the markup that state inserted (a Fill row a swatch adds to the panel) is written in that
markup, bound to its own `state(false)`, which a part sets by `mmstate` with its name as for any declared state. Several such states
may change one element there (a declaration's variants, each putting another icon in one trigger): each change is written,
the first of them that is on decides, and with none on the element shows as loaded; markup two of them add alike is written
once, shown while either is on. A declared
state continues from one that continues from none, declared on the same routes.

A state whose steps start with all of another declared state's steps (a dialog's "Start session" after the click that opens
it, a sidebar's second tab after the click that opens the sidebar) is found continuing from that state without an `after`,
when both declare no `after`, `open`, `variants` or right click, on the same routes, viewport and `without`; of several
such states, the one with the most steps that extends no other itself. Convert replays the first state's steps, then the
rest, and keeps the continuing capture only when every element the first state inserted (in place, or at the end of the
body) is still the same element mounted, and what the rest changes outside that markup is no element the first state
changes. What the rest changes inside it is written there as for `after`, also inside a dialog the first state added at
the end of the body, and the first state's markup is shown while either state is on (`@if (ds0 || ds1)`). So the dialog or
sidebar stays mounted as the page goes from one state to the other, as on the old page: a part turns the later state on
before it turns the earlier one off, or leaves the earlier one on. Otherwise (a menu item that closes the menu and opens
a dialog) the state is captured on its own, as declared. The continuing capture costs one more page load where it is not kept.

A declared state can also start with a popover open: `open` names the control that opens it, inside what `after` inserted
or on the page as loaded. Convert reaches `after`, clicks `open`, and compares the state with the popover open, so what the
steps change inside the popover (a colour picker's row of shades, shown once a palette colour is chosen) is written in
that popover's layer, the same way as a change inside a panel:

```json
{ "name": "box-background-shades", "routes": "^/$", "after": { "role": "button", "name": "Rectangle", "nth": 0 },
  "open": { "role": "button", "name": "Background", "nth": 0 },
  "steps": [{ "action": "click", "target": { "role": "button", "name": "Red", "nth": 0 } }] }
```

The popover's own element keeps the placement its part gives it: a change of its `style` is left out. Only a popover written
inside the page can be bound to the state; what a state changes in one written at the end of the body (its own component)
is logged and not written. Opening is one more step of the state's own capture page, no page of its own: a click and the
150 ms every step waits; a control that is not there fails the state after 2 s.

A state only the phone layout reaches (a popover of the phone's own toolbar) names its viewport, `"viewport": "mobile"`
(390 by 844, a touch phone; `"desktop"` is the default). Its steps are replayed on a load at that size, drag and click
points in that viewport's pixels, and what it changes is bound where the port writes the elements it changed: inside the
phone copy (`data-mm-media="(max-width: ...)"`) for markup only the phone shows, on the page's own element for markup both
widths show. A child such a state adds to an element both widths show (a sidebar put first in an app shell whose
other children differ by width) is placed among the children the phone shows there: its phone copies and the shared ones,
not the desktop's own. Its `state(false)` and `mmstate` name are the page's like any other's; the part sets it on the phone only.
What a phone copy's own toggle inserts is used the same way, with that choice made at the phone's size, and every copy of
markup alike to it carries the keys its controls were captured with.
Such a state continues from another (`after`) and opens a popover first (`open`) as a desktop state does, at its own
viewport: a state it continues from is replayed there too, and a control it names is the phone page's. The
controls inside what it inserts are used with it on at the phone's size, as a desktop state's are at the desktop's. It
costs one page load at the phone's size, like a desktop state.

```json
{ "name": "phone-shapes-open", "routes": "^/$", "viewport": "mobile",
  "steps": [{ "action": "click", "target": { "role": "button", "name": "Rectangle", "nth": 0 } },
            { "action": "click", "target": { "role": "button", "name": "Rectangle", "nth": 0 } }] }
```

Every capture runs in Chromium, so markup a page renders only where a feature check fails is never on it: a file name
field an export dialog shows only when the browser has no native save dialog (`!('showSaveFilePicker' in window)`),
which Firefox and Safari visitors get. A declared state reaches it with `without`, the window globals its page loads
without. Convert deletes each one from the window and the prototypes it inherits it from before any of the page's
scripts runs, then replays the steps as for any state, so what it adds is that browser's markup. The dialog is written
again for that state, with the field, beside the one the plain state writes; the site's part sets one or the other by the
same feature check. A state that continues from it, and a list read after it, load without the same globals.

```json
[
	{ "name": "export-open", "routes": "^/$", "steps": [
		{ "action": "click", "target": { "role": "button", "name": "Menu", "nth": 0 } },
		{ "action": "click", "target": { "role": "menuitem", "name": "Export image", "nth": 0 } }] },
	{ "name": "export-open-no-save-picker", "routes": "^/$",
	  "without": ["showSaveFilePicker", "showOpenFilePicker", "showDirectoryPicker"], "steps": [
		{ "action": "click", "target": { "role": "button", "name": "Menu", "nth": 0 } },
		{ "action": "click", "target": { "role": "menuitem", "name": "Export image", "nth": 0 } }] }
]
```

A dialog a menu item opens only in some state of the page (an overwrite confirmation Open asks for once something is
drawn, nothing on an empty canvas) is a declared state that continues from the state that makes it appear. The item
closes its menu and opens the dialog a frame later; each step waits for the page to settle, so the dialog is on the page
when the state is compared. It is compared with the drawing, not the page as loaded, so only the dialog is written, after
the page root, and the drawing's panel stays its own state's:

```json
{ "name": "open-confirm", "routes": "^/$", "after": "shape-selected", "steps": [
	{ "action": "click", "target": { "role": "button", "name": "Menu", "nth": 0 } },
	{ "action": "click", "target": { "role": "menuitem", "name": "Open", "nth": 0 } }] }
```

Some lists are data the page computes while it is used: search results sorted by score and grouped by kind, one row
per match of a find box, the items a visitor saved. A part cannot add or reorder rows, and a declared state holds one
fixed snapshot, so the site declares such a list in `lib/site/lists.json` and Markless renders its rows from state:

```json
[
	{ "name": "palette-results", "routes": "^/$", "after": "palette-open",
	  "steps": [{ "action": "fill", "target": { "role": "searchbox", "name": "Search", "nth": 0 }, "value": "re" }],
	  "container": ".palette .results",
	  "group": { "element": ".category", "heading": ".category-title" },
	  "row": ".item",
	  "fields": {
		"class": { "attr": "class" },
		"label": { "text": ".label" },
		"match": { "text": ".label > b" },
		"icon": { "markup": ".icon", "by": "label" }
	  } }
]
```

`after` (a declared state's name or a control, as for a declared state) and `steps` reach a page that shows rows;
`container` is a CSS selector that must match one element there, `row` the selector its rows match among its children,
and `group`, when the rows sit in groups, the selector the groups match among the container's children and the element
in a group whose text names it. Each field says what differs from row to row, by a selector inside the row (`:scope`
for the row itself): `text` is an element's text, one string per gap around its child elements when it has some (the
text before and after a highlighted `<b>`); `attr` is an attribute's value on the row or on the element `in` selects;
`markup` is an element's whole markup (an icon), one of those the capture showed, named by the value of the row's
`by` field there. Convert replays the steps on a fresh load and writes the container's children as they were, with the
rows (or groups) replaced by a keyed `@for` over a `state()` of the page:

```tsx
<div class="results" onClick={...} onKeyDown={...}>@for (const g of ml0; key g.key) { <section class="category">
	<h4 class="category-title">{g.group}</h4>@for (const item of g.items; key item.key) {
		<div class={item.f0} data-mm-item={item.key} data-mm-of="palette-results"><span class="label">{item.f1_0}<b>{item.f2}</b>{item.f1_1}</span>
		@if (item.f3 === "Rectangle" || item.f3 === "Ellipse") { <><span class="icon"><svg>...</svg></span></> }</div> }</section> }</div>
```

The row is the first row shown that holds an element for every field, and the group the first group, both with the
old page's markup; what is not a field stays as captured. A container the page itself fills with children of its own
beside the rows (an editor root holding canvases and a layer of controls, the script adding one tag per item in view
after them) keeps those children as the page writes them, each in its place, and only the rows become the `@for`,
where the capture showed them: before, between or after the container's own children. Rows the page writes there
itself are the `@for`'s. Which children are rows is the `row` selector (or the group's `element`) matched in the page's
markup; the declaration is the same as for any list. A container whose own markup holds nothing but rows is written
as captured. A list whose rows the old page shows at load (no `after`, no
`steps`) starts with those rows as its items, keyed by the field `key` names (their order otherwise); any other list
starts empty. A part supplies the items by dispatching `mmlist` from inside the page root, in the order to show:
`el.dispatchEvent(new CustomEvent('mmlist', { bubbles: true, detail: { name: 'palette-results', items: [{ key: 'rect',
group: 'Tools', class: 'item', label: ['', 'angle'], match: 'Rect', icon: 'Rectangle' }] } }))`. Each item has a `key`,
unique in the list, and in a grouped list a `group`: consecutive items with the same group are one group under that
heading. The page's handler turns each item into a row of plain properties (`f0`, `f1_0`, ...), so a row reads nothing
Markless cannot rebuild: a field an item leaves out is empty text, no markup, or for an attribute the value most captured
rows had, and `null` removes the attribute. A markup field shows the markup of the captured row whose `by` field had
the value given, and nothing for any other value. Each row carries `data-mm-item` with its key; one handler on the
container answers a click or Enter on a row by dispatching `mmpick` with `detail: { name, key }` from the row, bubbling
to the part (a handler on each row would keep Markless from building rows that arrive later). A list whose rows the
site's part answers itself declares `"pick": false` and gets no such handler: without it, a container that holds the
page's own children beside the rows (an editor root) routes every click and key inside it through the list's handler,
and Markless holds the first of them back while it loads that handler. Markless renders, keys
and orders the rows; the part never touches them. The container is found in the converted page by its tag and class
and those of its ancestors, wherever it was written (the page as loaded, a declared state's inserted markup or the
dialog it added at the end of the body); a list whose container is in none of those is logged and not written. Only a
page that declares a list holds its state and its handler.

Markless 0.15 renders such a list from state wherever it is. A list with groups or a markup field, written inside a
state's markup (an `@if` inside the page's own `@if`), is rendered in the browser each time that markup appears
(`MARKLESS_BRANCH_ARM_RENDERS_IN_BROWSER`), and then keeps the rows it had while it stays shown: items dispatched while
it is shown appear the next time it opens. A flat list of text and attributes, in markup nothing else makes Markless
render in the browser, updates while shown.

Each page links a cut copy of the old stylesheets: a rule stays when every class and id one of its selectors needs is
a word the page can hold. Those words come from the page's markup and code (its module, the Document, and every module
those import), and from what the old page showed beyond that first screen, as convert recorded it: the documents captured at the other
viewport and under reduced motion (a phone layout's `--mobile` class), what each control revealed, each state of its
toggles and switches, and every class and id the document held after a control was used that it did not hold
before (a theme class a menu item puts on the root, the panel a tool button shows elsewhere on the page). So a port
never has to name a class in its code to keep its rules. A rule whose classes neither the page nor any of those
captures shows is still cut. A module loaded behind a test of the address (`if (isPreview(location.pathname)) import(…)`, the
test one pattern in the condition or in a function of its own) counts only for the pages whose address passes; a test
convert cannot read counts for every page, and so does a file in `lib/` that no page imports. A class only the old app's code can apply, in a state no capture reaches (a context
menu on right-click, a theme no capture switched to), is not among those words, and its rules are cut too. The log
line and `stylesheetBytes` in `.migrate/convert/report.json` say how many bytes stayed for each reason: `markup`,
then `viewports` and `uses` for what each added beyond it.

Images load the way a visitor's first screen needs them, from where the old page drew each one at the desktop and
phone captures (and at 767, 768, 1279 and 1920 px, the desktop page resized). An image no first screen shows (below
the fold, or not drawn at all, as a dark-mode twin) becomes `loading="lazy"` and loses the head preload that fetched
it at once; one a first screen shows is never lazy; one drawn in only one range of widths (a desktop banner a phone
hides) is lazy with its preload scoped to that range by `media`. A fixed-width next/image (one file of up to 3840
px for every device) lists the old optimizer's own widths, from the narrowest box it is drawn in up to its file, with
the `sizes` its measured boxes call for, and its head preload follows; those answers are files written at convert
time, so the CDN keeps them for the deployment (`s-maxage`). `check` accepts the smaller rendition as the same
picture (the `responsive-image` rule in [Intended differences](check.md#intended-differences)).

Which library part each element is comes from the old source, not the markup: the usage inventory names
the export that renders each `data-slot`, and the markup only tells which of the source's candidates an
element is when a site renders several (Radix's, Base UI's and React Aria's tabs). A site that renders a library's
parts in markup of its own, with no `data-slot`, has its triggers known by the library's own markup contract (a Radix
menu button carries Radix's generated id, `data-state` and `aria-haspopup="menu"`) when the source renders that trigger,
and only one port's trigger fits; the trigger is then marked with its part (`data-mm-part="dropdown-menu-trigger"`). The
source is the app's and that of every workspace package it imports (a monorepo's editor package that renders the Radix
menus): `usage` reads each package the app's imports resolve to outside `node_modules`, and the packages it imports in
turn, and counts what they render on the routes that render what the app imports of them. A package the library catalog
knows (cmdk, developed beside its own test app) is that library and is not read, and a package whose source cannot be read
is named in the usage limits. Each part is then driven by
a Markless port of that library (`parts/`: Radix Dialog on the shared dialog engine, Popover, DropdownMenu,
Tabs, Collapsible and Accordion on Floating UI as Radix uses it; Base UI Popover, Menu, Tooltip and Select),
written once and used on every site, delegated from each page's root element. The site's own client
components go in `lib/site/parts.ts` (and `lib/site/mounts.json` for elements a part starts on when shown). A web font a first screen draws that only a stylesheet names is preloaded right after the charset (same-origin woff2, at most four per page with the page's own preloads), so it is fetched with the stylesheet rather than after it. A font every face of which is `font-display: swap` paints its text in a fallback first, so its preload (the old page's own or one convert adds) goes after the last stylesheet instead of competing with the stylesheets the first paint waits for. It keeps the browser's own priority: at `fetchpriority="low"`, Chrome holds the file until the body, so it arrives after the first paint, and its text reflows on any device that lacks the fallback face's `local()` font (Linux, Android), which counts as layout shift; a `block`, `auto`, `fallback` or `optional` face, such as an icon font, keeps its preload where it was. A web font that only text below every first screen uses (a script's face for an RTL demo far down the page) waits for the page's scripts: capture finds the faces the page fetched and the blocks whose text each one draws (by the family the browser picks for each character, spaces included), and when none of that text is in the desktop or the phone first screen, convert leaves that face's `@font-face` out of the page's cut stylesheets, names it in a JSON list in the head and marks those blocks `data-mm-late-font`. An inline script adds the listed faces once every script and module preload of the page has arrived, or when a marked block comes within a screen of the viewport, so the font no longer competes with the first screen or the first click's code in any browser. A theme toggle the site names in `lib/site/controls.json` (`{ "action": "theme", "name": "Toggle theme", "key": "d" }`) answers from the first paint: on a next-themes site, an inline script in the head reads ThemeProvider's options from next-themes' own script, switches the theme in the click's frame before the page's code arrives, and marks the event, so the site's part (`handledEarly`) does only what else its toggle does.
With `--source`, the old config's redirects and rewrites and each route handler answer through a generated
Nitro middleware: a handler runs as the old app's own server code (its local imports copied, JSX data
dropped, `next/server` on the Fetch API); one that needs the old framework is served from the old build and
reported as not ported. `.migrate/convert/report.json` lists what was left out, the endpoints and how each is
answered, and the library parts no port implements yet. `--only <file>` converts the routes listed;
`--fallthrough <old deployment>` makes a preview answer every other page from there, marked
`x-markless-migrate-side: old`.

The app's `README.md` is the old one (`--source`) with three things changed, edited through a Markdown parser so
every other byte stays as written: a sentence or a stack list naming the old framework names Markless instead
(`create-next-app` becomes `create-markless`); each command in a shell block or inline code runs the new app's
script for the same job (`npm start` becomes `npm run preview`, `lint` becomes `check`), and a line for a script
the new app has no counterpart for is dropped; and an "Editor setup" section names the TSUI extension
(`compiled.tsui`) and TypeScript (Native Preview) for VS Code, plus the `contentMappers` line when the app's
`tsconfig.json` does not have it. Deploy notes are left alone. Without an old README it writes a short
one with the same sections. Once someone edits the README convert wrote, convert leaves it alone
(`.migrate/convert/readme.json` holds the hash of what it wrote).

### How the original fetches pages ahead of a click

Convert also records, for every page, how the original fetches the next page before a visitor clicks, from what its
network does during experiments in Chromium (`src/prefetch/record.ts`), never from the framework's name:

- **How a page is fetched.** The requests the page makes that name a link's target (`/docs/a?_rsc=...`,
  `/docs/a.data`, `/_next/data/<build>/docs/a.json`, the document itself) give the app's shape for a page's data,
  `{path}?_rsc=*`. A shape counts once two targets share it, or a click to a page nothing fetched ahead fetched it first.
- **At load.** What the page fetches before anything is done to it: links off screen too (`load`), or only those on
  screen (`visible`).
- **On a timer.** The page is then left alone for 3 s: what it fetches then is on a timer, such as an idle callback
  (`timer`), not anything a probe did.
- **In view.** Links off screen are scrolled into view one at a time, the pointer never moved. A target the scroll
  brought into view counts for `viewport`; one fetched during the scroll that stayed off screen counts for `scroll`
  (a page that starts fetching once the visitor first scrolls). A link the probe could not scroll to is not counted as
  tried. Links are found by their resolved address, so one written as an absolute URL is found like a relative one.
- **Intent.** Links not fetched yet are hovered (`hover`), focused (`focus`), or pressed and released elsewhere
  (`pointerdown`); a press whose pointer fetched on arriving is hover's, and tells nothing. While the press is held,
  anything it could still start is stopped before the page hears it: the drag a held press starts on a link, the click
  the browser would send to the element under both ends, a context menu. If the page still leaves, the probes stop
  there and the recording says so (`pressActivated`).
- **Clicks and revisits.** On the first pages of the site's four largest URL patterns (over the whole route list, the
  same on every shard): a click to a page nothing fetched, a click to a page fetched ahead (fetched again or not), and
  the page left come back to by its link about 2 s later (`revisit`: fetched again, or answered from memory or the
  browser's cache).
- **Network conditions.** On the first pages of the two largest URL patterns, load, one link scrolled into view and
  one hovered are repeated with no connection information (as Firefox and Safari give), as 4g, 3g, 2g and slow-2g,
  with Save-Data, and over a real 1.6 Mbit/s, 150 ms link (`conditions`). When a run says a trigger that fired without
  the condition did not fire, or the run fails, two more runs are taken and the majority decides; the triggers they
  disagreed on are printed in convert's log. A condition every run of which failed is not kept: the next convert tries again.
- **Declared hints.** `<link rel=prefetch|prerender|modulepreload>` and Speculation Rules are read from the page. Chromium
  shows the fetches they start as requests (`Sec-Purpose: prefetch`), which the triggers above then count; Firefox
  shows only `<link rel=prefetch>` and WebKit neither. A page that declares hints while no trigger was seen fetching
  ahead is recorded as not observed (`unobserved`), never as fetching nothing.

Each trigger measures how many links it could tell about, how many it fetched, which, how long after the action, its
bytes and how many of its requests were cancelled; with the most speculative fetches in flight at once on the probes (a
request still open when its probe ended counts until then; what the recorder's own moves set off between probes does
not count) and every byte fetched before the first click. What is kept is only what those decide (`PrefetchDecisions`):
whether each trigger fires (load, visible and timer on at least half the links tested, the others on any; an
unobserved page's declared hints stand for it; in view and on a first scroll kept as one, `inView`, the only way the
setting reads them), the concurrency, whether a revisit asks again, and whether each trigger
still fires under each condition. Which links fired and the bytes differ from one visit to the next while what they
decide does not, so they are printed in convert's log (`prefetch measured on ...`) and kept nowhere, neither in the
recordings nor in the converted app. The site's decisions are in `.migrate/prefetch.json`. Recordings are kept in `.migrate/convert/prefetch/v-<recorder>/`, one folder per version of
the recorder's own code: a change anywhere else in convert records none of them again, and a page records again only
when its old page changes. Links that end a session or delete are never hovered, pressed or followed (the same words
journeys and widget probes hold back, `src/check/destructive.ts`). The recorder has slots of its own beside the
captures', so its waiting holds no capture back. A page is recorded once its capture worked (a page that kills the
browser is not loaded again for it); a recording the browser died under twice leaves that page unknown to the
decision and never fails the page. A first recording takes about 10 s a page, about 25 s on each of the
four pages with clicks and about 100 s on the two the conditions are tried on (measured on ui.shadcn.com's docs pages).

From those facts convert chooses the port's prefetch setting (`src/prefetch/decide.ts`) and writes it as the Markless
router's options in `vite.config.ts` (`router(routerPrefetch({"intent":...,"viewport":...,"idle":...,"concurrency":...},
routerModule))`, through `src/convert/prefetch-config.ts`, the one file that knows the router's shape):

- A trigger counts for the site when it fetched on most of the pages that could tell: at least half the links it could
  tell about at load, any link for the others.
- The port is at least as eager as the original wherever the original fetches ahead, never more: fetched as links
  come into view becomes `viewport`; links on screen fetched once loaded becomes `idle`; hover, focus or press becomes
  `intent`. Links off screen fetched at load have no router setting; `idle` and `viewport` come nearest, and the
  report says the port is later there. Viewport on every network makes idle add nothing, so idle is then off.
- On which networks: a trigger the original fired on 3g, 2g, slow-2g or the real slow link is `'all'`. It is `'fast'`
  only when it was tried on one of those slow networks, did not fire there, and fired with 4g or no connection
  information. A trigger never tried on a slow network is `'all'`, the side that cannot leave the port less eager. The
  router never fetches ahead under Save-Data: where the original does, the report names the triggers.
- Intent: where the original fetches on hover, focus or press, the port does too, on the same networks. Where those
  were tried on the original and fetched nothing (whether or not it fetches ahead otherwise), `intent: 'fast'`: the port
  stays quick on good connections, and a visitor on a slow one pays for nothing the original did not fetch. Where they
  could not be tried (every link tried had been fetched already), `intent: 'all'`.
- Fetched on a timer after load counts as fetched at load; fetched once the visitor first scrolls, as fetched in view.
  A page that declares prefetch hints the recording could not see fetched is taken at its hints' word, counting only
  hints that name one of the page's own link targets (a hint for a script file is not a page): a prefetch link or an
  `immediate`/`eager` Speculation Rule as fetched once loaded, `moderate` as hover, `conservative` as a press.
- `concurrency` is the most speculative page fetches the original had in flight at once, at most 6: a browser opens 6
  connections to a host over HTTP/1.1, so a seventh fetch waits anyway, and over HTTP/2 more at once only share the
  same bandwidth.
- No `budget` is written: the router's own default stands. The original's page data fetched ahead in one page view (at
  load, on a timer and while scrolling, the median over pages) is reported as a fact; it is in the original's units,
  not the port's, so it cannot say when the port should stop. The navigation timing check measures what the result
  costs in time.
- A partial convert (`--only`) decides from its own pages and, for the rest, the facts the last convert kept in
  `.migrate/prefetch.json` (read only when the same recorder version wrote it), so it never changes the app-wide
  setting from a few pages alone.

`.migrate/convert/report.json` carries the decision as `prefetch`: the setting, each reason in plain words ("The
original fetches a link's page when the link comes into view, on every network we tried, slow ones too (2 of 2
pages)"), the links the original fetched at load by name, whether its revisits were answered from memory, and the next
more eager setting, which convert never applies (the navigation timing check prices it).

Convert reads nothing installed to write it, so the app it writes is the same whether or not its packages were installed
when it ran (the pipeline converts before it installs the converted app; `test/convert-after-install.test.ts` converts
both ways and compares every file). `vite.config.ts` carries the setting itself, and convert copies
`src/convert/prefetch-options.ts` beside it as `migrate-prefetch.ts`. When the config loads, which is only ever after
the install (a build, `dev`, a deploy), `routerPrefetch` reads `PREFETCH_TRIGGERS` and `PREFETCH_NETWORKS` from the
installed `@markless/router/vite` and hands the router what it takes. A trigger the router does not list is left out;
a router with no such lists (older than the setting), lists in another shape, or a value the router does not take
leaves the router's defaults. Each of those is said on the console as the config loads (`markless-migrate prefetch:
...`), not at convert. The report says `applied: false` with the reason in `notApplied` only when convert did not write
`vite.config.ts`: it was kept from before (a partial convert: it holds what the last full convert wrote, which may be
older), or convert ran without `--source`. None of these stops the convert or the build: the setting is an improvement
the app can do without.

### How to iterate on a port

Fixing a route does not need a full convert, a full build, a deploy or a site-wide check. `fix` converts only the
routes you name, builds just them for production, and gives the answer the full check would give for them:

```bash
cd examples/shadcn-ui-markless            # the app; or pass --app <dir>
~/.claude/bin/heavy node ../../src/cli.ts fix --route /examples/dashboard
```

- It converts the routes from the cached captures (`.migrate/convert`) into an app of their own,
  `.migrate/dev/app`, and leaves the app's full convert alone. A capture is taken again only when a change
  invalidates it or none was kept. It converts with the inputs the last whole convert had (`.migrate/convert/inputs.json`,
  for example `--page-order-from`), so the route is the one the whole convert makes.
- It builds those routes for production (a few seconds) and serves the build. A route's checks leave it: a link, a
  search result, a journey that follows a link, the navigation check's entry pages. Those pages land on the original
  unless the build holds them, so `fix` records every page a browser visits that the build lacks, builds those pages
  too and checks again once (still leaving after that is a FAIL that names the pages). It keeps what it
  learned in `.migrate/dev/app/.migrate/dev/destinations.json`, so the next run builds them from the start.
- It runs `check` on them as each CI shard of `check.yml` does: every dimension, the three engines, template groups
  made over every page of the site (`--site-targets`, default `deploy/<site>/check-targets.json`), and the shard
  flags in `src/check/ci-settings.ts`, which the workflow reads too. Then it runs the dead-controls probe in Chromium and
  WebKit with `probe-dead-controls.yml`'s budgets (the same file). Both compare with the original (`--old`, default
  the plan's origin: a local build such as `deploy/shadcn-ui/serve-old.sh` on :4000, never a bulk run against a
  deployment). What each side's original did is kept between runs (`.migrate/cache`, `.migrate/slow-network`,
  `.migrate/probe-reuse`).
- It prints `PASS` or `FAIL` for each route with the reasons, then one line, `verdict: PASS` or `verdict: FAIL`, and
  exits 0 or 1. A route check could not finish for an infrastructure failure, or a probe that stopped, is taken once
  more; if it still has no result it is a FAIL. There is no third outcome.
- A route that is not its template group's representative gets visual, responsiveness, motion and page load on the
  representative, as in the full check; the verdict says which page that is, so name it too when the fix changes the
  layout.
- `--watch` answers again on every save: a part under `parts/` is copied in and the build redone, a converter file
  under `src/convert/` converts again first.
- `--routes '/docs/components/*/combobox'` (a glob) or `--part base-ui/combobox` takes several routes at once, to
  check that a part fix broke no other page. `--part` reads which pages load each part from the last full convert's
  report.

Run the site-wide check (`check.yml` on GitHub) only before a deploy.

`dev` is the quicker, looser loop under `fix`: Markless's dev server and the dead-controls probe alone, in Chromium
at one width (`--control <regex>` for one control, `--widths`, `--full` for the probe's whole sweep, `--build` for a
production build, `--check` to add `check --only probes`). Use it while you look for the cause; use `fix` for the answer.

## Libraries that draw their own UI

`plan --source` decides, for every library that draws its own UI into the page (AG Grid, Handsontable,
Chart.js, ECharts, Monaco, Leaflet, Three.js, or an installed package found writing DOM), whether the new
app ports the parts the app uses or uses the library directly, and prints the decision with its reason in
the plan output, `libraries.json` (`decision`), `behaviour.md` and the run report. A framework wrapper
(ag-grid-react, react-chartjs-2, @monaco-editor/react) is always replaced by a Markless port of what the
app uses: React or another UI framework never ships in the Markless app. The library underneath (decided
together with its wrappers, from their combined use) follows the first rule that applies:

1. Set in `.migrate/overrides.json` (`{ "libraries": { "chart.js": "port" } }`, `"port"` or `"direct"`).
2. It draws into a canvas or WebGL (from the catalog, or its code: a WebGL context, or a 2D canvas painted
   20 times or more, not one only measuring text): used directly, because check sees only its pixels.
3. Its behaviour is text editing, or dragging, panning and zooming (editors, maps, carousels): used
   directly, because check's journeys do not perform it.
4. The app uses more than 120 of its names (exports, props, options, keys of the data passed, members and
   fields read; AG Grid in the Devtron panel uses 74): used directly.
5. Its main entry is no bigger than about 1 KB per used name: used directly, since a port would not run
   less code.
6. Otherwise the used parts are ported (`markless-migrate parity`).

A library used directly is created from an `onVisible` handler (or `onIdle`) on the element it draws
into, imported there with `import()`, so it never loads with the page.

## Certified library ports

Some libraries are ported once in Markless Migrate rather than once per site: `src/library/ports/<library>/`
holds a Markless port (no React and no copy of the library) that renders the library's own markup and
attributes, so the old classes and selectors work unchanged. Today that is `@radix-ui/react-dialog` and
`@radix-ui/react-alert-dialog` 1.1.15, which shadcn/ui's dialog, sheet, alert dialog and command dialog wrap.
`plan --source` classes such a library `ported` and maps each export the app uses, directly or through a
local kit, to the port's component; a prop the port does not cover is named with the site that passes it.
`parity <library>` copies the port into the new app's `lib/ports/<library>/` with a `<module>.behaviour.md`
listing every export, the props each component covers and what the app uses. A copied file carries the
hash of what was copied, so the next `parity` upgrades an untouched copy and keeps an edited one.
`src/library/ports/index.ts` (`PORTS`) is the machine-readable list of parts and props each port covers.

`test/e2e/radix-dialog-port.test.ts` certifies the port against the real library: the same page is built
with both (`fixtures/radix-dialog-react`, `fixtures/radix-dialog-markless`) and driven through generated
action sequences (clicks on the trigger and the close controls, clicks inside and outside, Escape, Tab,
Shift+Tab, reopening from script during the exit animation), with the animation clock stopped between
actions and moved one animation end at a time. After each action, halfway through the wait after it, at
the end of the wait and in the two frames after each element's own animation ends, both pages must show
the same elements, attributes, opacity and transforms, exposure to assistive technology, body attributes,
focus guards, scroll lock and focus. `DIALOG_SEQUENCES` sets how many sequences run (100 by default).

## Third-party embeds

A YouTube or Vimeo player, an X, Bluesky or Mastodon post, a GitHub star button or gist, a link card, or any
other site's iframe or widget becomes a Markless component in real markup: the embed's real text, images and CSS,
fed by its real data, with nothing loaded from the provider until a visitor activates it. Activation loads the
original embed unchanged in its place, or leads where the embed leads. Each embed goes through the same loop as a
page:

- **Detect.** `plan` (and `usage`) write `.migrate/embeds.json`: every embed on every page, by provider, read
  from frames by address (`youtube.com/embed/<id>`, `iframe.mediadelivery.net/embed/...`, any other site's
  frame by its host), loader scripts (`platform.twitter.com/widgets.js`, `buttons.github.io/buttons.js`, the
  YouTube iframe API), provider markup (`blockquote.twitter-tweet`, `a.github-button`,
  `blockquote[data-bluesky-uri]`) and click-to-load facades the old site already uses (lite-youtube-embed,
  react-lite-youtube-embed). `markless-migrate embeds` prints them by route.
- **Keep, with the reason.** An embed stays exactly as it is when it must be live at load (chat widgets, live
  streams, timelines), plays at load (`autoplay`), is driven by the page's own code (`enablejsapi=1`, a loader with
  no placeholder), shows the signed-in visitor's own state (comments, sign-in, captchas, payments), is an ad, or
  its provider's terms forbid recreating it (Spotify, Google Maps). `upgrade` measures what each kept embed costs:
  bytes, requests, FCP and LCP on a phone with the CPU slowed 4x, with it and with its hosts blocked.
- **Study.** `markless-migrate embeds study` loads each old page, lets the embed settle and writes
  `.migrate/embeds/<id>/`: pictures at rest, hovered and focused, at desktop and mobile in light and dark; the
  settled markup and every visible element with its box and styles (only where the provider's terms allow reading
  it: X forbids scraping, so an X post is rebuilt from its oEmbed answer alone); what a click does; and its data from
  the provider's oEmbed endpoint or official API (YouTube oEmbed, Vimeo oEmbed, X oEmbed, Bluesky's public AppView,
  a Mastodon server's statuses API, GitHub's REST API, a page's Open Graph tags where its robots.txt allows),
  cached for a day.
- **Write.** `run` gives the agent each embed's study and plan. A provider with a pre-built adapter (the result of
  this loop, kept for every site) is installed with `markless-migrate embeds install <adapter>`, which copies a
  certified component into `lib/embeds/` and its data into `lib/embeds/data.json`. Any other provider (Bunny
  Stream, a GitHub Sponsors button) gets a component the agent writes from the study. `run --only embeds` (and
  `check --only embeds`) compares the embeds alone and asks the agent for changes to them and what puts them in
  place alone, so a site's other differences cannot pull it off course.
- **Check.** The embed step of `check` (on by default; `--no-embeds` leaves it out) compares every old embed
  with what the new page has in its place, a component marked `data-markless-embed="<id>"` or the same embed kept:
  pixel for pixel at rest, hovered and focused, at desktop and mobile in light and dark, with two old loads giving
  the noise; then it activates both by a click on the middle and by Enter on the first control, and compares what
  loads in its place, whether media plays, and where it leads. The old, new and diff images go to
  `.migrate/embeds/<id>/check/` and into the report. A value a component shows that the provider has moved since
  (a star count) is accepted automatically only when every other pixel matches. An embed shared by many pages is
  checked once per run.

Adapters: `github-button` (buttons.js's star, fork, watch and follow buttons, in light and dark) and `youtube`
(YouTube's player before it plays, promoted from the component `run` wrote for vite.dev; activation loads the page's
own frame, playing). Vimeo, X, Bluesky, Mastodon, gists and link cards have their detection, keep rules and data
sources in place and go through the same loop until an adapter is promoted. The provider catalog is
`src/embed/providers.ts`.

### Text written by the visitor's platform

Some sites write text by the visitor's platform: a shortcut shown as "Cmd+O" on a Mac and "Ctrl+O" elsewhere. A port
converted on one machine would otherwise carry that machine's text to every visitor. Convert reads, with the analyzer, which
routes' code reads the platform (`src/source/platform.ts`: `navigator.platform`, `navigator.userAgent` and
`navigator.userAgentData`, in the module graph of the route's source file and the layouts around it, through the site's own
modules, its tsconfig aliases and its workspace packages; third-party packages are not followed). Only those routes are
recorded under the `platforms` kind (`src/convert/platforms.ts`): the page loaded as the machine convert runs on and as a Mac,
Windows, Linux and an iPhone. Platforms that saw the same text form a class, and the words that differ between classes are
learned ("Cmd" and "Ctrl"). From then on every text the port writes that holds such a word is written once per class, a span
each (`src/convert/platform-text.ts`), and the pages of those routes get a head script that marks `<html>` with the visitor's
class from `navigator.platform` and inserts the rule that hides the other classes, before the first paint. A platform none of
the pinned ones matches is taken as Linux. Words are learned from the page as loaded: a hidden state's text is written by
platform when it uses the same words. With scripts off, every class's text shows.

### What a recording kind's key holds

Each kind of recording is kept under its version: the declaration closure of its recorders, and of the part of convert's own code that makes its recordings (`src/convert/record-facts.ts`). A kind made by several recorders (`toggles`, `reveals`) is kept recorder by recorder, as `<kind>.<recorder>` (`toggles.captureCarousels`). So an edit to one recorder makes only the routes that recorder records stale: measured on run 48192867687's store, carousels are recorded on 4 routes and charts on 80, while forms, switches and toggle groups are recorded on all 575. The orchestration part of the key is `record` and every local of convert it reaches, and for each call of the kind, the code that makes the browser the call hands its recorder (`guarded`, the relauncher), plus an adapter written in place. It is not every statement around the calls. Code that computes the data a recorder is handed is covered by that data, which is in the recording's directory key. Code that reads what recordings found makes no recording. A declaration that runs code at load, but that none of the kind's code reads (a table of parts built at load), is apart from the key. If the kind's code reads module state that such a declaration, or one of convert's setup statements, sets, the key holds that code after all (`MODULE_STATE`, record-reads.ts).

### Carrying recordings across a change of shared helpers

Some declarations are run by at least three quarters of the recording keys: opening and freezing a page, the visitor's environment, font tracking, the packages those load. These are shared helpers. Each kind's version also has a core, which is the same hash without them (`KindVersion.core`, record-key.ts). When a kind's version changed but its core did not, only shared helpers changed. Then the run does not record that kind again everywhere. It does this instead (`pipeline.ts splitRoutes`, the `carry-audit` and `carry-decide` jobs):

1. For each such kind, it records a stratified sample again from nothing: every route when the kind covers 21 or fewer, otherwise a tenth and never fewer than 10. Each recorder of toggles and reveals is a kind of its own.
2. It converts the sample twice, once from the fresh recordings and once from the kept ones carried to the new version, and compares what is emitted, as the reuse audit does.
3. If the sample converts the same, every other route of the kind is carried. Its recordings are read where they were made and marked in the visit as "carried, not re-observed", with the changed helpers named. If any sample shard converts otherwise, the kind is stale on every route and nothing is carried.
4. Carried recordings are paid down. Every later run records a seeded 5 percent of them again (other ones each run, so all are re-observed within about 20 runs). If one converts otherwise, the run fails and every carried recording of its kinds is discarded (`discard-carried`).

A change to a recorder itself changes its core and is never carried. The run summary and CI's Reuse impact job count carried recordings apart from reused ones. The check is the backstop either way: it compares the port with the original independently of convert's recordings, so a wrong carried recording shows as a red row.

### The reuse audit

Every pipeline run that reuses recordings checks a seeded 5 percent of the routes it reused whole (`pipeline.ts auditPick`, seeded by the run id, at least one route). The `capture-audit` job records those routes again from nothing under the same keys and lists, byte for byte, the recordings that differ (`audit-compare`). Some recordings differ on every capture, because they hold wall-clock times (prefetch's request timings). The job then converts the routes twice, once from the fresh recordings and once from the kept ones, and compares what is emitted (`scripts/convert-diff.ts`, convert's own `.migrate` state aside). If anything emitted differs, the job and the run fail and name the routes: the key missed something those recordings depend on.

A palette's choices are recorded once for every route that shows the same control and options, on the first of them by path, under that route's key (`ONCE_FOR_MANY` in `pipeline.ts`). An audited route converted alone records them on itself, under its own key. So the audit compares such a directory byte for byte with the kept copy where the kept store holds it, and otherwise lists it as a note, not a difference: the whole-site convert recorded it on another route, which the audit compares when it samples that route.

Every recorder reads what a use did once it has come to rest (`atRest`, `src/convert/settle.ts`): at least three animation frames, and no change to the document in the last three. A chart a use gave other data redraws for 1.5 s, past the use's settle, and a Base UI popup drops its starting style a frame after it mounts. During a use, the CSS animations it starts end as they start, so a script that measures the page (floating-ui placing a tooltip beside a trigger in a sheet still sliding in) measures it where it comes to rest. Read part way, two recordings of one route from nothing held different values.

### What a whole-site convert reused

The store is one artifact (`pl-<site>-recordings`) per run that saved it, which the next run on any branch reads, newest first. No run overwrites another's saved store, and each store names in `lineage.json` every saved store it has merged. Before keying, and again before saving, a run merges in every saved store its lineage does not hold (`pipeline.ts store-gather`), newest first. So two runs that save at once lose neither run's captures: neither sees the other, both stay saved, and the next run merges both. When the start of a run merged any, it saves the merge as `pl-<site>-recordings-read` in the run, for its own jobs to read. Each route's visit remembers the recordings of each kind at up to four versions (`KEPT_VERSIONS`, `src/convert/record-key.ts`), and pruning keeps every version a current page's visit remembers. So a branch whose recorder differs does not throw away main's recordings: when main runs again, its kinds are held at main's version and nothing is captured again. The store's layout version (`RECORDING_VERSION`) is not part of any kind's version. Bumping it empties the store, so bump it only when a store of the old layout cannot be read, and never to make a recording again: a kind's recordings go stale only when its recorders' code changes.

Every pipeline run that converts accounts for its recordings (`pipeline.ts reuse-account`): for each kind, how many routes' recordings were reused from the store the run started from, and why each other one was made again. A recording counts as reused when every directory its route's visit names was already in the store and the run wrote nothing into it. The reasons a recording is made again are `new` (never recorded), `page` (the old page answered otherwise), `code` (the kind's recorder version changed) and `given` (same page and version, but the data handed to the recorder changed). Two more reasons are defects: `lost` (the store dropped a directory its visit still names) and `rewritten` (a recorder wrote again into a directory kept under the same key). The emit job prints the account to the run summary. Then the report job, which runs last once every result is uploaded, prints the totals and fails the run on any defect (`pipeline.ts reuse-audit`). On main, a whole-site run also publishes the store's coverage (each route's kinds and capture seconds) to the release `reuse-coverage`, which CI's Reuse impact job counts against.

## After the migration: upgrade

Once the routes are green, `markless-migrate upgrade --new <origin>` measures what the port kept and what it
ported, and suggests what to change; nothing is applied.

- **Kept libraries.** For each JavaScript-only library the new app imports, per route at 4x CPU on a
  phone-sized page: bytes downloaded, JS run at load (V8 coverage), main-thread time at load (a CPU profile),
  and the first use of its own controls (elements whose listeners run its code), or, when the page loads it
  only on demand, the first use of the control that loads it. Its code is found in Markless chunks by the
  build's `byte-attribution.json`, in other scripts by the string literals and property names they share with
  the library's installed code, and in other files (a `.wasm`) by content hash. Each entry gives the measured
  cost, what the app uses of it, the expected saving against a port of the used names (about 1 KB each), the
  risk (a library that draws into a canvas or WebGL is high: check sees only its pixels) and the size.
- **Headless swaps.** For each headless library the old site used (Radix, Reka/Radix Vue, Headless UI, Base UI,
  React Aria, Ark, Melt, Bits...) that the migration ported (`lib/parity/<library>`), the parts, props, states
  (the exact `data-*` values and `--radix-*` properties the old CSS reads), keys, ARIA and behaviours the site
  uses are compared with the matching `@markless/ui` family, read from its API manifest and its own source
  (`--ui <dir>`, or the app's installed package). A swap is suggested only when every row is covered; otherwise
  it is "not yet: missing ...", which is also the list of what the family lacks.

- **Font preloads.** When a page's largest text (its LCP element) paints with a web font the page finds only
  once its stylesheet has arrived and been parsed, and nothing preloads it, `upgrade` measures the page with
  Lighthouse mobile as it is and with `<link rel="preload" as="font" crossorigin>` added after its charset,
  both through the same local proxy so only the preload differs (`--load-runs` a side, as in check's `load`),
  with slow 4G and the CPU slowdown applied for real. It is suggested only when the LCP comes sooner beyond noise
  for that real load, with the measured saving. PageSpeed Insights' simulated score of the same pair is measured
  too and shown beside it, but never decides: a preload the simulation credits can still delay the stylesheet the
  first paint waits for. `--no-load` leaves it out.

`upgrade accept <id>` writes `.migrate/upgrades/<id>.md`, the agent's task. An accepted entry goes through the
same pipeline: `check --old <pre-upgrade build> --new <upgraded build> --all` must be green on every route.

## Recording one page on its own: upgrade record

`check` needs an old side and a new side and keeps only the differences. To look at one page on its own, for
example a docs demo before anyone is shown it, use:

```bash
markless-migrate upgrade record --new http://localhost:4800 --route /concepts/events --scope .result --scope figure --leave .cm-editor
```

- Only what matches `--scope` is touched: nothing outside it is clicked, hovered, focused or typed into. A match
  that holds another match gives way to the inner one (a figure wrapping a playground is recorded as its result).
  `--leave` keeps controls inside a scope alone (an embedded code editor). The command refuses to run without
  `--scope`.
- Every control in a scope is used as a person would: a click, Enter, Space, three quick presses and a press while
  the first one still animates; drag, hold and wheel for anything with a grab, move or resize cursor; drag, arrow
  keys, Home and End for sliders; typing into text fields; a tap at 390 px on a touch phone page.
- Each use records whether the scope changed by 300 ms and by 2 s (its pixels, outside what moves on its own at
  rest, its text and its accessibility tree), what changed, the sounds the page played (by file), console errors and
  failed requests, with a filmstrip of four frames.
- Flags: `dead` (no use changed anything), `number-only` (only a number changed, the picture did not),
  `label-mismatch` (the label promises motion, such as "Shake", and the picture did not move), `first-press-lost`,
  `stuck` (a state no control leaves), `unreachable` (no point of the control takes the pointer), `silent` (no
  sound while its sibling controls play one), `touch-dead`, `console-error`, `failed-request` and `tab-trap`.
  `record.md` lists the first six at the top.
- Per scope: shots at rest in light and dark at 1280 and 390 px, axe, the Tab order, and whether Tab can leave
  every control (checked against stand-ins put at the scope's edges, so nothing outside is focused).
- A scope's controls are shared across pages working side by side, three per page (`--parallel` caps the pages,
  default 10), and at most three pages load at once, so a dev server is not swamped. A use during which the server
  stopped answering or reloaded the page is made again once it answers, and is noted, not judged. `--budget` caps the
  seconds spent using controls (default 120); what is left is listed as not used.
- Writes `.migrate/record/<route>/record.json` and `record.md`, with the shots beside them. `--against <dir>`
  compares the run with a kept record (a copy of that folder): what each use changed, flags, sounds, axe, Tab order
  and the shots at rest. There is no verdict.

What it cannot see: whether a change is the right one (it reports that something moved, not that the right thing
moved), sound it can only name by file (audio is muted), and states reached only by a sequence of several
different controls.

