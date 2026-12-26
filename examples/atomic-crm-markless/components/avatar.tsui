// ui/avatar.tsx over Base UI's Avatar: the initials, coloured by their hash, until the picture has loaded, then the
// picture; a blocked or broken one keeps the initials. Both are in the page, and a script of the document shows the one
// that applies (lib/avatars.ts): nothing here changes with the picture, so a page change keeps the element as it is.
// A company's logo (`logoOf`: its name) is shown whole (companies/CompanyAvatar.tsx), a person's picture fills the
// circle; `user`: the user menu's.
import { avatar, avatarFallback, avatarImage } from '../lib/ui.ts';

export function Avatar({ src, first, second, cls, fallbackCls, title, size, logoOf, user }: { src?: string | null; first?: string; second?: string; cls?: string; fallbackCls?: string; title?: string; size?: string; logoOf?: string; user?: boolean }) @{
	const text = `${first ?? ''}${second ?? ''}`;

	<span data-slot="avatar" data-size="default" class={avatar(cls)} title={title} style={size}>
		<img hidden alt={logoOf ?? ''} data-slot="avatar-image" role={user ? 'presentation' : undefined} class={avatarImage(logoOf === undefined ? undefined : 'object-contain')} src={src || undefined} />
		<span data-slot="avatar-fallback" class={avatarFallback(text, fallbackCls)}>{first ?? ''}{second ?? ''}</span>
	</span>
}
