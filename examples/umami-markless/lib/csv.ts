/** Saves rows as a CSV file. A cell a spreadsheet would run as a formula is written as text. */
export function saveCsv(name: string, rows: readonly (readonly (string | number)[])[]): void {
	const cell = (value: string | number) => {
		const text = typeof value === 'string' && /^[=+\-@\t\r]/.test(value) ? `'${value}` : String(value);
		return /[",\n\r]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
	};
	const url = URL.createObjectURL(
		new Blob([rows.map((row) => row.map(cell).join(',')).join('\r\n')], { type: 'text/csv' }),
	);
	const link = document.createElement('a');
	link.href = url;
	link.download = name;
	link.click();
	URL.revokeObjectURL(url);
}
