// The class names the original's shadcn/ui components compute (app/components/ui/*.tsx), with the same
// class-variance-authority variants and tailwind-merge, so each element carries the original's exact classes.
import { cva } from 'class-variance-authority';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
	return twMerge(clsx(inputs));
}

export const buttonVariants = cva(
	'ring-ring ring-offset-background inline-flex items-center justify-center rounded-md text-sm font-medium ring-offset-2 outline-hidden transition-colors focus-within:ring-2 focus-visible:ring-2 disabled:pointer-events-none disabled:opacity-50',
	{
		variants: {
			variant: {
				default: 'bg-primary text-primary-foreground hover:bg-primary/80',
				destructive: 'bg-destructive text-destructive-foreground hover:bg-destructive/80',
				outline: 'border-input bg-background hover:bg-accent hover:text-accent-foreground border',
				secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/80',
				ghost: 'hover:bg-accent hover:text-accent-foreground',
				link: 'text-primary underline-offset-4 hover:underline',
			},
			size: {
				default: 'h-10 px-4 py-2',
				wide: 'px-24 py-5',
				sm: 'h-9 rounded-md px-3',
				lg: 'h-11 rounded-md px-8',
				pill: 'px-12 py-3 leading-3',
				icon: 'size-10',
			},
		},
		defaultVariants: { variant: 'default', size: 'default' },
	},
);

export type ButtonVariant = 'default' | 'destructive' | 'outline' | 'secondary' | 'ghost' | 'link';
export type ButtonSize = 'default' | 'wide' | 'sm' | 'lg' | 'pill' | 'icon';

export function buttonClass(variant: ButtonVariant | undefined, size: ButtonSize | undefined, className?: string) {
	return cn(buttonVariants({ variant, size, className }));
}

export const inputClass = (className?: string) =>
	cn(
		'border-input bg-background ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring aria-[invalid]:border-input-invalid flex h-10 w-full rounded-md border px-3 py-2 text-base file:border-0 file:bg-transparent file:text-base file:font-medium focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-hidden disabled:cursor-not-allowed disabled:opacity-50 md:text-sm md:file:text-sm',
		className,
	);

export const labelClass = (className?: string) =>
	cn('text-sm leading-none font-medium peer-disabled:cursor-not-allowed peer-disabled:opacity-70', className);

export const textareaClass = (className?: string) =>
	cn(
		'border-input bg-background ring-offset-background placeholder:text-muted-foreground focus-visible:ring-ring aria-[invalid]:border-input-invalid flex min-h-[80px] w-full rounded-md border px-3 py-2 text-base focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-hidden disabled:cursor-not-allowed disabled:opacity-50 md:text-sm',
		className,
	);

const iconSize = { font: 'size-[1em]', xs: 'size-3', sm: 'size-4', md: 'size-5', lg: 'size-6', xl: 'size-7' } as const;
const iconGap = { font: 'gap-1.5', xs: 'gap-1.5', sm: 'gap-1.5', md: 'gap-2', lg: 'gap-2', xl: 'gap-3' } as const;
export type IconSize = keyof typeof iconSize;

export const iconClass = (size: IconSize = 'font', className?: string) => cn(iconSize[size], 'inline self-center', className);
export const iconWrapClass = (size: IconSize = 'font') => `inline-flex items-center ${iconGap[size]}`;
