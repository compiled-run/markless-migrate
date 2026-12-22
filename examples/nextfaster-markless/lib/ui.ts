const focusRing =
	'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2';
const button = `inline-flex items-center justify-center gap-2 whitespace-nowrap ring-offset-background transition-colors ${focusRing} disabled:pointer-events-none disabled:opacity-50 h-9 px-4 py-2 text-xs font-semibold`;

export const solidButton = `${button} rounded-[1px] bg-accent1 text-white shadow-sm hover:bg-accent1 focus:outline-none focus:ring-2 focus:ring-accent1 focus:ring-offset-2`;
export const ghostButton = `${button} rounded-[2px] border-[1px] border-accent1 bg-white text-accent1 hover:bg-accent hover:text-accent-foreground`;
export const fieldClass =
	'h-9 border-gray-500 bg-transparent text-sm outline-none relative block w-full appearance-none rounded-[1px] border px-3 py-2 text-gray-900 placeholder-gray-500 focus:z-10 focus:border-orange-500 focus:outline-none focus:ring-orange-500 sm:text-sm';
export const panelClass =
	'rounded-md border bg-popover text-popover-foreground shadow-md outline-none duration-75 data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95 data-[side=bottom]:slide-in-from-top-2 px-8 py-4';
