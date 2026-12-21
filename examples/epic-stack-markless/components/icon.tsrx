import type { Children } from '@markless/core';
import sprite from '../assets/sprite.svg?url';
import { iconClass, iconWrapClass, type IconSize } from '../lib/ui.ts';

/** The original's <Icon> without children: an <svg> using the sprite. */
export function Icon({ name, size, class: className, title, hidden }: {
	readonly name: string;
	readonly size?: IconSize;
	readonly class?: string;
	readonly title?: string;
	readonly hidden?: boolean;
}) @{
	<svg class={iconClass(size, className)} aria-hidden={hidden ? 'true' : undefined}>
		@if (title) {
			<title>{title}</title>
		}
		<use href={`${sprite}#${name}`} />
	</svg>
}

/** The original's <Icon> with children: the icon and the text beside it in an inline-flex span. */
export function IconText({ name, size, class: className, children }: {
	readonly name: string;
	readonly size?: IconSize;
	readonly class?: string;
	readonly children?: Children;
}) @{
	<span class={iconWrapClass(size)}>
		<svg class={iconClass(size, className)}>
			<use href={`${sprite}#${name}`} />
		</svg>
		{children}
	</span>
}
