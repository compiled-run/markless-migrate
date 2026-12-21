// The original's form schemas, shared by each form's browser half (validation before sending) and its action.
import { z } from 'zod';
import { EmailSchema, NameSchema, PasswordAndConfirmPasswordSchema, PasswordSchema, UsernameSchema } from './validation.ts';

export const LoginFormSchema = z.object({
	username: UsernameSchema,
	password: PasswordSchema,
	redirectTo: z.string().optional(),
	remember: z.boolean().optional(),
});

export { EmailSchema, NameSchema, PasswordAndConfirmPasswordSchema, PasswordSchema, UsernameSchema };

// app/routes/users/$username/notes/+shared/note-editor.tsx, without the image files (uploads are out of scope).
export const NoteEditorSchema = z.object({
	id: z.string().optional(),
	title: z.string().min(1).max(100),
	content: z.string().min(1).max(10000),
});
