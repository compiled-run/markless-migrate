import type { Part } from '../parts/index.ts';
import { editor, type Engine } from '../parts/excalidraw/editor.ts';

// The editor's canvases start Excalidraw's engine when shown (mounts.json); its module is a chunk of its own.
export const SITE_PARTS: readonly Part[] = [editor(() => import('./excalidraw-engine.ts') as Promise<unknown> as Promise<Engine>)];
