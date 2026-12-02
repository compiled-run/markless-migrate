// A page whose first screen is a canvas a visitor draws on, as a whiteboard is: a toolbar of pressed buttons (Select, chosen at
// load, and Rectangle), and a rectangle drawn by dragging with Rectangle chosen, its colour picked by Math.random. `ignores`
// draws nothing on a drag; `animated` keeps the drawn rectangle's dashes marching after the drag, so the canvas never holds still.
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export type Variant = 'base' | 'ignores' | 'animated';

function page(variant: Variant): string {
	return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Board</title>
<style>body { margin: 0; font: 14px sans-serif; } canvas { position: fixed; inset: 0; } [role=toolbar] { position: fixed; top: 8px; left: 50%; translate: -50% 0; z-index: 1; display: flex; gap: 4px; } [aria-pressed=true] { background: #ccd; }</style></head>
<body><main><h1 style="position: fixed; left: -9999px">Board</h1>
<div role="toolbar" aria-label="Tools"><button type="button" aria-pressed="true">Select</button><button type="button" aria-pressed="false">Rectangle</button></div>
<canvas width="1280" height="800"></canvas></main>
<script>
const canvas = document.querySelector('canvas');
const ctx = canvas.getContext('2d');
const fit = () => { canvas.width = innerWidth; canvas.height = innerHeight; paint(); };
const shapes = [];
let tool = 'select';
let drag = null;
const paint = (draft) => {
	ctx.fillStyle = '#fff';
	ctx.fillRect(0, 0, canvas.width, canvas.height);
	for (const s of [...shapes, ...(draft ? [draft] : [])]) {
		ctx.strokeStyle = s.colour;
		ctx.lineWidth = 3;
		ctx.setLineDash(s.dashed ? [6, 4] : []);
		ctx.lineDashOffset = s.dashed ? performance.now() / 20 : 0;
		ctx.strokeRect(s.x, s.y, s.w, s.h);
		ctx.setLineDash([]);
	}
	if (drag && tool === 'select') {
		ctx.strokeStyle = '#88f';
		ctx.lineWidth = 1;
		ctx.strokeRect(drag.x, drag.y, drag.w, drag.h);
	}
};
for (const button of document.querySelectorAll('[aria-pressed]')) button.addEventListener('click', () => {
	for (const other of document.querySelectorAll('[aria-pressed]')) other.setAttribute('aria-pressed', String(other === button));
	tool = button.textContent === 'Rectangle' ? 'rectangle' : 'select';
});
${variant === 'ignores' ? '' : `canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, y: e.clientY, w: 0, h: 0, colour: ['#c22', '#2a2', '#22c', '#a2a'][Math.floor(Math.random() * 4)] }; canvas.setPointerCapture(e.pointerId); });
canvas.addEventListener('pointermove', (e) => { if (!drag) return; drag.w = e.clientX - drag.x; drag.h = e.clientY - drag.y; paint(tool === 'rectangle' ? drag : undefined); });
canvas.addEventListener('pointerup', () => { if (drag && tool === 'rectangle') { shapes.push(drag); ${variant === 'animated' ? "drag.dashed = true; const march = () => { paint(); requestAnimationFrame(march); }; requestAnimationFrame(march);" : ''} tool = 'select'; for (const b of document.querySelectorAll('[aria-pressed]')) b.setAttribute('aria-pressed', String(b.textContent === 'Select')); } drag = null; paint(); });`}
addEventListener('resize', fit);
fit();
</script></body></html>`;
}

export async function serve(variant: Variant): Promise<{ origin: string; server: Server }> {
	const server = createServer((request, response) => {
		if (new URL(request.url ?? '/', 'http://x').pathname !== '/') return void response.writeHead(404).end('not found');
		response.writeHead(200, { 'content-type': 'text/html' }).end(page(variant));
	});
	await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
	return { origin: `http://127.0.0.1:${(server.address() as AddressInfo).port}`, server };
}
