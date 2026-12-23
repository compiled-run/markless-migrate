// What a goal or a funnel is made of, as its form holds it and as the server is sent it.
export type StepFilter = {
	readonly key: number;
	readonly property: string;
	readonly operator: string;
	readonly value: string;
};
export type FormStep = {
	readonly key: number;
	readonly type: string;
	readonly value: string;
	readonly filters: readonly StepFilter[];
};
type Saved<T> = Omit<T, 'key' | 'filters'>;
export type Definition = {
	readonly id: string;
	readonly name: string;
	readonly description: string;
	readonly window: string;
	readonly strict: boolean;
	readonly steps: readonly (Saved<FormStep> & { readonly filters: readonly Saved<StepFilter>[] })[];
};

export const MOST_STEPS = 8;
let last = 0;
export const newStep = (): FormStep => ({ key: ++last, type: 'path', value: '', filters: [] });
export const newFilter = (): StepFilter => ({ key: ++last, property: '', operator: 'eq', value: '' });
export const formSteps = (steps: Definition['steps']): FormStep[] =>
	steps.map((step) => ({ ...step, key: ++last, filters: step.filters.map((one) => ({ ...one, key: ++last })) }));

/** One line of the form for each step, each filter of an event, and the button that adds one. */
export type Line = {
	readonly key: string;
	readonly kind: 'step' | 'filter' | 'more';
	readonly step: number;
	readonly filter: number;
	readonly type: string;
	readonly event: string;
	readonly value: string;
	readonly property: string;
	readonly operator: string;
	readonly first: boolean;
};
export function linesOf(steps: readonly FormStep[], canFilter: boolean): Line[] {
	return steps.flatMap((step, i): Line[] => {
		const line = {
			step: step.key,
			filter: 0,
			type: step.type,
			event: step.value,
			value: step.value,
			property: '',
			operator: 'eq',
			first: i === 0,
		};
		const own =
			step.type === 'event' && canFilter
				? [
						...step.filters.map((one): Line => ({
							...line,
							key: `f${one.key}`,
							kind: 'filter',
							filter: one.key,
							value: one.value,
							property: one.property,
							operator: one.operator,
						})),
						{ ...line, key: `m${step.key}`, kind: 'more' as const },
					]
				: [];
		return [{ ...line, key: `s${step.key}`, kind: 'step' }, ...own];
	});
}

export const changeStep = (steps: readonly FormStep[], key: number, change: Partial<FormStep>): FormStep[] =>
	steps.map((one) => (one.key === key ? { ...one, ...change } : one));
export const changeFilter = (
	steps: readonly FormStep[],
	key: number,
	filter: number,
	change: Partial<StepFilter>,
): FormStep[] =>
	steps.map((one) =>
		one.key === key
			? { ...one, filters: one.filters.map((each) => (each.key === filter ? { ...each, ...change } : each)) }
			: one,
	);

/** The body the server takes, for either kind. */
export function definitionBody(
	of: string,
	form: {
		readonly name: string;
		readonly description: string;
		readonly window: string;
		readonly strict: boolean;
		readonly steps: readonly FormStep[];
	},
): object {
	const { name, description, window, strict, steps } = form;
	if (of === 'goals') return { name, description, parameters: { type: steps[0]!.type, value: steps[0]!.value } };
	return {
		name,
		description,
		parameters: {
			window,
			strict,
			steps: steps.map(({ type, value, filters }) => ({
				type,
				value,
				filters:
					type === 'event'
						? filters.map(({ property, operator, value }) => ({ property, operator, value }))
						: [],
			})),
		},
	};
}
