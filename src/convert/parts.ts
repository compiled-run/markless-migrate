import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { copyFile, mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { attr, childrenOf, elementChildren, isElement, walk, type Element } from './dom.ts';
import type { Binding } from './tsrx.ts';
import { APPLE_KEY, CTRL_KEYS } from '../../parts/docsearch.ts';
import { LAYER_OPEN_ATTRIBUTE, LAYER_OPEN_EVENT } from '../../parts/open-state.ts';
import { GIVEN_ATTRIBUTE, SERVER_INVALID_ATTRIBUTE } from '../../parts/radix/form.ts';
import { SLIDER_VALUE_EVENT } from '../../parts/slider.ts';
import { unwrap, type N } from '../source/js.ts';
import { moduleEdges } from '../code-closure.ts';
import { PART_MARK } from './compositions.ts';
import type { PartResolver, PartUsage } from './usage.ts';

/** The Markless ports of library behaviour, each written once and used on every site whose markup shows that library. */
export const PARTS_DIR = fileURLToPath(new URL('../../parts/', import.meta.url));
/** Where convert puts the used library ports and their registries in the app. */
export const APP_PARTS_DIR = 'lib/parts';
/** The folder under it of the registries, each listing the ports a set of pages uses, which those pages' markup imports. */
export const PARTS_REGISTRIES = 'registries';

/** The framework-agnostic packages the ports run on, at the versions the ported libraries were certified with. */
export const PART_DEPENDENCIES: Readonly<Record<string, string>> = { '@floating-ui/dom': '1.7.6', '@internationalized/date': '3.12.3', '@tanstack/table-core': '9.0.0', 'd3-shape': '3.2.0' };
// A package only some ports import is added to the app only when one of them is used.
const DEPENDENCY_USERS: Readonly<Record<string, readonly string[]>> = { '@internationalized/date': ['react-aria/calendar'], '@tanstack/table-core': ['tanstack-table'], 'd3-shape': ['recharts-motion'] };

export type PartEvent = 'click' | 'keydown' | 'pointerover' | 'pointerout' | 'pointerdown' | 'focusin' | 'focusout' | 'contextmenu' | 'input' | 'submit';

export interface Port {
	/** The port's module under `parts/`, without `.ts`. */
	readonly module: string;
	/** The package the port replaces, as the old source imports it. */
	readonly library: string;
	/** The exports it implements, as the source names them off the package. */
	readonly exports: readonly string[];
	readonly events: readonly PartEvent[];
	/** DOM events whose library answer the port announces with an event of its own once the library would call the app (a questionnaire's checked submit). */
	readonly announces?: Readonly<Record<string, string>>;
	/**
	 * Controlled props whose every change the port announces with an event of its own on the part's element, its detail
	 * the library's next value; `list`: the values as a list, which a library given one value calls back with the first of.
	 */
	readonly changes?: Readonly<Record<string, { readonly event: string; readonly list?: true }>>;
	/**
	 * Controlled props of its `roots`, which render no element (a dialog's Root), the port follows from the app's state:
	 * written as `attribute` on each element whose handler sets that state, where the port announces its own changes with `event`.
	 */
	readonly follows?: { readonly roots: readonly string[]; readonly props: Readonly<Record<string, { readonly attribute: string; readonly event: string }>> };
	/**
	 * Among the parts the source renders with an element's `data-slot`, whether this element is this library's: the markup
	 * contract tells Radix's tab from Base UI's when a site renders both. The source decides the part; this only places it.
	 */
	locate(el: Element): boolean;
	/** Other modules under `parts/` it imports. */
	readonly needs?: readonly string[];
	/**
	 * For a library whose parts carry no `data-slot` (@qwik-ui/headless): the element its own markup contract marks as
	 * this port's, which places the port on a site whose source imports the library.
	 */
	readonly markup?: (el: Element) => boolean;
	/**
	 * Elements the port finds by the library handler they run on the old page (a Qwik handler's source file, from the old
	 * build's q-manifest.json), marked with `mark` because the library writes nothing else on them (Qwik UI's Modal.Close).
	 */
	readonly handlers?: readonly { readonly origin: RegExp; readonly mark: string }[];
	/**
	 * Props a Qwik library keeps only in a component's context in the page's paused state (an object with its `localId`),
	 * written on the element whose id `element` gives: `props` maps each prop to the attribute the port reads.
	 */
	readonly qwikContext?: QwikContextProps;
	/**
	 * For a site that renders the library's parts with markup of its own and no `data-slot`: the trigger the source renders
	 * (`export`), known by the library's own markup contract, marked as `part` for the port.
	 */
	readonly bare?: readonly { readonly export: string; readonly part: string; readonly locate: (el: Element) => boolean }[];
	/** Exports that render their children alone, with no element of their own (a toast Provider). */
	readonly fragments?: readonly string[];
	/** Exports whose element sits inside markup the library renders around it, which the page shows in its place (a toast Viewport's region). */
	readonly wrapped?: readonly string[];
}

export interface QwikContextProps {
	readonly element: (localId: string) => string;
	readonly props: Readonly<Record<string, string>>;
}

const slot = (el: Element) => attr(el, 'data-slot') ?? '';

// A layer's generated ids are renamed from its content (layer-ids.ts layerIds): which library generated one is still read
// from the id it had.
const generated = new WeakMap<Element, string>();
export function renamedFrom(el: Element, id: string): void {
	if (!generated.has(el)) generated.set(el, id);
}
const idOf = (el: Element) => generated.get(el) ?? attr(el, 'id') ?? '';
// Select and Combobox roots render a hidden input after their parts, under the generated id an author's id replaces on the trigger.
function beforeBaseInput(el: Element): boolean {
	const siblings = el.parentNode ? elementChildren(el.parentNode) : [];
	return siblings.slice(siblings.indexOf(el) + 1).some((s) => s.tagName === 'input' && /^base-ui-.*-hidden-input$/.test(idOf(s)));
}
const base = (el: Element) => el.attrs.some((a) => a.name.startsWith('data-base-ui')) || /^base-ui-/.test(idOf(el)) || beforeBaseInput(el);
// Radix writes data-state on its parts (a closed tooltip's trigger carries nothing else); Base UI, cmdk and React Aria never do.
const radix = (el: Element) => /^radix-/.test(generated.get(el) ?? '') || el.attrs.some((a) => a.name.startsWith('data-radix-') || a.name === 'data-state' || ((a.name === 'id' || a.name === 'aria-controls') && a.value.startsWith('radix-'))) || radixToastList(el);
// Radix's toast viewport writes nothing of its own on its list: it is the focusable list in the focusable region it renders.
function radixToastList(el: Element): boolean {
	const parent = el.parentNode;
	return el.tagName === 'ol' && attr(el, 'tabindex') === '-1' && !!parent && isElement(parent) && attr(parent, 'role') === 'region' && attr(parent, 'tabindex') === '-1';
}

// Base UI's ScrollArea writes its generated id only as data-id, on the viewport and scrollbars.
const ids = (el: Element) => [generated.get(el) ?? '', ...el.attrs.filter((a) => a.name === 'id' || a.name === 'data-id' || a.name.startsWith('aria-')).map((a) => a.value)].join(' ');
// The markup each library writes on every part it renders, so a part of one is never taken for another's.
const SIGNATURES: Readonly<Record<string, (el: Element) => boolean>> = {
	cmdk: (el) => el.attrs.some((a) => a.name.startsWith('cmdk-')),
	'radix-ui': radix,
	'@base-ui/react': (el) => el.attrs.some((a) => a.name.startsWith('data-base-ui')) || /\bbase-ui-/.test(ids(el)) || beforeBaseInput(el),
	'react-aria-components': (el) => el.attrs.some((a) => a.name === 'data-rac' || a.name.startsWith('data-react-aria')) || /react-aria/.test(ids(el)),
};

/** The source's candidates an element can be: those of the library whose markup it carries, or, carrying none, of the libraries that write no signature. */
function narrow(el: Element, candidates: readonly PartUsage[]): PartUsage[] {
	const signed = Object.entries(SIGNATURES).filter(([, test]) => test(el)).map(([lib]) => lib);
	return candidates.filter((c) => (signed.length ? signed.includes(c.library) : !(c.library in SIGNATURES)));
}

// @qwik-ui/headless writes no data-slot; each part is known by the markup Qwik UI renders for it (data-qui-*, its ids).
const quiFloating = (el: Element) => attr(el, 'data-floating') !== undefined && attr(el, 'popover') !== undefined;
const QWIK_UI = '@qwik-ui/headless';

// A Radix trigger of a layer: its data-state, aria-haspopup naming the layer and no role (a menubar's or submenu's is a menuitem).
const radixTrigger = (el: Element, popup: string) => radix(el) && attr(el, 'data-state') !== undefined && attr(el, 'aria-haspopup') === popup && attr(el, 'role') === undefined;

const followsOpen = (...roots: string[]) => ({ roots, props: { open: { attribute: LAYER_OPEN_ATTRIBUTE, event: LAYER_OPEN_EVENT } } });

export const PORTS: readonly Port[] = [
	// Radix Tabs are Markless state (convert's TabsPlan); the part is only the roving focus the triggers' keydown calls.
	{ module: 'radix/roving', library: 'radix-ui', exports: ['Tabs.Root', 'Tabs.List', 'Tabs.Trigger', 'Tabs.Content', 'ToggleGroup.Root', 'ToggleGroup.Item', 'RadioGroup.Root', 'RadioGroup.Item'], events: ['pointerdown', 'focusin', 'keydown'], locate: (el) => radix(el) },
	{ module: 'radix/dialog', library: 'radix-ui', needs: ['radix/dialog-engine'], exports: ['Dialog.Root', 'Dialog.Trigger', 'Dialog.Content', 'Dialog.Overlay', 'Dialog.Close', 'AlertDialog.Root', 'AlertDialog.Trigger', 'AlertDialog.Content', 'AlertDialog.Cancel', 'AlertDialog.Action'], events: ['click'], follows: followsOpen('Dialog.Root', 'AlertDialog.Root'), locate: (el) => radix(el), bare: [{ export: 'Dialog.Trigger', part: 'dialog-trigger', locate: (el) => radixTrigger(el, 'dialog') }, { export: 'AlertDialog.Trigger', part: 'alert-dialog-trigger', locate: (el) => radixTrigger(el, 'dialog') }] },
	{ module: 'cmdk', library: 'cmdk', exports: ['Command', 'Command.Input', 'Command.List', 'Command.Item', 'Command.Group', 'Command.Empty'], events: ['input', 'keydown', 'pointerover', 'click', 'focusin', 'focusout'], locate: () => true, needs: ['choices'] },
	{ module: 'radix/popover', library: 'radix-ui', needs: ['layer', 'popper', 'presence', 'aria-hidden', 'remove-scroll'], exports: ['Popover.Root', 'Popover.Trigger', 'Popover.Content', 'Popover.Portal', 'Popover.Anchor', 'Popover.Close'], events: ['click'], locate: (el) => radix(el), bare: [{ export: 'Popover.Trigger', part: 'popover-trigger', locate: (el) => radixTrigger(el, 'dialog') && attr(el, 'aria-controls') !== undefined }] },
	{ module: 'radix/dropdown-menu', library: 'radix-ui', needs: ['layer', 'popper', 'presence', 'aria-hidden', 'remove-scroll'], exports: ['DropdownMenu.Root', 'DropdownMenu.Trigger', 'DropdownMenu.Content', 'DropdownMenu.Item', 'Menubar.Root', 'Menubar.Menu', 'Menubar.Trigger', 'Menubar.Content', 'Menubar.Item'], events: ['pointerdown', 'click', 'pointerover', 'pointerout', 'focusin', 'keydown'], locate: (el) => radix(el), bare: [{ export: 'DropdownMenu.Trigger', part: 'dropdown-menu-trigger', locate: (el) => radixTrigger(el, 'menu') }] },
	{ module: 'base-ui/popover', library: '@base-ui/react', exports: ['Popover.Root', 'Popover.Trigger', 'Popover.Popup', 'Popover.Positioner', 'Popover.Portal', 'Popover.Close'], events: ['click'], locate: base, needs: ['base-ui/popup', 'base-ui/positioner', 'base-ui/transition'] },
	{ module: 'base-ui/menu', library: '@base-ui/react', exports: ['Menu.Root', 'Menu.Trigger', 'Menu.Popup', 'Menu.Item'], events: ['pointerdown', 'click', 'pointerover', 'keydown'], locate: base, needs: ['base-ui/popup', 'base-ui/positioner', 'base-ui/transition'] },
	{ module: 'base-ui/tooltip', library: '@base-ui/react', exports: ['Tooltip.Root', 'Tooltip.Trigger', 'Tooltip.Popup'], events: ['pointerover', 'pointerout', 'pointerdown', 'focusin', 'focusout'], locate: base, needs: ['base-ui/popup', 'base-ui/positioner', 'base-ui/transition'] },
	{ module: 'radix/select', library: 'radix-ui', needs: ['layer', 'popper', 'presence', 'aria-hidden', 'remove-scroll'], exports: ['Select.Root', 'Select.Trigger', 'Select.Value', 'Select.Content', 'Select.Viewport', 'Select.Item', 'Select.ItemText', 'Select.ItemIndicator', 'Select.Group', 'Select.Label', 'Select.Separator', 'Select.Icon', 'Select.Portal', 'Select.ScrollUpButton', 'Select.ScrollDownButton'], events: ['pointerdown', 'click', 'keydown'], locate: (el) => radix(el) },
	{ module: 'slider', library: 'radix-ui', exports: ['Slider.Root', 'Slider.Track', 'Slider.Range', 'Slider.Thumb'], events: ['pointerdown', 'keydown'], changes: { value: { event: SLIDER_VALUE_EVENT, list: true } }, locate: (el) => radix(el) || attr(el, 'data-slot')?.startsWith('slider') === true },
	{ module: 'slider', library: 'react-aria-components', exports: ['Slider', 'SliderTrack', 'SliderThumb', 'SliderFill'], events: ['pointerdown', 'keydown'], changes: { value: { event: SLIDER_VALUE_EVENT, list: true } }, locate: () => true },
	{ module: 'slider', library: '@base-ui/react', exports: ['Slider.Root', 'Slider.Control', 'Slider.Track', 'Slider.Indicator', 'Slider.Thumb'], events: ['pointerdown', 'keydown'], changes: { value: { event: SLIDER_VALUE_EVENT, list: true } }, locate: (el) => base(el) || el.attrs.some((a) => a.name.startsWith('data-base-ui-slider')) },
	{ module: 'radix/tooltip', library: 'radix-ui', needs: ['layer', 'popper', 'presence', 'aria-hidden', 'remove-scroll'], exports: ['Tooltip.Root', 'Tooltip.Trigger', 'Tooltip.Content', 'Tooltip.Portal', 'Tooltip.Provider', 'Tooltip.Arrow'], events: ['pointerover', 'pointerout', 'pointerdown', 'focusin', 'focusout'], locate: (el) => radix(el) || attr(el, 'data-slot') === 'tooltip-trigger' },
	{ module: 'resizable', library: 'react-resizable-panels', exports: ['Group', 'Panel', 'Separator', 'PanelGroup', 'PanelResizeHandle'], events: ['keydown', 'pointerdown', 'pointerover', 'pointerout'], locate: (el) => el.attrs.some((a) => a.name === 'data-group' || a.name === 'data-panel' || a.name === 'data-separator') },
	{ module: 'shadcn/message-scroller', library: '@shadcn/react', exports: ['MessageScroller.Provider', 'MessageScroller.Root', 'MessageScroller.Viewport', 'MessageScroller.Content', 'MessageScroller.Item', 'MessageScroller.Button'], events: ['click', 'keydown'], locate: (el) => slot(el).startsWith('message-scroller') },
	{ module: 'radix/hover-card', library: 'radix-ui', needs: ['layer', 'popper', 'presence', 'aria-hidden', 'remove-scroll'], exports: ['HoverCard.Root', 'HoverCard.Trigger', 'HoverCard.Content', 'HoverCard.Portal'], events: ['pointerover', 'pointerout', 'focusin', 'focusout'], locate: (el) => radix(el) },
	{ module: 'base-ui/combobox', library: '@base-ui/react', exports: ['Combobox.Root', 'Combobox.Input', 'Combobox.Trigger', 'Combobox.Popup', 'Combobox.Positioner', 'Combobox.List', 'Combobox.Item', 'Combobox.Empty', 'Combobox.Portal'], events: ['pointerdown', 'click', 'pointerover', 'input', 'keydown'], locate: base, needs: ['base-ui/popup', 'base-ui/positioner', 'base-ui/transition'] },
	{ module: 'radix/context-menu', library: 'radix-ui', needs: ['layer', 'popper', 'presence', 'aria-hidden', 'remove-scroll', 'radix/dropdown-menu'], exports: ['ContextMenu.Root', 'ContextMenu.Trigger', 'ContextMenu.Content', 'ContextMenu.Item', 'ContextMenu.Portal'], events: ['contextmenu', 'pointerdown', 'click', 'pointerover', 'keydown'], locate: (el) => radix(el) },
	{ module: 'base-ui/navigation-menu', library: '@base-ui/react', exports: ['NavigationMenu.Root', 'NavigationMenu.List', 'NavigationMenu.Item', 'NavigationMenu.Trigger', 'NavigationMenu.Content', 'NavigationMenu.Portal', 'NavigationMenu.Positioner', 'NavigationMenu.Popup', 'NavigationMenu.Viewport'], events: ['pointerover', 'pointerout', 'click', 'keydown'], locate: base, needs: ['base-ui/popup', 'base-ui/positioner', 'base-ui/transition'] },
	{ module: 'base-ui/preview-card', library: '@base-ui/react', exports: ['PreviewCard.Root', 'PreviewCard.Trigger', 'PreviewCard.Popup', 'PreviewCard.Positioner', 'PreviewCard.Portal'], events: ['pointerover', 'pointerout', 'focusin', 'focusout'], locate: base, needs: ['base-ui/popup', 'base-ui/positioner', 'base-ui/transition'] },
	{ module: 'base-ui/context-menu', library: '@base-ui/react', exports: ['ContextMenu.Root', 'ContextMenu.Trigger', 'ContextMenu.Popup', 'ContextMenu.Positioner', 'ContextMenu.Portal', 'ContextMenu.Item'], events: ['contextmenu', 'pointerdown', 'click'], locate: (el) => base(el) || attr(el, 'data-slot') === 'context-menu-trigger', needs: ['base-ui/popup', 'base-ui/positioner', 'base-ui/transition', 'base-ui/menu'] },
	{ module: 'base-ui/dialog', library: '@base-ui/react', exports: ['Dialog.Root', 'Dialog.Trigger', 'Dialog.Popup', 'Dialog.Portal', 'Dialog.Backdrop', 'Dialog.Close', 'AlertDialog.Root', 'AlertDialog.Trigger', 'AlertDialog.Popup', 'AlertDialog.Close', 'Drawer.Root', 'Drawer.Trigger', 'Drawer.Popup', 'Drawer.Close'], events: ['click'], follows: followsOpen('Dialog.Root', 'AlertDialog.Root', 'Drawer.Root'), locate: base, needs: ['base-ui/popup', 'base-ui/positioner', 'base-ui/transition', 'aria-hidden'] },
	{ module: 'base-ui/select', library: '@base-ui/react', exports: ['Select.Root', 'Select.Trigger', 'Select.Value', 'Select.Popup', 'Select.Item'], events: ['pointerdown', 'click', 'pointerover', 'keydown'], locate: base, needs: ['base-ui/popup', 'base-ui/positioner', 'base-ui/transition'] },
	// shadcn's Carousel drives Embla through useEmblaCarousel: the slots its file writes are the call's (usage.ts).
	{ module: 'carousel', library: 'embla-carousel-react', exports: ['default', 'useEmblaCarousel'], events: ['click', 'keydown', 'pointerdown'], locate: (el) => attr(el, 'data-slot') === 'carousel' },
	// input-otp's slots are Markless state (convert's OtpPlan); the part runs the input's handlers and dispatches it.
	{ module: 'input-otp', library: 'input-otp', exports: ['OTPInput'], events: ['focusin', 'focusout', 'input'], locate: () => true },
	{ module: 'textarea-autosize', library: 'react-textarea-autosize', exports: ['default'], events: ['input'], locate: (el) => el.tagName === 'textarea' },
	// sonner's toasts are Markless state (convert's NotifyPlan); the part runs the Toaster's and each Toast's logic.
	{ module: 'sonner', library: 'sonner', exports: ['Toaster', 'toast'], events: [], locate: () => false },
	// Base UI's toasts are Markless state (convert's NotifyPlan); the part runs the store, viewport and each root.
	{ module: 'base-ui/toast', library: '@base-ui/react', exports: ['Toast.Provider', 'Toast.Viewport', 'Toast.Root', 'Toast.Content', 'Toast.Title', 'Toast.Description', 'Toast.Action', 'Toast.Close'], events: [], locate: () => false },
	// recharts' tooltips and active points are Markless state (convert's ChartPlan); the part follows the pointer and keys.
	{ module: 'recharts', library: 'recharts', exports: ['Tooltip'], events: ['pointerover', 'focusin', 'focusout', 'keydown'], locate: () => false, needs: ['recharts-motion', 'recharts-layout', 'clock'] },
	// Radix NavigationMenu: each trigger's viewport and content are rendered beside the list (convert's companions).
	{ module: 'radix/toast', library: 'radix-ui', exports: ['Toast.Provider', 'Toast.Viewport', 'Toast.Root', 'Toast.Title', 'Toast.Description', 'Toast.Action', 'Toast.Close'], events: ['keydown', 'focusin'], fragments: ['Toast.Provider'], wrapped: ['Toast.Viewport'], locate: (el) => radix(el), bare: [{ export: 'Toast.Viewport', part: 'toast-viewport', locate: radixToastList }] },
	{ module: 'radix/navigation-menu', library: 'radix-ui', needs: [], exports: ['NavigationMenu.Root', 'NavigationMenu.List', 'NavigationMenu.Item', 'NavigationMenu.Trigger', 'NavigationMenu.Content', 'NavigationMenu.Link', 'NavigationMenu.Viewport', 'NavigationMenu.Indicator'], events: ['click', 'pointerover', 'pointerout', 'keydown', 'focusin'], locate: (el) => radix(el) },
	// Radix ScrollArea: the scrollbars it mounts on hover are rendered hidden in the area (convert's companions).
	{ module: 'radix/scroll-area', library: 'radix-ui', needs: [], exports: ['ScrollArea.Root', 'ScrollArea.Viewport', 'ScrollArea.Scrollbar', 'ScrollArea.ScrollAreaScrollbar', 'ScrollArea.Thumb', 'ScrollArea.ScrollAreaThumb', 'ScrollArea.Corner'], events: ['pointerover', 'pointerdown'], locate: (el) => radix(el) || attr(el, 'data-slot') === 'scroll-area' },
	// Base UI ScrollArea: the scrollbars are in the page; the part sizes and moves the thumbs and takes the presses and wheel on them.
	{ module: 'base-ui/scroll-area', library: '@base-ui/react', exports: ['ScrollArea.Root', 'ScrollArea.Viewport', 'ScrollArea.Content', 'ScrollArea.Scrollbar', 'ScrollArea.Thumb', 'ScrollArea.Corner'], events: ['pointerover', 'pointerdown', 'focusin'], locate: (el) => attr(el, 'data-slot')?.startsWith('scroll-area') === true },
	// Radix Collapsible and Accordion are Markless state (convert's DisclosurePlan); the part measures and ends exits.
	{ module: 'radix/disclosure-motion', library: 'radix-ui', needs: ['panel-motion'], exports: ['Collapsible.Root', 'Collapsible.CollapsibleTrigger', 'Collapsible.CollapsibleContent', 'Collapsible.Trigger', 'Collapsible.Content', 'Accordion.Root', 'Accordion.Item', 'Accordion.Header', 'Accordion.Trigger', 'Accordion.Content'], events: [], locate: (el) => radix(el) },
	// react-day-picker calendars are Markless state with handlers on their root (day-picker.ts DayPickerPlan places the
	// module); the part only prevents the keys DayPicker handles on a day.
	{ module: 'day-picker', library: 'react-day-picker', exports: ['DayPicker'], events: ['keydown'], locate: () => false },
	// Base UI Collapsible and Accordion are Markless state (convert's InsertedDisclosurePlan); the part measures and ends exits.
	{ module: 'panel-motion', library: '@base-ui/react', exports: ['Collapsible.Root', 'Collapsible.Trigger', 'Collapsible.Panel', 'Accordion.Root', 'Accordion.Item', 'Accordion.Header', 'Accordion.Trigger', 'Accordion.Panel'], events: [], locate: base },
	// DocSearch is found by the button it renders, on sites with or without source; usage.json carries its config, and it runs from the document's head.
	{ module: 'docsearch', library: '@docsearch/react', exports: ['DocSearch'], events: [], locate: (el) => isDocSearchButton(el) },
	// Radix Form's messages are templates convert's RadixFormPlan places; the part validates each control as FormControl does.
	{ module: 'radix/form', library: 'radix-ui', exports: ['Form.Root', 'Form.Field', 'Form.Label', 'Form.Control', 'Form.Message', 'Form.Submit'], events: [], locate: () => false },
	// A form the old page's script handled does not submit: Markless's own onSubmit is not resumed on every page (LOG, bug 14).
	{ module: 'form', library: 'markless-migrate', exports: [], events: ['submit'], locate: () => false },
	// Form-library forms (react-hook-form, TanStack Form, Formisch): each field's errors are Markless state (convert's
	// FormPlan); the part runs the library's timing and the site's schema.
	{ module: 'form-library', library: 'markless-migrate', exports: [], events: ['input', 'click', 'keydown', 'submit', 'focusout'], locate: () => false },
	// React Aria Components: each part's markup carries data-rac, so the library is known; the parts act on what the
	// captured overlay holds (its trigger's id is its layer's key).
	{ module: 'react-aria/select', library: 'react-aria-components', exports: ['Select', 'SelectValue', 'ListBox', 'ListBoxItem', 'ListBoxSection'], events: ['pointerdown', 'click', 'pointerover', 'keydown'], locate: () => true, needs: ['react-aria/overlay', 'react-aria/position', 'react-aria/collection', 'react-aria/interactions'] },
	{ module: 'react-aria/menu', library: 'react-aria-components', exports: ['Menu', 'MenuItem', 'MenuSection', 'MenuTrigger'], events: ['pointerdown', 'click', 'pointerover', 'keydown', 'contextmenu'], locate: () => true, needs: ['react-aria/overlay', 'react-aria/position', 'react-aria/collection', 'react-aria/interactions'] },
	{ module: 'react-aria/dialog', library: 'react-aria-components', exports: ['Dialog', 'Modal', 'ModalOverlay', 'Popover'], events: ['click', 'keydown', 'focusout'], locate: () => true, needs: ['react-aria/overlay', 'react-aria/position', 'react-aria/collection', 'react-aria/interactions'] },
	{ module: 'react-aria/autocomplete', library: 'react-aria-components', exports: ['Autocomplete', 'SearchField'], events: ['input', 'keydown', 'pointerover', 'click'], locate: () => true, needs: ['react-aria/collection', 'react-aria/interactions'] },
	{ module: 'react-aria/combobox', library: 'react-aria-components', exports: ['ComboBox', 'ComboBoxValue', 'ListBox', 'ListBoxItem'], events: ['pointerdown', 'click', 'pointerover', 'input', 'keydown', 'focusout'], locate: () => true, needs: ['react-aria/overlay', 'react-aria/position', 'react-aria/collection', 'react-aria/interactions'] },
	{ module: 'react-aria/tooltip', library: 'react-aria-components', exports: ['Tooltip', 'TooltipTrigger', 'PreviewTrigger', 'OverlayArrow'], events: ['pointerover', 'pointerout', 'focusin', 'focusout', 'pointerdown'], locate: () => true, needs: ['react-aria/overlay', 'react-aria/position', 'react-aria/interactions'] },
	// React Aria calendars are Markless state (convert's RacCalendarPlan); the part keeps a calendar key from scrolling the page and syncs its pickers.
	{ module: 'react-aria/calendar', library: 'react-aria-components', exports: ['Calendar', 'RangeCalendar', 'CalendarGrid', 'CalendarCell', 'CalendarHeading'], events: ['keydown'], locate: () => true, needs: ['react-aria/interactions'] },
	{ module: 'react-aria/disclosure', library: 'react-aria-components', exports: ['Disclosure', 'DisclosurePanel', 'DisclosureGroup'], events: ['click'], locate: () => true, needs: ['react-aria/interactions'] },
	// React Aria's Table focus and keyboard model; its row selection is Markless state (convert's RacTablePlan).
	{ module: 'react-aria/grid', library: 'react-aria-components', exports: ['Table', 'TableHeader', 'TableBody', 'Column', 'Row', 'Cell'], events: ['keydown', 'focusin', 'focusout'], locate: (el) => el.tagName === 'table' || attr(el, 'role') === 'row' || attr(el, 'role') === 'gridcell' || attr(el, 'role') === 'rowheader' || attr(el, 'role') === 'columnheader', needs: ['react-aria/interactions'] },
	// React Aria's Toolbar keys (useToolbar, which its ToggleButtonGroup uses) and RadioGroup's (useRadioGroup, useRadio's
	// tab stop); what is chosen is Markless state.
	{ module: 'toggle', library: 'react-aria-components', exports: ['ToggleButtonGroup', 'Toolbar', 'RadioGroup', 'Radio'], events: ['keydown', 'focusin', 'focusout', 'click'], locate: () => true },
	// What a native element does plus React Aria's hover, press and focus states (and the focus-within ones of the
	// groups around them): Markless state or the browser does the rest.
	{ module: 'react-aria/interactions', library: 'react-aria-components', exports: ['Button', 'Link', 'Input', 'TextArea', 'Group', 'SearchField', 'Label', 'Checkbox', 'Radio', 'RadioGroup', 'Switch', 'ToggleButton', 'ToggleButtonGroup', 'Tabs', 'TabList', 'Tab', 'TabPanel', 'Breadcrumbs', 'Breadcrumb', 'Keyboard'], events: [], locate: () => true },
	{ module: 'qwik-ui/tabs', library: QWIK_UI, exports: ['Tabs.Root', 'Tabs.List', 'Tabs.Tab', 'Tabs.Panel'], events: ['click', 'keydown', 'focusin', 'pointerover'], locate: () => true, markup: (el) => attr(el, 'data-qui-tabs-root') !== undefined },
	{ module: 'qwik-ui/collapsible', library: QWIK_UI, exports: ['Collapsible.Root', 'Collapsible.Trigger', 'Collapsible.Content', 'Accordion.Root', 'Accordion.Item', 'Accordion.Trigger', 'Accordion.Content', 'Accordion.Header'], events: ['click', 'keydown'], locate: () => true, markup: (el) => attr(el, 'data-collapsible') !== undefined || attr(el, 'data-accordion') !== undefined },
	{ module: 'qwik-ui/select', library: QWIK_UI, needs: ['qwik-ui/floating'], exports: ['Select.Root', 'Select.Trigger', 'Select.DisplayValue', 'Select.Popover', 'Select.Item', 'Select.ItemLabel', 'Select.ItemIndicator', 'Select.Label', 'Select.Group', 'Select.GroupLabel'], events: ['click', 'keydown', 'pointerover'], locate: () => true, markup: (el) => attr(el, 'data-qui-select-root') !== undefined },
	{ module: 'qwik-ui/combobox', library: QWIK_UI, needs: ['qwik-ui/floating'], exports: ['Combobox.Root', 'Combobox.Input', 'Combobox.Trigger', 'Combobox.Popover', 'Combobox.Item', 'Combobox.ItemLabel', 'Combobox.ItemIndicator', 'Combobox.Empty', 'Combobox.Control', 'Combobox.Label'], events: ['keydown', 'input', 'pointerdown', 'click', 'pointerover', 'focusin'], locate: () => true, markup: (el) => attr(el, 'data-combobox-root') !== undefined },
	{ module: 'qwik-ui/dropdown', library: QWIK_UI, needs: ['qwik-ui/floating'], exports: ['Dropdown.Root', 'Dropdown.Trigger', 'Dropdown.Popover', 'Dropdown.Item', 'Dropdown.CheckboxItem', 'Dropdown.RadioGroup', 'Dropdown.RadioItem', 'Dropdown.ItemIndicator', 'Dropdown.Group', 'Dropdown.GroupLabel', 'Dropdown.Separator'], events: ['click', 'keydown', 'pointerover'], locate: () => true, markup: (el) => attr(el, 'data-qui-dropdown') !== undefined },
	{ module: 'qwik-ui/tooltip', library: QWIK_UI, needs: ['qwik-ui/floating'], exports: ['Tooltip.Root', 'Tooltip.Trigger', 'Tooltip.Panel', 'Tooltip.Arrow'], events: ['pointerover', 'pointerout', 'focusin', 'focusout'], locate: () => true, markup: (el) => attr(el, 'role') === 'tooltip' && quiFloating(el) },
	{ module: 'qwik-ui/popover', library: QWIK_UI, needs: ['qwik-ui/floating'], exports: ['Popover.Root', 'Popover.Trigger', 'Popover.Panel', 'Popover.Anchor'], events: ['click'], locate: () => true, markup: (el) => attr(el, 'popovertarget') !== undefined || (quiFloating(el) && attr(el, 'role') === undefined) },
	{ module: 'qwik-ui/carousel', library: QWIK_UI, exports: ['Carousel.Root', 'Carousel.Scroller', 'Carousel.Slide', 'Carousel.Next', 'Carousel.Previous', 'Carousel.Pagination', 'Carousel.Bullet', 'Carousel.Player', 'Carousel.Stepper', 'Carousel.Step', 'Carousel.Title'], events: ['click', 'keydown', 'focusin', 'pointerdown'], locate: () => true, markup: (el) => attr(el, 'data-qui-carousel') !== undefined },
	{ module: 'qwik-ui/toggle-group', library: QWIK_UI, exports: ['ToggleGroup.Root', 'ToggleGroup.Item'], events: ['keydown', 'click'], locate: () => true, markup: (el) => attr(el, 'data-qui-togglegroup-root') !== undefined },
	{ module: 'qwik-ui/modal', library: QWIK_UI, exports: ['Modal.Root', 'Modal.Trigger', 'Modal.Panel', 'Modal.Close', 'Modal.Title', 'Modal.Description'], events: ['click', 'pointerdown', 'keydown'], locate: () => true, markup: (el) => el.tagName === 'dialog' && /-root$/.test(attr(el, 'id') ?? ''), handlers: [{ origin: /\/kit-headless\/src\/components\/modal\/modal-close\.tsx$/, mark: 'data-mm-close' }], qwikContext: { element: (id) => `${id}-root`, props: { closeOnBackdropClick: 'data-mm-backdrop-close' } } },
	{ module: 'shadcn/input-group', library: 'shadcn/ui', exports: ['InputGroupAddon'], events: ['click'], locate: (el) => slot(el) === 'input-group-addon' },
	{ module: 'shadcn/questionnaire', library: '@shadcn/react', exports: ['Questionnaire.Root', 'Questionnaire.Progress', 'Questionnaire.Item', 'Questionnaire.Title', 'Questionnaire.Description', 'Questionnaire.Choices', 'Questionnaire.Choice', 'Questionnaire.ChoiceInput', 'Questionnaire.ChoiceLabel', 'Questionnaire.ChoiceShortcut', 'Questionnaire.Input', 'Questionnaire.Error', 'Questionnaire.Previous', 'Questionnaire.Skip', 'Questionnaire.Next', 'Questionnaire.Submit'], events: ['click', 'keydown', 'input', 'submit'], announces: { submit: 'mmsubmit' }, locate: (el) => slot(el).startsWith('questionnaire') },
];

// Exports whose element behaves as the native element it renders (a button, an input, a label, a heading, an icon's
// svg): what a browser does with that element is all they do, so they need no port and are not reported as unported.
const NATIVE: Readonly<Record<string, ReadonlySet<string>>> = {
	'shadcn/ui': new Set(['Button', 'Label', 'Separator', 'Input', 'Textarea', 'FieldGroup', 'Field', 'FieldLabel', 'FieldDescription', 'Card', 'Badge', 'Kbd']),
	'@base-ui/react': new Set(['Button', 'Input', 'Dialog.Title', 'Dialog.Description', 'AlertDialog.Title', 'AlertDialog.Description', 'Drawer.Title', 'Drawer.Description', 'Progress.Label', 'Progress.Value', 'Separator']),
	'radix-ui': new Set(['Dialog.Title', 'Dialog.Description', 'AlertDialog.Title', 'AlertDialog.Description', 'Label.Root', 'Separator.Root']),
	'lucide-react': new Set(['*']),
};
const native = (c: PartUsage) => NATIVE[c.library]?.has(c.export) === true || NATIVE[c.library]?.has('*') === true;

export interface PartUse {
	readonly part: string;
	import(dir: string): string;
}

let resolver: PartResolver | undefined;
let route = '';
/** The parts the source renders on a page that no port implements, by `library export`, with the routes that show them. */
export const UNPORTED = new Map<string, Set<string>>();

/** Names the page being emitted, so an unported part is reported with it. */
export function onRoute(next: string): void {
	route = next;
}

/** Sets where the converter learns which library part renders each element: the old source's analysis. */
export function useResolver(next: PartResolver): void {
	resolver = next;
}

let mounts: readonly string[] = [];

/** The attributes (`name`, or `tag[name]`) whose elements the site's own parts mount when visible (`lib/site/mounts.json`). */
export function useMounts(next: readonly string[]): void {
	mounts = next;
}

const mountedBy = (el: Element, entry: string): boolean => {
	const [, tag, name] = /^([a-z][\w-]*)\[([^\]]+)\]$/.exec(entry) ?? [, undefined, entry];
	return (!tag || el.tagName === tag) && el.attrs.some((a) => a.name === name);
};

/** The visibility hook for an element one of the site's parts mounts. */
export function bindMount(el: Element): Binding | undefined {
	const hit = mounts.find((entry) => mountedBy(el, entry));
	return hit ? { extra: [`onVisible={() => mount(${JSON.stringify(hit)})}`] } : undefined;
}

// Props a port reads from the element, as the source passes them where it renders that export: written as data-mm-*.
// `from`: where the source passes them, when that renders no element of its own (a Root, the site's wrapper of it),
// first found first.
const PORT_PROPS: readonly { readonly library: string; readonly export: string; readonly from?: readonly (readonly [string, string])[]; readonly props: readonly string[] }[] = [
	{ library: 'react-resizable-panels', export: 'Panel', props: ['minSize', 'maxSize'] },
	{ library: 'cmdk', export: 'Command', props: ['vimBindings'] },
	{ library: 'radix-ui', export: 'HoverCard.Trigger', from: [['radix-ui', 'HoverCard.Root'], ['shadcn/ui', 'HoverCard']], props: ['openDelay', 'closeDelay'] },
	{ library: 'embla-carousel-react', export: 'default', props: ['align'] },
	{ library: '@base-ui/react', export: 'PreviewCard.Trigger', from: [['@base-ui/react', 'PreviewCard.Trigger'], ['shadcn/ui', 'HoverCardTrigger']], props: ['delay', 'closeDelay'] },
	// The orientation a Base UI ToggleGroup's keys follow: its data-orientation can be the wrapper's own attribute.
	{ library: '@base-ui/react', export: 'ToggleGroup', props: ['orientation'] },
];

let measured: ReadonlyMap<Element, Readonly<Record<string, string>>> = new Map();
/** Props the old page showed an element itself has (a hover card's own delays), ahead of what the source gives the export. */
export function useMeasuredProps(props: ReadonlyMap<Element, Readonly<Record<string, string>>>): void {
	measured = props;
}

/** The props a port needs on an element, from what the old page showed of it, or the source's literal or parameter default. */
export function portAttributes(el: Element): Binding | undefined {
	const extra: string[] = [];
	for (const c of candidatesOf(el)) {
		const known = PORT_PROPS.find((p) => p.library === c.library && p.export === c.export);
		for (const prop of known?.props ?? []) {
			const value = measured.get(el)?.[prop] ?? (known!.from ?? [[c.library, c.export] as const]).map(([lib, exp]) => resolver?.prop(lib, exp, prop)).find((v) => v !== undefined);
			if (value !== undefined && (/^-?\d+(\.\d+)?%?$/.test(value) || /^(start|center|end|horizontal|vertical|both|false)$/.test(value))) extra.push(`data-mm-${prop.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)}=${JSON.stringify(value.replace(/%$/, ''))}`);
		}
	}
	// A hover card trigger rendered through its child has no HoverCard part of its own: the delays the old page showed.
	const own = measured.get(el);
	if (!extra.length && own?.openDelay !== undefined) extra.push(`data-mm-open-delay=${JSON.stringify(own.openDelay)}`, `data-mm-delay=${JSON.stringify(own.delay ?? own.openDelay)}`, `data-mm-close-delay=${JSON.stringify(own.closeDelay ?? '')}`);
	// React Aria's autoFocus (useFocusable): the part takes focus once the page is live (react-aria/interactions).
	const s = slot(el);
	if (s && resolver?.slotProp && candidatesOf(el).some((c) => c.library === 'react-aria-components' && resolver!.prop(c.library, c.export, 'autoFocus') === 'true' && resolver!.slotProp!(c.library, c.export, s, 'autoFocus') === 'true')) extra.push('data-mm-autofocus=""');
	return extra.length ? { extra } : undefined;
}

/** The source's candidates for an element, narrowed to the library whose markup it carries. */
export function candidatesOf(el: Element, of: PartResolver | undefined = resolver): PartUsage[] {
	const s = slot(el);
	return s && of ? narrow(el, of.candidates(s)) : [];
}

/** The port the source's analysis gives an element, if any. */
export function portFor(el: Element): string | undefined {
	const s = slot(el);
	if (!s || !resolver) return undefined;
	const candidates = narrow(el, resolver.candidates(s));
	return PORTS.find((port) => candidates.some((c) => c.library === port.library && port.exports.includes(c.export)) && port.locate(el))?.module;
}

// Props a part takes with no change callback that its port reads off the page, by the attribute it reads; `on`: the
// export whose element carries it, where this one renders none (Radix gives the Root's dir to the menu's content).
const CONFIG_PROPS: readonly { readonly library: string; readonly export: string; readonly prop: string; readonly attribute: string; readonly on?: string }[] = [
	{ library: 'radix-ui', export: 'DropdownMenu.Root', prop: 'dir', attribute: 'data-mm-dir', on: 'DropdownMenu.Trigger' },
	{ library: 'radix-ui', export: 'ContextMenu.Root', prop: 'dir', attribute: 'data-mm-dir', on: 'ContextMenu.Trigger' },
	// Menubar.Root hands dir to its RovingFocusGroup and menus, and writes none of it on the bar.
	{ library: 'radix-ui', export: 'Menubar.Root', prop: 'dir', attribute: 'data-mm-dir' },
	{ library: 'radix-ui', export: 'Menubar.Root', prop: 'loop', attribute: 'data-mm-loop' },
	{ library: 'radix-ui', export: 'Form.Field', prop: 'serverInvalid', attribute: SERVER_INVALID_ATTRIBUTE },
	{ library: 'radix-ui', export: 'Dialog.Root', prop: 'modal', attribute: 'data-mm-modal', on: 'Dialog.Trigger' },
];

/** Where a port reads a part's config prop: the attribute, and the export whose element has it when the part renders none. */
export function configAttribute(library: string, exportName: string, prop: string): { readonly attribute: string; readonly on?: string } | undefined {
	return CONFIG_PROPS.find((c) => c.library === library && c.export === exportName && c.prop === prop);
}

// DOM event props a part hands its element's handler as React fires them (`passes`), beyond the pointer and key events
// every part does, and the library callbacks it runs after the app's handler of an event (`after`): Radix's Form.Root
// clears the server errors after each submit, cancelled or not, and after a reset no handler cancelled.
const PART_EVENT_PROPS: readonly { readonly library: string; readonly export: string; readonly passes: readonly string[]; readonly after?: Readonly<Record<string, Readonly<Record<string, 'always' | 'unless cancelled'>>>> }[] = [
	{ library: 'radix-ui', export: 'Form.Root', passes: ['onSubmit', 'onReset', 'onInvalid'], after: { onClearServerErrors: { onSubmit: 'always', onReset: 'unless cancelled' } } },
];
const eventProps = (library: string, exportName: string) => PART_EVENT_PROPS.find((e) => e.library === library && e.export === exportName);

/** Whether a part hands a DOM event prop to its element's handler as React fires it. */
export const passedEvent = (library: string, exportName: string, prop: string): boolean => eventProps(library, exportName)?.passes.includes(prop) ?? false;

/** The DOM events after whose handler a part runs a library callback prop, and whether it runs on a cancelled one. */
export const callbackEvents = (library: string, exportName: string, prop: string): Readonly<Record<string, 'always' | 'unless cancelled'>> | undefined => eventProps(library, exportName)?.after?.[prop];

// Children a part's port renders itself (none on the page at load); what the app gives them is the parent's `attribute`.
const RENDERED_CHILDREN: readonly { readonly library: string; readonly export: string; readonly child: string; readonly props: readonly string[]; readonly attribute: string }[] = [
	{ library: 'radix-ui', export: 'Form.Field', child: 'Form.Message', props: ['forceMatch'], attribute: GIVEN_ATTRIBUTE },
];

/** The children a part's port renders itself, if it renders any. */
export const renderedChildren = (library: string, exportName: string) => RENDERED_CHILDREN.find((r) => r.library === library && r.export === exportName);

/** A JSX child as an element it renders: itself, or the element a `{cond && <X/>}` or `{cond ? <X/> : null}` renders under its condition. */
export function conditionalElement(c: N): { readonly el: N; readonly when?: N } | undefined {
	if (c.type === 'JSXElement') return { el: c };
	const e = c.type === 'JSXExpressionContainer' ? unwrap(c.expression) : undefined;
	const nothing = (n: N | undefined) => !n || (n.type === 'Literal' && (n.value === null || n.value === false)) || (n.type === 'Identifier' && n.name === 'undefined');
	if (e?.type === 'LogicalExpression' && e.operator === '&&' && unwrap(e.right)?.type === 'JSXElement') return { el: unwrap(e.right)!, when: e.left };
	if (e?.type === 'ConditionalExpression' && unwrap(e.consequent)?.type === 'JSXElement' && nothing(unwrap(e.alternate))) return { el: unwrap(e.consequent)!, when: e.test };
	return undefined;
}

/** The children a port renders (`isChild`) in source order, each with its index among `values` of its condition, then of each of `props` given as an expression. */
export function givenTo(children: readonly N[], isChild: (el: N) => boolean, props: readonly string[]): { items: { child: N; el: N; when?: number; props: Readonly<Record<string, number>> }[]; values: N[] } {
	const items: { child: N; el: N; when?: number; props: Record<string, number> }[] = [];
	const values: N[] = [];
	for (const child of children) {
		const found = conditionalElement(child);
		if (!found || !isChild(found.el)) continue;
		const item: { child: N; el: N; when?: number; props: Record<string, number> } = { child, el: found.el, props: {} };
		if (found.when) item.when = values.push(found.when) - 1;
		for (const prop of props) {
			const a = (found.el.openingElement.attributes as N[]).find((x) => x.type === 'JSXAttribute' && x.name.type === 'JSXIdentifier' && x.name.name === prop);
			const v = a?.value?.type === 'JSXExpressionContainer' ? unwrap(a.value.expression) : undefined;
			if (v && !(v.type === 'Literal' && typeof v.value === 'boolean')) item.props[prop] = values.push(v) - 1;
		}
		items.push(item);
	}
	return { items, values };
}

/** How a port follows a controlled prop of a part that renders no element from the app's state, if it does. */
export function followedProp(library: string, exportName: string, prop: string): { readonly attribute: string; readonly event: string } | undefined {
	return PORTS.find((p) => p.library === library && p.follows?.roots.includes(exportName) && p.follows.props[prop])?.follows!.props[prop];
}

/** Whether a part renders its children alone, with no element of its own. */
export const rendersChildren = (library: string, exportName: string): boolean => PORTS.some((p) => p.library === library && p.fragments?.includes(exportName));

/** Whether a part's element is inside markup its library renders around it, so the page shows another element in its place. */
export const wrappedPart = (library: string, exportName: string): boolean => PORTS.some((p) => p.library === library && p.wrapped?.includes(exportName));

/** Whether a part is a Root a port follows, which renders no element of its own. */
export const followsAny = (library: string, exportName: string): boolean => PORTS.some((p) => p.library === library && p.follows?.roots.includes(exportName));

/** The event a port announces a library part's controlled prop's changes with, if one does. */
export function announcedChange(library: string, exportName: string, prop: string): { readonly event: string; readonly list?: true } | undefined {
	return PORTS.find((p) => p.library === library && p.exports.includes(exportName) && p.changes?.[prop])?.changes![prop];
}

/** The event the port of an element announces for a DOM event, when it checks it before the library calls the app. */
export function announced(el: Element, event: string): string | undefined {
	const module = portFor(el);
	return PORTS.find((p) => p.module === module)?.announces?.[event];
}

let handled: (el: Element) => boolean = () => false;
/** Elements a converter plan already puts on Markless state (a checkbox), which are not reported as unported. */
export function handledBy(test: (el: Element) => boolean): void {
	handled = test;
}

const classes = (el: Element) => (attr(el, 'class') ?? '').split(/\s+/);
export const isDocSearchButton = (el: Element) => el.tagName === 'button' && classes(el).includes('DocSearch-Button');
const textIn = (el: Element): string => childrenOf(el).map((n) => ('value' in n && n.nodeName === '#text' ? String(n.value) : 'tagName' in n ? textIn(n as Element) : '')).join('');
const appleKey = (el: Element) => el.tagName === 'kbd' && classes(el).includes('DocSearch-Button-Key') && textIn(el).trim() === '⌘';
let docsearch: { readonly appId: string; readonly apiKey: string; readonly indexName: string; readonly shell?: string } | undefined;
/** The old site's DocSearch config from usage.json: its button gets the docsearch part, which loads DocSearch on intent with it. */
export function useDocSearch(config: typeof docsearch): void {
	docsearch = config;
}
export const docsearchConfigured = () => docsearch !== undefined;
/** DocSearch's dialog as the old site first draws it, when plan captured it. */
export const docsearchShell = () => docsearch?.shell;

// DocSearch 4's button carries aria-keyshortcuts and draws its keys once mounted; DocSearch 3's draws ⌘ K at once.
let docsearchVersion: 3 | 4 = 3;
const emptyKeys = (el: Element) => el.tagName === 'span' && classes(el).includes('DocSearch-Button-Keys') && !childrenOf(el).some((n) => 'tagName' in n);

/** A DocSearch button carries its config for the part; its ⌘ key gets the Ctrl key beside it, shown off Apple platforms. */
function docsearchBinding(el: Element, uses: PartUse[] | Set<string>): Binding | undefined {
	if (!docsearch) return undefined;
	if (appleKey(el)) return { replace: `${APPLE_KEY}${CTRL_KEYS[docsearchVersion].key}` };
	if (docsearchVersion === 4 && emptyKeys(el)) return { replace: `<span class="DocSearch-Button-Keys">${APPLE_KEY}${CTRL_KEYS[4].key}<kbd class="DocSearch-Button-Key">K</kbd></span>` };
	if (!isDocSearchButton(el)) return undefined;
	docsearchVersion = attr(el, 'aria-keyshortcuts') ? 4 : 3;
	if (uses instanceof Set) uses.add('docsearch');
	else if (!uses.some((u) => u.part === 'docsearch')) uses.push({ part: 'docsearch', import: () => '' });
	const { label, shortcut } = CTRL_KEYS[docsearchVersion];
	const keys = docsearchVersion === 4 ? [`data-mm-docsearch-keys={${JSON.stringify(JSON.stringify({ label, shortcut }))}}`] : [];
	const { shell: _shell, ...config } = docsearch;
	return { extra: [`data-mm-docsearch={${JSON.stringify(JSON.stringify(config))}}`, ...keys] };
}

/** Every library handler a port finds its elements by (Port.handlers). */
export const QWIK_HANDLER_MARKS: readonly { readonly origin: RegExp; readonly mark: string }[] = PORTS.flatMap((p) => p.handlers ?? []);
export const QWIK_CONTEXT_PROPS: readonly QwikContextProps[] = PORTS.flatMap((p) => (p.qwikContext ? [p.qwikContext] : []));

let markupLibraries: ReadonlySet<string> = new Set();
/** The libraries the old source imports whose parts are placed by their own markup (Port.markup). */
export function useMarkupLibraries(next: Iterable<string>): void {
	markupLibraries = new Set(next);
}

// The ports with a markup contract, and every port's bare triggers, as flat lists made once: bindParts asks them of every
// element a page writes, and building them per element made garbage the size of the page many times over.
const MARKUP_PORTS = PORTS.filter((p) => p.markup);
const BARE_TRIGGERS = PORTS.flatMap((port) => (port.bare ?? []).map((b) => ({ module: port.module, library: port.library, export: b.export, part: b.part, locate: b.locate })));

/** The ports an element's own markup places, for a library the source imports. */
export function markupPorts(el: Element): string[] {
	const out: string[] = [];
	for (const p of MARKUP_PORTS) if (markupLibraries.has(p.library) && p.markup!(el)) out.push(p.module);
	return out;
}

/** Records the ports an element of the old page needs. Behaviour is bound once on the body, so no element gets attributes. `keyed`: a bare trigger is named only with the key of a layer convert captured. */
export function bindParts(el: Element, uses: PartUse[] | Set<string>, keyed = false): Binding | undefined {
	const found = docsearchBinding(el, uses);
	if (found) return found;
	for (const module of markupPorts(el)) {
		if (uses instanceof Set) uses.add(module);
		else if (!uses.some((u) => u.part === module)) uses.push({ part: module, import: () => '' });
	}
	const s = slot(el);
	if (!s) return keyed && attr(el, 'data-mm-key') === undefined ? undefined : bareBinding(el, uses);
	if (!resolver) return undefined;
	const candidates = narrow(el, resolver.candidates(s));
	let placed = false;
	for (const port of PORTS) {
		if (!candidates.some((c) => c.library === port.library && port.exports.includes(c.export)) || !port.locate(el)) continue;
		placed = true;
		if (uses instanceof Set) uses.add(port.module);
		else if (!uses.some((u) => u.part === port.module)) uses.push({ part: port.module, import: () => '' });
	}
	if (!placed && route && !handled(el)) for (const c of candidates.filter((x) => !native(x))) (UNPORTED.get(`${c.library} ${c.export}`) ?? UNPORTED.set(`${c.library} ${c.export}`, new Set()).get(`${c.library} ${c.export}`)!).add(route);
	return undefined;
}

/** A trigger with no data-slot that only one port's parts the source renders fit: that port is used, and the trigger named as the part. */
function bareBinding(el: Element, uses: PartUse[] | Set<string>): Binding | undefined {
	if (!resolver?.renders) return undefined;
	// The first trigger that fits, unless another port's fits too.
	let fit: (typeof BARE_TRIGGERS)[number] | undefined;
	for (const b of BARE_TRIGGERS) {
		if (!b.locate(el) || !resolver.renders(b.library, b.export)) continue;
		if (!fit) fit = b;
		else if (b.module !== fit.module) return undefined;
	}
	if (!fit) return undefined;
	if (uses instanceof Set) uses.add(fit.module);
	else if (!uses.some((u) => u.part === fit.module)) uses.push({ part: fit.module, import: () => '' });
	return attr(el, PART_MARK) === undefined ? { extra: [`${PART_MARK}=${JSON.stringify(fit.part)}`] } : undefined;
}

/** The page root's event attributes, one per event a used port listens to, and the document listeners installed when idle. */
export function bodyHandlers(modules: ReadonlySet<string>, hasSite: boolean): string[] {
	const events = new Set<PartEvent>(hasSite ? ['click', 'keydown', 'pointerover', 'pointerout', 'pointerdown', 'focusin', 'focusout', 'contextmenu', 'input'] : []);
	for (const port of PORTS) if (modules.has(port.module)) for (const e of port.events) events.add(e);
	const prop = (e: PartEvent) => `on${{ click: 'Click', keydown: 'KeyDown', pointerover: 'PointerOver', pointerout: 'PointerOut', pointerdown: 'PointerDown', focusin: 'FocusIn', focusout: 'FocusOut', contextmenu: 'ContextMenu', input: 'Input', submit: 'Submit' }[e]}`;
	return [...[...events].map((e) => `${prop(e)}={(event) => behave(event)}`), 'onIdle={() => listen()}'];
}

async function exists(path: string): Promise<boolean> {
	return stat(path).then(
		() => true,
		() => false,
	);
}

/** The parts modules (`lib/parts/<module>.ts`) the files under `dir` import. */
async function siteImports(dir: string, depth = 1): Promise<string[]> {
	const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
	const out: string[] = [];
	for (const e of entries) {
		const path = join(dir, e.name);
		if (e.isDirectory()) out.push(...(await siteImports(path, depth + 1)));
		else if (/\.(ts|tsrx)$/.test(e.name)) {
			const prefix = `${'../'.repeat(depth)}parts/`;
			for (const m of (await readFile(path, 'utf8')).matchAll(/\bfrom\s+'([^']+)\.ts'/g)) if (m[1]!.startsWith(prefix)) out.push(m[1]!.slice(prefix.length));
		}
	}
	return out;
}

/**
 * Copies the used ports, and the shared modules they import, into the app's `lib/parts/`; each page's registry
 * (`writeRegistries`) lists the ones it can use after the app's own parts (`lib/site/parts.ts`), when there are any.
 */
export async function writeParts(app: string, modules: ReadonlySet<string>, choices: Readonly<Record<string, unknown>> = {}, imported: readonly string[] = [], appDependencies: Readonly<Record<string, string>> = {}): Promise<{ readonly files: string[]; readonly site: boolean }> {
	const out = join(app, APP_PARTS_DIR);
	const files: string[] = [];
	const copy = async (rel: string) => {
		await mkdir(dirname(join(out, rel)), { recursive: true });
		await copyFile(join(PARTS_DIR, rel), join(out, rel));
		files.push(rel);
	};
	await copy('index.ts');
	await copy('reveal.ts');
	if (await exists(join(app, 'lib', 'site', 'parts.ts'))) await copy('next-themes.ts');
	const all = new Set<string>();
	const add = (m: string) => {
		if (all.has(m)) return;
		all.add(m);
		for (const n of PORTS.find((p) => p.module === m)?.needs ?? []) add(n);
	};
	for (const m of modules) add(m);
	// Modules the generated code imports itself (no event handlers of their own): copied, never in the registry.
	for (const m of imported) add(m);
	// And those the site's own components import (lib/site), though no page's ports use them.
	for (const m of await siteImports(join(app, 'lib', 'site'))) add(m);
	// And every module a copied one imports, whether or not its port lists it in `needs`.
	for (const module of all) {
		if (module === 'choices') continue;
		await copy(`${module}.ts`);
		// Read by the parser: a module a part loads with import() on use (a drawer's swipe) is copied as one it imports is.
		// A module convert generates (choices.ts, a form registry) is not in parts/: only choices.ts is written here.
		for (const edge of (await moduleEdges(join(PARTS_DIR, `${module}.ts`))).edges) {
			if (edge.read || !/^\.{1,2}\/.*\.ts$/.test(edge.spec)) continue;
			const imported = posix.join(posix.dirname(module), edge.spec.slice(0, -3));
			if (edge.target.kind === 'file' || imported === 'choices') add(imported);
		}
	}
	if (all.has('choices') || !(await exists(join(out, 'choices.ts')))) await writeFile(join(out, 'choices.ts'), `// Generated by markless-migrate convert: what choosing each option did on the old page; change the converter, not this file.\nexport const CHOICES: Readonly<Record<string, Readonly<Record<string, { readonly href?: string; readonly copied?: string }>>>> = ${JSON.stringify(choices)};\n`);
	const site = await exists(join(app, 'lib', 'site', 'parts.ts'));
	const manifest = JSON.parse(await readFile(join(app, 'package.json'), 'utf8')) as { dependencies?: Record<string, string> };
	let added = false;
	// appDependencies: the old app's own packages a port runs as the page did (its chrono-node), at the old app's version.
	for (const [name, version] of [...Object.entries(PART_DEPENDENCIES), ...Object.entries(appDependencies)]) {
		if (manifest.dependencies?.[name]) continue;
		if (DEPENDENCY_USERS[name] && !DEPENDENCY_USERS[name]!.some((m) => all.has(m))) continue;
		(manifest.dependencies ??= {})[name] = version;
		added = true;
	}
	if (added) await writeFile(join(app, 'package.json'), `${JSON.stringify(manifest, null, '\t')}\n`);
	return { files, site };
}

/**
 * Ports a layer's trigger runs that nothing on the page names: a React Aria PreviewTrigger (a hover card) renders no
 * element of its own, only the content it opens says so (data-trigger), so its page runs the tooltip port for it.
 */
export function triggerPorts(kept: readonly Element[]): string[] {
	const all = kept.flatMap((top) => [top, ...walk(top)]);
	return all.some((el) => attr(el, 'data-trigger') === 'PreviewTrigger' && attr(el, 'data-rac') !== undefined) ? ['react-aria/tooltip'] : [];
}

/** These ports and the ports they build on whose handlers they rely on (a context menu's items run the menu port's). */
function handlingPorts(modules: Iterable<string>): Set<string> {
	const all = new Set<string>();
	const add = (m: string) => {
		if (all.has(m)) return;
		all.add(m);
		for (const n of PORTS.find((p) => p.module === m)?.needs ?? []) if (PORTS.find((p) => p.module === n)?.events.length) add(n);
	};
	for (const m of modules) add(m);
	return all;
}

/** Where a registry of these ports is written under `lib/parts/`: one module per distinct set of ports. */
export function registryPath(modules: Iterable<string>): string {
	return `${PARTS_REGISTRIES}/${createHash('sha256').update([...new Set(modules)].sort().join('\n')).digest('hex').slice(0, 12)}.ts`;
}

/**
 * A registry module: the site's own parts and these ports, added to the ones the parts runtime runs, with the runtime's
 * functions bound to them. `from` is the path from the registry to `lib/parts/`, `site` to `lib/site/parts.ts`.
 */
export function registryModule(modules: Iterable<string>, from: string, site?: string): string {
	const used = [...handlingPorts(modules)].sort();
	return `// Generated by markless-migrate convert: the library ports one set of pages can use; change the converter, not this file.
import { use } from '${from}/index.ts';
${site ? `import { SITE_PARTS } from '${site}';\n` : ''}${used.map((m, i) => `import * as port${i} from '${from}/${m}.ts';`).join('\n')}

export const { behave, listen, mount } = use(${site ? 'SITE_PARTS' : '[]'}, {${used.map((m, i) => ` ${JSON.stringify(m)}: port${i}`).join(',')}${used.length ? ' ' : ''}});
`;
}

/** Writes a registry for each set of ports and returns each one's path under `lib/parts/`; with `fresh`, drops the ones no set uses. */
export async function writeRegistries(app: string, sets: Iterable<Iterable<string>>, fresh = true): Promise<string[]> {
	const dir = join(app, APP_PARTS_DIR, PARTS_REGISTRIES);
	if (fresh) await rm(dir, { recursive: true, force: true });
	await rm(join(app, APP_PARTS_DIR, 'registry.ts'), { force: true });
	await mkdir(dir, { recursive: true });
	const site = await exists(join(app, 'lib', 'site', 'parts.ts'));
	const paths: string[] = [];
	for (const set of sets) {
		const modules = [...set];
		const path = registryPath(modules);
		await writeFile(join(app, APP_PARTS_DIR, path), registryModule(modules, '..', site ? '../../site/parts.ts' : undefined));
		paths.push(path);
	}
	return paths;
}

/** The ports among these whose module mounts elements (`export function mount`): the only ones a `mount(...)` call runs. */
export function mountingPorts(modules: Iterable<string>): string[] {
	return [...modules].filter((m) => PORTS.some((p) => p.module === m) && /^export function mount\b/m.test(readFileSync(join(PARTS_DIR, `${m}.ts`), 'utf8')));
}

