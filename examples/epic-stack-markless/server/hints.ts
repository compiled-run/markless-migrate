import { getHintUtils } from '@epic-web/client-hints';
import { clientHint as colorSchemeHint } from '@epic-web/client-hints/color-scheme';
import { clientHint as timeZoneHint } from '@epic-web/client-hints/time-zone';

export const hintsUtils = getHintUtils({ theme: colorSchemeHint, timeZone: timeZoneHint });
export const { getHints } = hintsUtils;
