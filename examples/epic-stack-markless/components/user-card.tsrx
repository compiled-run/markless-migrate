import { imgSet, userImgSrc } from '../lib/img.ts';

/** One user in the search results. */
export function UserCard({ username, name, imageObjectKey }: { readonly username: string; readonly name: string; readonly imageObjectKey: string }) @{
	const image = imgSet(userImgSrc(imageObjectKey || null), 256, 256);

	<a
		href={`/users/${username}`}
		class="bg-muted flex h-36 w-44 flex-col items-center justify-center rounded-lg px-5 py-3"
		aria-label={`${name || username} profile`}
	>
		<picture>
			<source width="256" height="256" srcset={image.sources[0]!.srcset} sizes="256px" type="image/avif" />
			<source width="256" height="256" srcset={image.sources[1]!.srcset} sizes="256px" type="image/webp" />
			<img
				width="256"
				height="256"
				loading="lazy"
				decoding="async"
				fetchpriority="low"
				src={image.src}
				alt={name || username}
				class="size-16 rounded-full"
				style="background-repeat:no-repeat"
			/>
		</picture>
		@if (name) {
			<span class="text-body-md w-full overflow-hidden text-center text-ellipsis whitespace-nowrap">{name}</span>
		}
		<span class="text-body-sm text-muted-foreground w-full overflow-hidden text-center text-ellipsis">{username}</span>
	</a>
}
