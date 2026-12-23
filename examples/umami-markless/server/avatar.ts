import { Avatar, Style } from '@dicebear/core';
import lorelei from '@dicebear/styles/lorelei.json';
import { getColor, getPastel } from '@/lib/colors';

const style = new Style(lorelei as never);

/** The face the original gives a visitor, by their session's id. */
export const avatar = (seed: string): string =>
	new Avatar(style, { seed, size: 128, backgroundColor: [getPastel(getColor(seed), 4)] } as never).toString();
