// src/components/supabase/layout.tsx: the frame of the forgot-password and set-password pages (the logo panel on
// wide screens, the form in a 350 px column) and the notifications.
import type { Children } from '@markless/core';
import { Toaster } from './toaster.tsrx';
import { DARK_MODE_LOGO } from '../lib/logos.ts';

export function AuthLayout({ children }: { children?: Children }) @{
	<div id="root">
		<div class="min-h-screen flex">
			<div class="container relative grid flex-col items-center justify-center sm:max-w-none lg:grid-cols-2 lg:px-0">
				<div class="relative hidden h-full flex-col bg-muted p-10 text-white dark:border-r lg:flex">
					<div class="absolute inset-0 bg-zinc-900"></div>
					<div class="relative z-20 flex items-center text-lg font-medium">
						<img class="h-6 mr-2" src={DARK_MODE_LOGO} alt="Atomic CRM" />
						Atomic CRM
					</div>
				</div>
				<div class="lg:p-8">
					<div class="mx-auto flex w-full flex-col justify-center space-y-6 sm:w-[350px]">{children}</div>
				</div>
			</div>
			<Toaster />
		</div>
	</div>
}
