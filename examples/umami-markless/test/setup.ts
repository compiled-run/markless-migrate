// What the original's src/test/setup.ts gives its tests, without its React parts.
import { afterEach, vi } from 'vitest';

if (typeof window !== 'undefined') window.scrollTo = vi.fn();
afterEach(() => {
	vi.restoreAllMocks();
});
