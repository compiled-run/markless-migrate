/** Two days (yyyy-mm-dd) as an address writes a range: from the first moment of one to the last of the other, here. */
export function rangeOfDays(from: string, to: string): string {
	return `range:${+new Date(`${from}T00:00:00`)}:${+new Date(`${to}T23:59:59.999`)}`;
}
