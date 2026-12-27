// The kit's AutocompleteArrayInput over fixed choices (a deal's categories, the board's filter by them): the chosen ones in the order
// of the choices, whatever order they were picked in, and the others as cmdk finds and ranks them for what is typed.
import { ranked } from './command-score.ts';
import type { Labeled } from './config.ts';

export interface Choice {
	readonly id: string;
	readonly name: string;
}
const choice = (c: Labeled): Choice => ({ id: c.value, name: c.label });
/** (One that is no choice any more stays chosen and is not shown.) */
export const chipsOf = (choices: Labeled[], values: string[]): Choice[] => choices.filter((c) => values.includes(c.value)).map(choice);
/** The one taken back by Backspace: the last picked, wherever its badge stands. */
export const lastOf = (values: readonly string[]): string => values.at(-1) ?? '';
export const others = (choices: Labeled[], values: string[], query: string): Choice[] => ranked(choices.filter((c) => !values.includes(c.value)).map(choice), query, (c) => ({ value: c.id, keywords: [c.name] }));
