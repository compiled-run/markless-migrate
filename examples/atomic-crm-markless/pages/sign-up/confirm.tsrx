// /sign-up/confirm: acrm/login/ConfirmationRequired.tsx: "Please follow the link we just sent you by email to confirm
// your account." under the brand (shown after a sign-up that needs a confirmed email).
import { Brand } from '../../components/brand.tsrx';
import { Toaster } from '../../components/toaster.tsrx';

export default function SignUpConfirm() @{
	<div id="root">
		<div class="h-screen p-8">
			<Brand variant="signup" />
			<div class="h-full text-center">
				<div class="max-w-sm mx-auto h-full flex flex-col justify-center gap-4">
					<h1 class="text-2xl font-bold mb-4">Welcome to Atomic CRM</h1>
					<p class="text-base mb-4">Please follow the link we just sent you by email to confirm your account.</p>
				</div>
			</div>
			<Toaster />
		</div>
	</div>
}
