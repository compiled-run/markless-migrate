// ui/avatar.tsx over Base UI's Avatar: the fallback (initials, coloured by their hash) until the image has loaded,
// then the image. A blocked or broken image keeps the fallback, as on the original.
import { state } from '@markless/core';
import { loadImage } from '../lib/behaviors.ts';
import { avatar, avatarFallback, avatarImage } from '../lib/ui.ts';

export function Avatar({ src, first, second, cls, fallbackCls, title, size }: { src?: string | null; first?: string; second?: string; cls?: string; fallbackCls?: string; title?: string; size?: string }) @{
	let loaded = state(false);
	const text = `${first ?? ''}${second ?? ''}`;

	<span data-slot="avatar" data-size="default" class={avatar(cls)} title={title} style={size} data-src={src ?? undefined} attach={loadImage} onAvatarload={() => (loaded = true)}>
		@if (loaded) {
			<img alt="" data-slot="avatar-image" role="presentation" class={avatarImage()} src={src ?? ''} />
		} @else {
			<span data-slot="avatar-fallback" class={avatarFallback(text, fallbackCls)}>{first ?? ''}{second ?? ''}</span>
		}
	</span>
}
