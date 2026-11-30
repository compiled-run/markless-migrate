import { changedRegions } from '../check/visual.ts';
import type { ControlRecord, RouteRecord, ScopeRecord, Use } from './record.ts';

/** Flags that mean a control does not do what it shows, put first and loud. */
const LOUD = new Set(['dead', 'label-mismatch', 'number-only', 'stuck', 'unreachable', 'first-press-lost']);

const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');
const clip = (text: string, n = 70) => (text.length > n ? `${text.slice(0, n - 1)}…` : text);

function changeOf(u: Use): string {
	if (u.note && !u.by2s) return u.note;
	if (u.navigated) return `went to ${u.navigated}`;
	if (!u.by2s) return 'nothing';
	const parts: string[] = [];
	if (u.picture) parts.push(`picture (${Math.round(u.area * 100)}% of the scope)`);
	if (u.text.added.length || u.text.removed.length) parts.push(`text ${clip(`"${u.text.removed.join(' / ')}" → "${u.text.added.join(' / ')}"`)}`);
	else if (u.tree.added.length || u.tree.removed.length) parts.push(`tree ${clip(u.tree.added.join(' / ') || `removed ${u.tree.removed.join(' / ')}`)}`);
	return `${parts.join(', ') || 'something'} by ${u.firstMs ?? '?'} ms${u.by300 ? '' : ' (not by 300 ms)'}`;
}

function useLine(u: Use): string {
	const extras = [u.sounds.length ? `sound ${[...new Set(u.sounds)].join(', ')}` : '', u.errors.length ? `${u.errors.length} error${u.errors.length > 1 ? 's' : ''}` : ''].filter(Boolean);
	const strip = u.strip ? ` [frames](${u.strip})` : '';
	return `${u.how}: ${changeOf(u)}${extras.length ? `; ${extras.join('; ')}` : ''}${strip}`;
}

function controlRow(c: ControlRecord): string {
	const uses = [...c.uses, ...(c.fresh ? [{ ...c.fresh, how: `fresh page, ${c.fresh.how}` }] : []), ...(c.touch ? [c.touch] : [])];
	const flags = c.flags.length ? c.flags.map((f) => `**${f.kind}**: ${f.detail}`).join('<br>') : 'none';
	return `| ${cell(c.name || '(no name)')} | ${c.role}${c.kind !== 'button' && c.kind !== c.role ? ` (${c.kind})` : ''} | ${cell(uses.map(useLine).join('<br>'))} | ${cell(flags)} |`;
}

function scopeSection(s: ScopeRecord, n: number): string {
	const lines = [`## Scope ${n}: \`${s.selector}\` #${s.index + 1}${s.label ? ` (${clip(s.label, 80)})` : ''}`, ''];
	const shots = Object.entries(s.rest)
		.filter(([, f]) => f)
		.map(([name, f]) => `[${name}](${f})`);
	lines.push(`At rest: ${shots.join(' · ')}${s.ambient > 0.002 ? ` · moves on its own over ${Math.round(s.ambient * 100)}% of its area (masked out)` : ''}`, '');
	if (s.controls.length) {
		lines.push('| Control | Role | How it was used: what changed | Flags |', '| --- | --- | --- | --- |');
		for (const c of s.controls) lines.push(controlRow(c));
	} else lines.push('No controls in this scope.');
	lines.push('');
	lines.push(`Tab order: ${s.tabOrder.length ? s.tabOrder.join(' → ') : '(nothing focusable)'}`);
	lines.push(`Tab leaves every control: ${s.traps.length ? `no: ${s.traps.join(', ')}` : 'yes'}`);
	lines.push(`axe: ${s.axe.length ? s.axe.map((v) => `${v.id} (${v.impact}, ${v.count}: ${v.help}; ${v.targets.join(', ')})`).join('; ') : 'no violations'}`);
	for (const f of s.flags) lines.push(`**${f.kind}**: ${f.detail}`);
	for (const note of s.notes ?? []) lines.push(`Note: ${note}`);
	lines.push('');
	return lines.join('\n');
}

export function recordMarkdown(r: RouteRecord): string {
	const flags = r.scopes.flatMap((s, k) => [...s.flags.map((f) => ({ ...f, detail: `scope ${k + 1}: ${f.detail}` })), ...s.controls.flatMap((c) => c.flags.map((f) => ({ ...f, detail: `scope ${k + 1}, "${c.name}": ${f.detail}` })))]);
	const counts = new Map<string, number>();
	for (const f of flags) counts.set(f.kind, (counts.get(f.kind) ?? 0) + 1);
	const controls = r.scopes.reduce((n, s) => n + s.controls.length, 0);
	const out = [
		`# Record of ${r.route}`,
		'',
		`${r.origin}${r.route}, ${r.at}. ${r.scopes.length} scope${r.scopes.length === 1 ? '' : 's'}, ${controls} controls, each used as a person would; a change is the scope's pixels (outside what moves on its own), its text or its accessibility tree, within 2 s. No verdict: read the flags.`,
		'',
		`Time: ${(r.totalMs / 1000).toFixed(1)} s (${Object.entries(r.profile)
			.filter(([, ms]) => ms > 0)
			.map(([p, ms]) => `${p} ${(ms / 1000).toFixed(1)} s`)
			.join(', ')}; scopes run side by side, so each phase counts the time any scope was in it).`,
		'',
		`Only the scopes were touched (${[...new Set(r.scopes.map((s) => `\`${s.selector}\``))].join(', ')}): nothing outside them was clicked, hovered, focused or typed into (Tab is checked against stand-ins put at each scope's edges).`,
		'',
		`Flags: ${counts.size ? [...counts].map(([k, n]) => `${n} ${k}`).join(', ') : 'none'}.`,
		'',
	];
	const loud = flags.filter((f) => LOUD.has(f.kind));
	if (loud.length) out.push('## Controls that do not do what they show', '', ...loud.map((f) => `- **${f.kind.toUpperCase()}** ${f.detail}`), '');
	const rest = flags.filter((f) => !LOUD.has(f.kind));
	if (rest.length) out.push('## Other flags', '', ...rest.map((f) => `- **${f.kind}** ${f.detail}`), '');
	if (r.loadErrors.length) out.push(`Errors while loading: ${r.loadErrors.join('; ')}`, '');
	if (r.against) out.push(`## Against ${r.against.dir}`, '', ...(r.against.differences.length ? r.against.differences.map((d) => `- ${d}`) : ['No difference from the kept record.']), '');
	r.scopes.forEach((s, k) => out.push(scopeSection(s, k + 1)));
	return `${out.join('\n')}\n`;
}

const useKey = (u: Use) => u.how;
/** A sound by its take: each play picks one of a take's numbered variations at random. */
const sounds = (files: readonly string[]) => [...new Set(files.map((f) => f.replace(/-\d+(\.\w+)$/, '$1')))].sort();
const flagSet = (c: ControlRecord) => new Set(c.flags.map((f) => f.kind));

/** What differs between a kept record and this one: controls, what each use changed, flags, accessibility and the rest shots. */
export function compareRecords(kept: RouteRecord, now: RouteRecord, keptImage: (file: string) => Buffer | undefined, nowImage: (file: string) => Buffer | undefined): string[] {
	const out: string[] = [];
	const key = (s: ScopeRecord) => `${s.selector} #${s.index + 1}`;
	const keptScopes = new Map(kept.scopes.map((s) => [key(s), s]));
	for (const s of now.scopes) {
		const old = keptScopes.get(key(s));
		keptScopes.delete(key(s));
		if (!old) {
			out.push(`${key(s)}: new scope`);
			continue;
		}
		const name = (c: ControlRecord) => `${key(s)} "${c.name || c.role}"`;
		const oldControls = [...old.controls];
		for (const c of s.controls) {
			const at = oldControls.findIndex((o) => o.name === c.name && o.role === c.role);
			if (at < 0) {
				out.push(`${name(c)}: new control`);
				continue;
			}
			const o = oldControls.splice(at, 1)[0]!;
			const oldUses = new Map(o.uses.map((u) => [useKey(u), u]));
			for (const u of c.uses) {
				const was = oldUses.get(useKey(u));
				if (!was) continue;
				if (was.by2s !== u.by2s) out.push(`${name(c)}, ${u.how}: ${was.by2s ? 'changed something before, nothing now' : 'changed nothing before, now changes something'}`);
				else if (JSON.stringify(was.text) !== JSON.stringify(u.text)) out.push(`${name(c)}, ${u.how}: text change was "${was.text.removed.join(' / ')}" → "${was.text.added.join(' / ')}", now "${u.text.removed.join(' / ')}" → "${u.text.added.join(' / ')}"`);
				const a = sounds(was.sounds);
				const b = sounds(u.sounds);
				if (a.join() !== b.join()) out.push(`${name(c)}, ${u.how}: sound was ${a.join(', ') || 'none'}, now ${b.join(', ') || 'none'}`);
			}
			const before = flagSet(o);
			const after = flagSet(c);
			for (const f of after) if (!before.has(f)) out.push(`${name(c)}: newly flagged ${f}`);
			for (const f of before) if (!after.has(f)) out.push(`${name(c)}: no longer flagged ${f}`);
		}
		for (const o of oldControls) out.push(`${key(s)} "${o.name || o.role}": control gone`);
		const axeOld = new Set(old.axe.map((v) => v.id));
		const axeNow = new Set(s.axe.map((v) => v.id));
		for (const id of axeNow) if (!axeOld.has(id)) out.push(`${key(s)}: new axe violation ${id}`);
		for (const id of axeOld) if (!axeNow.has(id)) out.push(`${key(s)}: axe violation ${id} gone`);
		if (old.tabOrder.join('\n') !== s.tabOrder.join('\n')) out.push(`${key(s)}: Tab order was ${old.tabOrder.join(' → ') || '(none)'}, now ${s.tabOrder.join(' → ') || '(none)'}`);
		for (const name of ['light1280', 'dark1280', 'light390', 'dark390'] as const) {
			const a = old.rest[name] ? keptImage(old.rest[name]) : undefined;
			const b = s.rest[name] ? nowImage(s.rest[name]) : undefined;
			if (!a || !b) continue;
			const moved = changedRegions(a, b, [...(old.ambientBoxes ?? []), ...s.ambientBoxes]);
			if (moved.length) out.push(`${key(s)}: at rest (${name}) looks different in ${moved.length} area${moved.length > 1 ? 's' : ''}, first at ${Math.round(moved[0]!.x)},${Math.round(moved[0]!.y)}`);
		}
	}
	for (const k of keptScopes.keys()) out.push(`${k}: scope gone`);
	return out;
}
