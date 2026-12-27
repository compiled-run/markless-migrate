import sprite from '../assets/sprite.svg?url';

/**
 * The original's GeneralErrorBoundary (app/components/error-boundary.tsx) as a route shows it: a 404 from the
 * catch-all route names the path, any other status shows "<status> <message>".
 */
export function ErrorBoundary({ status, message, pathname = "" }: { readonly status: number; readonly message: string; readonly pathname?: string }) @{
	<div class="text-h2 container flex items-center justify-center p-20">
		@if (status === 404 && pathname !== '') {
			<div class="flex flex-col gap-6">
				<div class="flex flex-col gap-3">
					<h1>We can't find this page:</h1>
					<pre class="text-body-lg break-all whitespace-pre-wrap">{pathname}</pre>
				</div>
				<a href="/" class="text-body-md underline">
					<span class="inline-flex items-center gap-1.5">
						<svg class="size-[1em] inline self-center">
							<use href={`${sprite}#arrow-left`} />
						</svg>
						Back to home
					</span>
				</a>
			</div>
		} @else {
			<p>{`${status} ${message}`}</p>
		}
	</div>
}
