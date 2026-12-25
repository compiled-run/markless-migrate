// Read before prism-core runs: Prism takes its settings from the page's global, and must not colour the page by itself.
const page = window as unknown as { Prism?: unknown };
export const before = page.Prism;
page.Prism = { manual: true, disableWorkerMessageHandler: true };
