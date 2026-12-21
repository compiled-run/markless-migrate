// acrm/root/defaultConfiguration.ts: the defaults the app shows while the stored configuration (table
// `configuration`, edited on /settings) leaves a field out.
export interface Labeled {
	readonly value: string;
	readonly label: string;
}
export interface NoteStatus extends Labeled {
	readonly color: string;
}

export const COMPANY_SECTORS: Labeled[] = [
	{ value: 'communication-services', label: 'Communication Services' },
	{ value: 'consumer-discretionary', label: 'Consumer Discretionary' },
	{ value: 'consumer-staples', label: 'Consumer Staples' },
	{ value: 'energy', label: 'Energy' },
	{ value: 'financials', label: 'Financials' },
	{ value: 'health-care', label: 'Health Care' },
	{ value: 'industrials', label: 'Industrials' },
	{ value: 'information-technology', label: 'Information Technology' },
	{ value: 'materials', label: 'Materials' },
	{ value: 'real-estate', label: 'Real Estate' },
	{ value: 'utilities', label: 'Utilities' },
];
export const DEAL_STAGES: Labeled[] = [
	{ value: 'opportunity', label: 'Opportunity' },
	{ value: 'proposal-sent', label: 'Proposal Sent' },
	{ value: 'in-negociation', label: 'In Negotiation' },
	{ value: 'won', label: 'Won' },
	{ value: 'lost', label: 'Lost' },
	{ value: 'delayed', label: 'Delayed' },
];
export const DEAL_PIPELINE_STATUSES = ['won'];
export const DEAL_CATEGORIES: Labeled[] = [
	{ value: 'other', label: 'Other' },
	{ value: 'copywriting', label: 'Copywriting' },
	{ value: 'print-project', label: 'Print project' },
	{ value: 'ui-design', label: 'UI Design' },
	{ value: 'website-design', label: 'Website design' },
];
export const NOTE_STATUSES: NoteStatus[] = [
	{ value: 'cold', label: 'Cold', color: '#7dbde8' },
	{ value: 'warm', label: 'Warm', color: '#e8cb7d' },
	{ value: 'hot', label: 'Hot', color: '#e88b7d' },
	{ value: 'in-contract', label: 'In Contract', color: '#a4e87d' },
];
export const TASK_TYPES: Labeled[] = [
	{ value: 'none', label: 'None' },
	{ value: 'email', label: 'Email' },
	{ value: 'demo', label: 'Demo' },
	{ value: 'lunch', label: 'Lunch' },
	{ value: 'meeting', label: 'Meeting' },
	{ value: 'follow-up', label: 'Follow-up' },
	{ value: 'thank-you', label: 'Thank you' },
	{ value: 'ship', label: 'Ship' },
	{ value: 'call', label: 'Call' },
];
export const CURRENCY = 'USD';
export const SIZES = [
	{ value: 1, label: '1 employee' },
	{ value: 10, label: '2-9 employees' },
	{ value: 50, label: '10-49 employees' },
	{ value: 250, label: '50-249 employees' },
	{ value: 500, label: '250 or more employees' },
];
