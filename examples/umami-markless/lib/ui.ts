// The classes of the original's kit (@umami/react-zen, MIT) for the parts written many times.
const BUTTON =
	"inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 font-medium rounded border border-transparent cursor-pointer transition-all relative no-underline outline-none focus-visible:border-focus-ring focus-visible:ring-[3px] focus-visible:ring-focus-ring/50 disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-status-error aria-invalid:ring-status-error/20 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";
const VARIANTS = {
	default: 'bg-interactive text-fg hover:bg-interactive-hover active:bg-interactive-pressed',
	primary: 'bg-primary text-primary-fg hover:opacity-90 active:opacity-80',
	outline:
		'bg-surface border-edge shadow-xs text-fg hover:border-edge-strong active:bg-surface-raised disabled:bg-surface-disabled',
	quiet: 'bg-transparent hover:bg-interactive active:bg-interactive-hover',
	danger: 'bg-status-error text-white hover:opacity-90 active:opacity-80',
	zero: 'bg-transparent border-0 hover:bg-transparent active:bg-transparent',
};
const SIZES = {
	xs: 'h-6 gap-1 px-2 text-xs',
	sm: 'h-8 gap-1.5 px-3 text-sm',
	md: 'h-9 px-4 py-2 text-sm',
	icon: 'size-9',
	'icon-xs': 'size-6',
	'icon-sm': 'size-8',
};

export function button(variant: keyof typeof VARIANTS = 'default', size: keyof typeof SIZES = 'md', more = ''): string {
	return `${variant === 'outline' ? BUTTON.replace('border-transparent ', '') : BUTTON} ${VARIANTS[variant]} ${SIZES[size]} ${more}`.trim();
}

const FIELD =
	'relative flex items-center rounded border border-edge bg-surface shadow-xs text-fg transition-[color,box-shadow,border-color] focus-within:border-focus-ring focus-within:ring-[3px] focus-within:ring-focus-ring/50 has-[:disabled]:bg-surface-disabled has-[:disabled]:opacity-50 has-[[aria-invalid=true]]:border-status-error has-[[aria-invalid=true]]:ring-status-error/20 focus-visible:border-focus-ring focus-visible:ring-[3px] focus-visible:ring-focus-ring/50 disabled:bg-surface-disabled disabled:opacity-50 disabled:cursor-not-allowed';
/** The box around a text field, and around the buttons beside it. */
export const fieldBox = `${FIELD} h-9 text-base md:text-sm group/input-group w-full min-w-0 gap-0 p-0 has-[input:read-only]:bg-surface-raised`;
export const areaBox = `${FIELD} h-auto text-base md:text-sm group/input-group w-full min-w-0 gap-0 p-0 has-[textarea:read-only]:bg-surface-raised`;
export const fieldInput =
	'relative flex items-center text-base md:text-sm text-fg h-auto w-full min-w-0 flex-1 rounded-none border-0 bg-transparent shadow-none focus-visible:border-0 focus-visible:ring-0 read-only:bg-transparent disabled:bg-transparent disabled:opacity-100 px-3 py-1 outline-none placeholder:text-fg-muted disabled:cursor-not-allowed';
export const fieldArea =
	'relative items-center text-base md:text-sm text-fg field-sizing-content block h-auto min-h-16 w-full min-w-0 flex-1 rounded-none border-0 bg-transparent shadow-none outline-none focus-visible:border-0 focus-visible:ring-0 resize-none p-3 placeholder:text-fg-muted read-only:bg-transparent';
export const label = 'flex items-center gap-2 text-sm leading-none font-semibold select-none';
export const selectTrigger = `${FIELD} h-9 text-base md:text-sm w-full justify-between gap-2 px-3 py-0 whitespace-nowrap cursor-pointer outline-none hover:border-edge-strong [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4`;
export const popup =
	'zen-popover zen-layer-floating flex-col outline-none rounded-md border border-edge bg-surface-overlay shadow-lg overflow-y-auto overflow-x-hidden p-1';
export const option =
	'flex items-center justify-between gap-3 text-sm py-2 px-3 min-w-[120px] cursor-pointer outline-none rounded text-fg focus:bg-interactive';
export const menuPopup =
	'zen-layer-floating min-w-[8rem] p-2 outline-none overflow-y-auto overflow-x-hidden border border-edge rounded-md shadow-lg bg-surface';
export const menuItem =
	'text-sm flex items-center justify-between gap-3 px-2 py-1.5 rounded cursor-pointer outline-none w-full focus:bg-interactive';
export const dialog =
	'p-6 shadow-xl bg-surface border border-edge rounded relative outline-none overflow-auto max-h-[calc(100dvh-2rem)]';
export const tab =
	'tab relative flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer select-none text-sm text-fg-muted outline-none transition-colors hover:text-fg focus-visible:ring-[3px] focus-visible:ring-focus-ring/50 py-2';
export const panel =
	'bg-surface border border-edge rounded-[var(--zen-radius)] py-6 px-3 md:px-6 relative flex flex-col gap-[var(--zen-gap)]';
export const headCell = 'flex p-2 text-left font-bold flex-1 first:pl-0 last:pr-0 min-w-0';
export const cell =
	'flex p-2 flex-1 first:pl-0 last:pr-0 [&_a]:font-medium [&_a]:underline [&_a]:decoration-edge [&_a]:underline-offset-4 [&_a:hover]:decoration-primary items-center min-w-0';
export const card =
	'bg-surface border border-edge rounded-[var(--zen-radius)] px-3 md:px-6 py-6 relative flex flex-col gap-[var(--zen-gap)]';
export const checkBox =
	'check-box flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-edge bg-surface shadow-xs cursor-pointer outline-none transition-shadow p-0 focus-visible:border-focus-ring focus-visible:ring-[3px] focus-visible:ring-focus-ring/50 disabled:cursor-default disabled:opacity-50';
export const choiceOption =
	'choice flex items-center justify-between gap-3 text-sm py-2 px-3 min-w-[120px] cursor-pointer outline-none rounded text-fg focus:bg-interactive';
