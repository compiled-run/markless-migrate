// The original's sendEmail (app/utils/email.server.ts) and its react-email messages, written out as the HTML and
// text react-email renders for them (the original's tests read the text for the code and the link).
const head =
	'<!DOCTYPE html PUBLIC "-//W3C//DTD XHTML 1.0 Transitional//EN" "http://www.w3.org/TR/xhtml1/DTD/xhtml1-transitional.dtd"><html dir="ltr" lang="en"><head></head><!--$--><!--html--><table align="center" width="100%" border="0" cellPadding="0" cellSpacing="0" role="presentation" style="max-width:37.5em"><tbody><tr style="width:100%"><td>';
const tail = '</td></tr></tbody></table><!--/$--></html>';
const text = (inner: string) => `<p style="font-size:14px;line-height:24px;margin-top:16px;margin-bottom:16px">${inner}</p>`;
const escape = (value: string) =>
	value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#x27;');

/** A message with a code and a link: sign-up, password reset, email change. */
export function codeEmail(title: string, linkIntro: string, otp: string, url: string) {
	return {
		html: `${head}<h1>${text(escape(title))}</h1><p>${text(`Here&#x27;s your verification code: <strong>${escape(otp)}</strong>`)}</p><p>${text(escape(linkIntro))}</p><a href="${escape(url)}" style="color:#067df7;text-decoration-line:none" target="_blank">${escape(url)}</a>${tail}`,
		text: `${title.toUpperCase()}\n\n\n\nHere's your verification code: ${otp}\n\n\n\n\n\n${linkIntro}\n\n\n\n${url}`,
	};
}

export function emailChangedNotice(userId: string) {
	const lines = [
		"We're writing to let you know that your Epic Notes email has been changed.",
		'If you changed your email address, then you can safely ignore this. But if you did not change your email address, then please contact support immediately.',
	];
	return {
		html: `${head}<h1>${text('Your Epic Notes email has been changed')}</h1>${lines.map((line) => `<p>${text(escape(line))}</p>`).join('')}<p>${text(`Your Account ID: <!-- -->${escape(userId)}`)}</p>${tail}`,
		text: `YOUR EPIC NOTES EMAIL HAS BEEN CHANGED\n\n\n\n${lines.join('\n\n\n\n\n\n')}\n\n\n\n\n\nYour Account ID: ${userId}\n\n`,
	};
}

export async function sendEmail(options: { to: string; subject: string; html: string; text: string }) {
	const email = { from: 'hello@epicstack.dev', ...options };
	if (!process.env.RESEND_API_KEY && !process.env.MOCKS) {
		console.error(`RESEND_API_KEY not set and we're not in mocks mode.`);
		console.error(`To send emails, set the RESEND_API_KEY environment variable.`);
		console.error(`Would have sent the following email:`, JSON.stringify(email));
		return { status: 'success' as const };
	}
	const response = await fetch('https://api.resend.com/emails', {
		method: 'POST',
		body: JSON.stringify(email),
		headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
	});
	const data = (await response.json()) as { id?: string; message?: string };
	if (response.ok && typeof data.id === 'string') return { status: 'success' as const };
	return { status: 'error' as const, error: { message: typeof data.message === 'string' ? data.message : 'Unknown Error' } };
}
