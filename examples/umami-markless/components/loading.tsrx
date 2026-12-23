/** The kit's three dots, in the middle of the box they are in. */
export function Dots() @{
	<div class="relative flex flex-col" style="width:100%;height:100%;min-height:inherit;flex-grow:1">
		<div role="status" aria-label="Loading" data-slot="loading" class="relative flex justify-center items-center flex-1 pointer-events-none absolute inset-0 m-auto">
			<div class="flex flex-row items-center gap-1.5">
				<div class="zen-dot w-2 h-2"></div>
				<div class="zen-dot w-2 h-2"></div>
				<div class="zen-dot w-2 h-2"></div>
			</div>
		</div>
	</div>
}

export function Spinner({ size = 'w-7 h-7' }: { size?: string }) @{
	<div role="status" aria-label="Loading" data-slot="spinner" class={`relative inline-flex justify-center items-center ${size}`}>
		<svg viewBox="25 25 50 50" class="zen-spinner-svg w-full h-full">
			<circle class="zen-spinner-track stroke-interactive" cx="50" cy="50" r="20"></circle>
			<circle class="zen-spinner-fill stroke-primary" cx="50" cy="50" r="20"></circle>
		</svg>
	</div>
}
