// The schema version of a saved version payload (F38 documentation hub, SP-05-03 / SP-AE-01). Every payload the store writes carries `schema`; every payload it
// reads is checked: older ones are migrated in memory, a newer one is refused with a message. The same number is the documented project schema (workspace/logic/docsHub.js).
//   v1 / v2  payload = { project, startDate }                     (no stamp: schemaOf() reads it as 2)
//   v3       payload = { schema: 3, project, startDate }          no field of the project changed: v3 adds the stamp and this check
export interface StoredPayload {
  schema?: number;
  project?: unknown;
  startDate?: string;
  [key: string]: unknown;
}

export interface MigratedPayload extends StoredPayload {
  schema: number;
  migrated: boolean;
}

export const PAYLOAD_SCHEMA = 3;
/** the schema of a stored payload: its stamp, else 2 (every payload written before the stamp) */
export const schemaOf = (raw: StoredPayload | null | undefined): number => (raw && Number.isInteger(raw.schema) && (raw.schema as number) >= 1 ? (raw.schema as number) : 2);
// one step per version: MIGRATIONS[n] takes a payload of schema n to n + 1
const MIGRATIONS: Record<number, (r: StoredPayload) => StoredPayload> = { 1: (r) => r, 2: (r) => r };
/** Check and migrate a stored payload: -> { ...raw, schema: PAYLOAD_SCHEMA, migrated }; throws when it was saved by a newer SchedMate. */
export function readPayload<T extends StoredPayload>(raw: T): T & MigratedPayload {
  let v = schemaOf(raw);
  if (v > PAYLOAD_SCHEMA) throw new Error('This version was saved by a newer Solvarium (schema ' + v + '; this build reads up to ' + PAYLOAD_SCHEMA + '). Open it with the newer build.');
  const from = v; let out: StoredPayload = { ...raw };
  while (v < PAYLOAD_SCHEMA) { out = MIGRATIONS[v](out); v++; }
  return { ...(out as T), schema: PAYLOAD_SCHEMA, migrated: from < PAYLOAD_SCHEMA };
}
