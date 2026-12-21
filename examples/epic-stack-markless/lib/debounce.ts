// The original's useDebounce around a form submit: the last change wins once the field has been still for `ms`.
let timer: ReturnType<typeof setTimeout> | undefined;

export function debounceSubmit(form: HTMLFormElement, ms: number) {
	clearTimeout(timer);
	timer = setTimeout(() => form.requestSubmit(), ms);
}
