// Shared date helpers (CODE-17). Every date here is a UTC calendar day written as 'YYYY-MM-DD'; a day number counts calendar days.
export const DAY_MS = 86400000;

/** 'YYYY-MM-DD' of a UTC timestamp in ms */
export const isoOfMs = (ms: number): string => new Date(ms).toISOString().slice(0, 10);

/** ms of the UTC midnight of 'YYYY-MM-DD', or null when it does not parse */
export const utcOfIso = (iso: string | null | undefined): number | null => { const t = Date.parse(String(iso || '').slice(0, 10) + 'T00:00:00Z'); return Number.isFinite(t) ? t : null; };

/** 'YYYY-MM-DD' that is `days` calendar days after day 0 at `day0Ms`; '' for a missing day */
export const isoOfDay = (day0Ms: number, days: number | null | undefined): string => (days == null ? '' : isoOfMs(day0Ms + days * DAY_MS));

/** 'YYYY-MM-DD' that is `days` calendar days after `startIso` */
export const isoAddDays = (startIso: string, days: number): string => isoOfMs(Date.parse(startIso + 'T00:00:00Z') + days * DAY_MS);
