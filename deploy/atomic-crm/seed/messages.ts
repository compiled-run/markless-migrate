// Prints the original's English catalog as JSON: ra-language-english, ra-supabase-language-english, its override and
// englishCrmMessages, merged as acrm/providers/commons/i18nProvider.ts merges them.
import { mergeTranslations } from "ra-core";
import englishMessages from "ra-language-english";
import { raSupabaseEnglishMessages } from "ra-supabase-language-english";
import { englishCrmMessages } from "../old/src/components/atomic-crm/providers/commons/englishCrmMessages";
const override = { "ra-supabase": { auth: { password_reset: "Check your emails for a Reset Password message." } } };
process.stdout.write(JSON.stringify(mergeTranslations(englishMessages, raSupabaseEnglishMessages, override, englishCrmMessages), null, "\t"));
