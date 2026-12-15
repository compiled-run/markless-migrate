// Copies, byte for byte from the original's build, the files the original loads only inside a declared state, through a CSS variable in
// an inline style (the sidebar's promo tabs), which convert does not copy yet. Run after convert.
// Usage: node deploy/excalidraw/copy-state-assets.ts
import { copyFile } from 'node:fs/promises';
import { join } from 'node:path';

const build = join(process.env.MM_UPSTREAMS ?? join(import.meta.dirname, '../../../mm-upstreams'), 'excalidraw/excalidraw-app/build');
const publicDir = join(import.meta.dirname, '../../examples/excalidraw-markless/public');
// excalidraw-app's AppSidebar: each promo tab's image, in the light and the dark theme.
const FILES = ['sidebar-comments-promo-light.jpg', 'sidebar-comments-promo-dark.jpg', 'sidebar-presentation-promo-light.jpg', 'sidebar-presentation-promo-dark.jpg'];
for (const file of FILES) await copyFile(join(build, file), join(publicDir, file));
console.log(`copied ${FILES.length} files from ${build}`);
