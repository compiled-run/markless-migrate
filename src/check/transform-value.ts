type Vec = [number, number, number];
type Lin = [Vec, Vec, Vec];

const I = (): Lin => [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const mul = (a: Lin, b: Lin): Lin => a.map((row) => [0, 1, 2].map((j) => row[0] * b[0][j]! + row[1] * b[1][j]! + row[2] * b[2][j]!)) as Lin;
const apply = (a: Lin, v: Vec): Vec => a.map((row) => row[0] * v[0] + row[1] * v[1] + row[2] * v[2]) as Vec;
const add = (a: Vec, b: Vec): Vec => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

const unitOf = (t: string) => t.replace(/^[-+]?(\d+\.?\d*|\.\d+)(e[-+]?\d+)?/i, '');

/** One length: pixels, or a share of the element's own box. */
function length(text: string): { px: number; pct: number } | undefined {
	const t = text.trim();
	const n = Number.parseFloat(t);
	if (!Number.isFinite(n)) return undefined;
	const unit = unitOf(t);
	if (unit === '%') return { px: 0, pct: n / 100 };
	if (unit === 'px' || (unit === '' && n === 0)) return { px: n, pct: 0 };
	return undefined;
}

function angle(text: string): number | undefined {
	const t = text.trim();
	const n = Number.parseFloat(t);
	if (!Number.isFinite(n)) return undefined;
	const unit = unitOf(t);
	const per: Record<string, number> = { deg: Math.PI / 180, rad: 1, turn: 2 * Math.PI, grad: Math.PI / 200, '': n === 0 ? 0 : Number.NaN };
	const k = per[unit];
	return k === undefined || Number.isNaN(k) ? undefined : n * k;
}

const rot = (axis: 0 | 1 | 2, a: number): Lin => {
	const [c, s] = [Math.cos(a), Math.sin(a)];
	if (axis === 2) return [[c, -s, 0], [s, c, 0], [0, 0, 1]];
	if (axis === 0) return [[1, 0, 0], [0, c, -s], [0, s, c]];
	return [[c, 0, s], [0, 1, 0], [-s, 0, c]];
};

interface Step {
	readonly lin: Lin;
	readonly px: Vec;
	/** Translation by shares of the box: x and y of the element's width and height. */
	readonly pct: [number, number];
}

function step(name: string, args: readonly string[]): Step | undefined {
	const none = { lin: I(), px: [0, 0, 0] as Vec, pct: [0, 0] as [number, number] };
	const lens = args.map(length);
	const nums = args.map((a) => Number(a.trim()));
	const translate = (x?: { px: number; pct: number }, y?: { px: number; pct: number }, z?: { px: number; pct: number }) => (x && y && z && !z.pct ? { ...none, px: [x.px, y.px, z.px] as Vec, pct: [x.pct, y.pct] as [number, number] } : undefined);
	const zero = { px: 0, pct: 0 };
	const scale = (x: number, y: number, z: number) => ([x, y, z].every(Number.isFinite) ? { ...none, lin: [[x, 0, 0], [0, y, 0], [0, 0, z]] as Lin } : undefined);
	switch (name) {
		case 'translate': return args.length <= 2 ? translate(lens[0], args.length > 1 ? lens[1] : zero, zero) : undefined;
		case 'translatex': return translate(lens[0], zero, zero);
		case 'translatey': return translate(zero, lens[0], zero);
		case 'translatez': return translate(zero, zero, lens[0]);
		case 'translate3d': return args.length === 3 ? translate(lens[0], lens[1], lens[2]) : undefined;
		case 'scale': return args.length <= 2 ? scale(nums[0]!, nums[args.length > 1 ? 1 : 0]!, 1) : undefined;
		case 'scalex': return scale(nums[0]!, 1, 1);
		case 'scaley': return scale(1, nums[0]!, 1);
		case 'scalez': return scale(1, 1, nums[0]!);
		case 'scale3d': return args.length === 3 ? scale(nums[0]!, nums[1]!, nums[2]!) : undefined;
		case 'rotate':
		case 'rotatez':
		case 'rotatex':
		case 'rotatey': {
			const a = angle(args[0] ?? '');
			return a === undefined || args.length !== 1 ? undefined : { ...none, lin: rot(name === 'rotatex' ? 0 : name === 'rotatey' ? 1 : 2, a) };
		}
		case 'skew':
		case 'skewx':
		case 'skewy': {
			const ax = name === 'skewy' ? 0 : angle(args[0] ?? '');
			const ay = name === 'skewx' ? 0 : angle(name === 'skewy' ? (args[0] ?? '') : (args[1] ?? '0'));
			return ax === undefined || ay === undefined ? undefined : { ...none, lin: [[1, Math.tan(ax), 0], [Math.tan(ay), 1, 0], [0, 0, 1]] };
		}
		case 'matrix': {
			if (nums.length !== 6 || !nums.every(Number.isFinite)) return undefined;
			const [a, b, c, d, e, f] = nums as [number, number, number, number, number, number];
			return { lin: [[a, c, 0], [b, d, 0], [0, 0, 1]], px: [e, f, 0], pct: [0, 0] };
		}
		case 'matrix3d': {
			if (nums.length !== 16 || !nums.every(Number.isFinite) || nums[3] || nums[7] || nums[11] || nums[15] !== 1) return undefined;
			const m = nums;
			return { lin: [[m[0]!, m[4]!, m[8]!], [m[1]!, m[5]!, m[9]!], [m[2]!, m[6]!, m[10]!]], px: [m[12]!, m[13]!, m[14]!], pct: [0, 0] };
		}
		default: return undefined;
	}
}

const r = (n: number) => String(Math.round(n * 1000) / 1000 || 0);

/**
 * A transform value as the one transform it is, whatever functions write it: `translate(0px)`, `translate3d(0px, 0px, 0px)`
 * and `none` read alike. A translation by a share of the box stays a share (`%`), since it is resolved against each side's
 * own box. A value with a function or unit this does not resolve (perspective, em) is left as written.
 */
export function canonicalTransform(value: string): string {
	const text = value.trim().toLowerCase();
	let lin = I();
	let px: Vec = [0, 0, 0];
	let pct: [Vec, Vec] = [[0, 0, 0], [0, 0, 0]];
	if (text !== 'none') {
		let rest = text;
		while (rest.trim()) {
			const open = rest.indexOf('(');
			const close = rest.indexOf(')', open);
			if (open < 0 || close < 0) return value;
			const s = step(rest.slice(0, open).trim(), rest.slice(open + 1, close).split(','));
			if (!s) return value;
			px = add(px, apply(lin, s.px));
			pct = [add(pct[0], apply(lin, [s.pct[0], 0, 0])), add(pct[1], apply(lin, [0, s.pct[1], 0]))];
			lin = mul(lin, s.lin);
			rest = rest.slice(close + 1);
		}
	}
	return `affine(${lin.flat().map(r).join(' ')}; ${px.map(r).join(' ')}; ${[...pct[0], ...pct[1]].map(r).join(' ')}%)`;
}
