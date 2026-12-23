import { eachRound, pasteCode, stepDigit, typeDigit } from '../../lib/otp.ts';
import { fieldBox, fieldInput } from '../../lib/ui.ts';

const DIGITS = [1, 2, 3, 4, 5, 6];

/** Six digits. A new `round` empties them and starts again at the first. */
export function CodeField({ round, onChange, autofocus = false, disabled = false, busy = false }: { round: number; onChange: (code: string) => void; autofocus?: boolean; disabled?: boolean; busy?: boolean }) @{
	<div class="flex flex-row gap-2" role="group" attach={eachRound(round, autofocus)} onInput={(event: InputEvent) => onChange(typeDigit(event))} onPaste={(event: ClipboardEvent) => onChange(pasteCode(event))} onKeydown={(event: KeyboardEvent) => {
		if (['Backspace', 'ArrowLeft', 'ArrowRight'].includes(event.key)) onChange(stepDigit(event));
	}}>
		@for (const digit of DIGITS; key digit) {
			<div class={fieldBox} style="width:32px"><input class={fieldInput} style="padding-inline:8px" inputmode="numeric" autocomplete="one-time-code" aria-label={`Digit ${digit}`} placeholder="0" disabled={disabled} readonly={busy} /></div>
		}
	</div>
}
