import { getRandomChars } from '@/lib/generate';

export const newTeamCode = (): string => `team_${getRandomChars(16)}`;
