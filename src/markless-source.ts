/** A Markless component file: `.tsui`, or `.tsrx` in an app on Markless before 0.28. */
export const isMarklessSource = (path: string): boolean => path.endsWith('.tsui') || path.endsWith('.tsrx');

/** The names an app's document module can have; an app has one of them. */
export const DOCUMENTS: readonly string[] = ['document.tsui', 'document.tsrx'];
