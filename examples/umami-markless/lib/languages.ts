import { languages } from '@/lib/lang';

export const LANGUAGES = Object.entries(languages as Record<string, { label: string }>).map(([id, { label }]) => ({
	id,
	label,
}));
