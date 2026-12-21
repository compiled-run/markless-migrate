import { z } from 'zod';
import { data, redirect, safeRedirect } from './http.ts';
import { setTheme } from './sessions.ts';

const ThemeFormSchema = z.object({ theme: z.enum(['system', 'light', 'dark']), redirectTo: z.string().optional() });

/** POST /resources/theme-switch: the original's theme-switch action. */
export async function themeSwitch(request: Request) {
	const formData = await request.formData();
	const parsed = ThemeFormSchema.safeParse(Object.fromEntries(formData));
	if (!parsed.success) throw new Response('Invalid theme received', { status: 400 });
	const { theme, redirectTo } = parsed.data;
	const init = { headers: { 'set-cookie': setTheme(theme) } };
	if (redirectTo) return redirect(safeRedirect(redirectTo), init);
	return data({ result: { status: 'success', initialValue: { theme } } }, init);
}
