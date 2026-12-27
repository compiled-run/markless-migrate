import { Link } from '@markless/router';

const linkClass = 'line-clamp-2 block rounded-l-full py-2 pl-8 pr-6 text-base lg:text-xl';

/** One note in the list beside the open one, marked when it is the open one. */
export function NoteLink({ username, id, title, active }: {
	readonly username: string;
	readonly id: string;
	readonly title: string;
	/** The open note's id. */
	readonly active: string;
}) @{
	<Link
		aria-current={active === id ? 'page' : undefined}
		class={active === id ? `${linkClass} bg-accent` : linkClass}
		href="/users/[username]/notes/[noteId]"
		params={{ username, noteId: id }}
		scroll={false}
	>
		{title}
	</Link>
}
