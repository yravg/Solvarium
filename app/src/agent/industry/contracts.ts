import data from './contracts.json' with { type: 'json' };

export const CONTRACT_FAMILIES = data.CONTRACT_FAMILIES as readonly string[];
export const CONTRACTS = data.CONTRACTS as Array<Record<string, any>>;
export const contractById = (id: string) => CONTRACTS.find(c => c.id === id) || null;
