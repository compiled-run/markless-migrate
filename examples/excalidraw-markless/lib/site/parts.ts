import type { Part } from '../parts/index.ts';
import { editor, type Engine } from '../parts/excalidraw/editor.ts';
import * as menu from '../parts/radix/dropdown-menu.ts';

// The editor's canvases start Excalidraw's engine when shown (mounts.json); its module is a chunk of its own.
// Its menus are Radix DropdownMenus inside the editor package, which the app's own source does not import: the port is named here, after the editor's part.
export const SITE_PARTS: readonly Part[] = [editor(() => import('./excalidraw-engine.ts') as Promise<unknown> as Promise<Engine>), menu];
