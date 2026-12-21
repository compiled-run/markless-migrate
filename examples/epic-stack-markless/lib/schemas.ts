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

export const SignupSchema = z.object({ email: EmailSchema });

export const verificationTypes = ['onboarding', 'reset-password', 'change-email', '2fa'] as const;
export const VerifySchema = z.object({
	code: z.string().min(6).max(6),
	type: z.enum(verificationTypes),
	target: z.string(),
	redirectTo: z.string().optional(),
});

export const OnboardingSchema = z
	.object({
		username: UsernameSchema,
		name: NameSchema,
		agreeToTermsOfServiceAndPrivacyPolicy: z.boolean({
			required_error: 'You must agree to the terms of service and privacy policy',
		}),
		remember: z.boolean().optional(),
		redirectTo: z.string().optional(),
	})
	.and(PasswordAndConfirmPasswordSchema);

export const ForgotPasswordSchema = z.object({ usernameOrEmail: z.union([EmailSchema, UsernameSchema]) });

export const ResetPasswordSchema = PasswordAndConfirmPasswordSchema;

export const ProfileFormSchema = z.object({
	name: NameSchema.nullable().default(null),
	username: UsernameSchema,
});

export const ChangePasswordSchema = z
	.object({ currentPassword: PasswordSchema, newPassword: PasswordSchema, confirmNewPassword: PasswordSchema })
	.superRefine(({ confirmNewPassword, newPassword }, ctx) => {
		if (confirmNewPassword !== newPassword) {
			ctx.addIssue({ path: ['confirmNewPassword'], code: z.ZodIssueCode.custom, message: 'The passwords must match' });
		}
	});

export const CreatePasswordSchema = PasswordAndConfirmPasswordSchema;

export const ChangeEmailSchema = z.object({ email: EmailSchema });

export const OnboardingProviderSchema = z.object({
	username: UsernameSchema,
	name: NameSchema,
	agreeToTermsOfServiceAndPrivacyPolicy: z.boolean({
		required_error: 'You must agree to the terms of service and privacy policy',
	}),
	remember: z.boolean().optional(),
	redirectTo: z.string().optional(),
});
