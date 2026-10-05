// Typed import errors (CODE-07): a reader that says "not my layout" throws an ImportError with a code, and the importers branch on the
// code, never on the message text (a reworded message used to break three importers at once).
export const IMPORT_CODES = Object.freeze({
  NO_DATE_HEADER: 'NO_DATE_HEADER', // xlsxGantt readGanttWorkbook: no sheet with a daily date header (not a bar-chart workbook)
  NO_TASK_TABLE: 'NO_TASK_TABLE', // xlsxGantt taskSheetToProject (and the template registry after it): no Task / Start / End table
});

export class ImportError extends Error {
  /** code: one of IMPORT_CODES; detail: what a caller needs to carry on (NO_TASK_TABLE: { buf, sheet } for the column mapper) */
  constructor(code, message, detail) { super(message); this.name = 'ImportError'; this.code = code; if (detail) this.detail = detail; }
}

export const isImportError = (err, code) => !!err && err.code === code;
