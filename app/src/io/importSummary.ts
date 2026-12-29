// Pure plain-language import summary, warning-to-fix suggestions, skipped/changed list,
// import log text, and actionable error guidance for planners (P6 / MS Project / Spider / Excel).

import {
  wasmImportErrorSummary,
  wasmImportLogText,
  wasmImportNormalizeWarnings,
  wasmImportSkippedAndChanged,
  wasmImportSuggestFix,
} from '../engine/ioWasmBridge.ts';

export interface ImportDiagnosticLike {
  code?: string;
  severity?: string;
  message?: string;
  suggestion?: string;
}

export interface NormalizedImportWarning {
  message: string;
  fix: string;
  severity: string;
}

export interface SkippedOrChangedItem {
  what: string;
  why: string;
}

export interface ImportErrorSummary {
  status: 'error';
  kind: 'ERROR';
  name: string;
  size: number;
  headline: string;
  problem: string;
  whatToDo: string[];
  rawError: string;
  rows: [string, string | number][];
  flags: string[];
  changes: SkippedOrChangedItem[];
  warnings: string[];
  warningItems: NormalizedImportWarning[];
  logText?: string;
}

const WARNING_FIX_RULES: [RegExp, string][] = [
  [/missing the trailing %E|missing trailing %E|fewer columns than its %F/i, 'Re-export from Classic Layout (File -> Export -> Primavera PM XER) and wait for the export to finish cleanly.'],
  [/declared \d+ record\(s\) but segmented|end of the last record not located|announces \d+ records/i, 'The Spider .sprj file may be truncated; re-save the project in SDPM Layout and re-import.'],
  [/not valid UTF-8|decoded using|unrecognized character\(s\) replaced/i, 'Check activity and WBS names with accents or non-Latin characters; re-export as UTF-8 if any names look garbled.'],
  [/no CALENDAR table|not in CALENDAR table|no readable working-time data|missing calendar|no <Calendar>|no calendars: assumed|No calendars table \(kind 116\)|calendar .* not in file/i, 'Open Calendars (F05) or Activity Inspector to assign the intended working calendar.'],
  [/Unknown table|unknown field\(s\)|preserved verbatim|preserved on round-trip/i, 'No action needed: extra source tables and fields are preserved verbatim on round-trip export.'],
  [/not mapped:.*element\(s\)/i, 'No action needed: extra P6 XML elements are preserved verbatim on export.'],
  [/not mapped:.*activity type|Unsupported P6 XML activity type/i, 'Review activity type in Activity Inspector -> General and adjust if needed.'],
  [/not mapped:.*relationship type|Unsupported P6 XML relationship type/i, 'Review relationship type in Activity Inspector -> Predecessors.'],
  [/double link|f_UseInSched=No|volume lag/i, 'Review the affected Spider relationship in Activity Inspector -> Predecessors and verify lag units.'],
  [/variable load/i, 'Review resource allocation in Resources (F06) or enable Spider variable-load options if needed.'],
  [/stale export/i, 'Run Schedule (F9) to recalculate dates from the current data date, or re-export from SDPM Layout after calculating.'],
  [/non-blank week|part-day boundary|unsupported repeat unit/i, 'Open Calendars (F05) to verify holiday and shift exceptions.'],
  [/wbsObjects:/i, 'Review the WBS hierarchy in the Activity Table or WBS view to confirm activity grouping.'],
  [/Spider view layouts/i, 'No action needed: schedule data is intact; configure columns and bars in Solvarium Gantt.'],
  [/Spider Monte Carlo|Spider trends\/probability/i, 'Run Monte Carlo simulation and trend checks inside Solvarium using Risk Analysis (F43) or S-Curve / EVM (F14).'],
  [/Spider multi-resource|skill pool/i, 'Review resource assignments in Resources (F06) or Activity Inspector if multi-skill substitution is needed.'],
  [/TASKPRED rows reference unknown tasks|ORPHAN_TASKPRED|missing task|summary tasks/i, 'Skipped invalid or summary-level links; run Logic Check (F21) to review open ends.'],
  [/manually scheduled/i, 'Review dates in Gantt; add a Start On or Finish On constraint in Activity Inspector if a task must stay pinned.'],
  [/recurring task/i, 'Recurring metadata is flattened; review the imported activities in Gantt if you need to adjust individual occurrences.'],
  [/split task/i, 'Split pauses are merged into continuous duration; split into separate activities in Gantt if you need to track a pause explicitly.'],
  [/percent lag/i, 'Replace percent lags with day or hour lags in Activity Inspector -> Predecessors.'],
  [/baselines 1-10/i, 'Only Baseline 0 is loaded automatically; add extra baselines in Baselines Manager (F209).'],
  [/extended attribute|outline code/i, 'Activity-level user fields and codes were imported; review User Fields (F49) if any summary or resource fields are needed.'],
  [/duplicate task_code|Duplicate TASK\.task_id/i, 'Duplicate IDs were suffixed (~2, ~3); rename them in the Activity Table if you need exact source IDs.'],
  [/fractional units/i, 'Resource levelling uses whole units; cost calculations and XER export keep the original fractional values.'],
  [/not whole days|sub-day/i, 'Day-grid dates round partial days; open Parity / Minute CPM to compare exact hour-level P6 dates.'],
  [/data date|actual.*after|latest actual/i, 'Click the Data Date update button above or run Schedule (F9) after verifying actual dates.'],
  [/constraint\(s\) skipped|constraint type/i, 'Review activity constraints in Activity Inspector -> Dates & Constraints.'],
  [/inter-project|external/i, 'External links are preserved for export; open EPS & Multi-Project (F214) to schedule across projects.'],
  [/other project\(s\) are also flagged|file holds \d+ projects/i, 'Re-import and pick a different project in the Import Preview dropdown if you want another project from this file.'],
  [/before day 0|clamped to 0/i, 'Review early/baseline dates in Gantt; adjust the project start date in Project Setup if needed.'],
  [/unmapped column\(s\) will be ignored/i, 'Use the column mapping dropdowns before import to assign any needed column, or leave unmapped to ignore.'],
  [/could not be parsed \(detected date format/i, 'Format dates consistently in Excel/CSV (for example YYYY-MM-DD or DD-MMM-YY) and re-import.'],
  [/missing Activity ID/i, 'Fill in a unique Activity ID in Excel/CSV, or map Activity ID to a different column.'],
  [/duplicate Activity ID/i, 'Make every Activity ID unique in Excel/CSV or remove duplicate rows before importing.'],
  [/bad predecessor/i, 'Use P6/MSP predecessor syntax like A10, A10FS+2, or A10SS-1 referencing an existing Activity ID.'],
  [/circular link.*removed to break loop/i, 'Break the circular logic loop in Excel/CSV or open Logic Check (F21) to review predecessor links.'],
  [/% Complete.*ignored/i, 'Use a number from 0 to 100 (or 0% to 100%) in the % Complete column.'],
];

export function suggestFixForWarning(message: unknown, diagnostics: ImportDiagnosticLike[] = []): string {
  const msg = String(message || '').trim();
  const w = wasmImportSuggestFix(msg, Array.isArray(diagnostics) ? diagnostics : []);
  if (w !== null) return w;
  if (Array.isArray(diagnostics)) {
    const match = diagnostics.find(d => d && d.suggestion && d.message === msg);
    if (match && match.suggestion) return match.suggestion;
  }
  for (const [re, fix] of WARNING_FIX_RULES) {
    if (re.test(msg)) return fix;
  }
  return 'Review the affected items in Gantt or Activity Inspector before publishing.';
}

export function normalizeWarnings(warnings: (string | { message?: string; fix?: string; severity?: string } | null | undefined)[] = [], diagnostics: ImportDiagnosticLike[] = []): NormalizedImportWarning[] {
  const w = wasmImportNormalizeWarnings<NormalizedImportWarning[]>(warnings || [], diagnostics || []);
  if (Array.isArray(w)) return w;
  const seen = new Set<string>();
  const out: NormalizedImportWarning[] = [];
  for (const raw of warnings || []) {
    const text = typeof raw === 'string' ? raw.trim() : String((raw && raw.message) || '').trim();
    if (!text || seen.has(text)) continue;
    seen.add(text);
    const fix = (typeof raw === 'object' && raw && raw.fix) || suggestFixForWarning(text, diagnostics);
    const severity = (typeof raw === 'object' && raw && raw.severity)
      || (/Unknown table|unknown field\(s\)|preserved verbatim|preserved on round-trip|notebook|step\(s\)|Spider view layouts|Spider trends\/probability|not mapped:.*element\(s\)|unmapped column\(s\) will be ignored/i.test(text) ? 'info' : 'warning');
    out.push({ message: text, fix, severity });
  }
  return out;
}

export function buildSkippedAndChanged(kind: string, project: Record<string, any> | null | undefined, meta: Record<string, any> = {}): SkippedOrChangedItem[] {
  const w = wasmImportSkippedAndChanged<SkippedOrChangedItem[]>(kind, project ?? null, meta || {});
  if (Array.isArray(w)) return w;
  const items: SkippedOrChangedItem[] = [];
  const m = meta || {};
  const diags: ImportDiagnosticLike[] = Array.isArray(m.diagnostics) ? m.diagnostics : [];

  if (Array.isArray(m.projects) && m.projects.length > 1) {
    const chosen = m.projShortName || (project && project.name) || 'selected project';
    items.push({
      what: `Imported 1 of ${m.projects.length} projects ("${chosen}")`,
      why: 'Other projects in the file were kept as external-link stubs or left unselected; re-import to pick another project.',
    });
  }
  if (m.encoding && m.encoding.fallback) {
    items.push({
      what: `Decoded text using ${m.encoding.encoding}`,
      why: 'File was not valid UTF-8, so Solvarium auto-detected the character encoding' + (m.encoding.replacementChars ? ` (${m.encoding.replacementChars} unrecognized character(s) replaced).` : '.'),
    });
  }
  if (diags.some(d => d.code === 'XER_MISSING_END_MARKER' || d.code === 'XER_TRUNCATED_ROW')) {
    items.push({
      what: 'Possible truncated XER repaired on read',
      why: 'The file was missing %E or had short rows; missing trailing columns were read as blank.',
    });
  }
  if (diags.some(d => d.code === 'SPRJ_COUNT_MISMATCH' || d.code === 'SPRJ_LAST_RECORD_TRUNCATED')) {
    items.push({
      what: 'Possible truncated Spider .sprj table',
      why: 'A binary table header declared more records than were readable, or the last record ended early.',
    });
  }
  if (diags.some(d => d.code === 'SPRJ_ENCODING_REPLACEMENT')) {
    items.push({
      what: 'Unrecognized characters replaced in Spider .sprj text',
      why: 'Some bytes could not be decoded cleanly under windows-1252; verify accented or Cyrillic names.',
    });
  }
  const missingCals = (m.calendars || []).filter((c: any) => /^Missing calendar /.test(String(c.name || '')));
  if (missingCals.length) {
    items.push({
      what: `${missingCals.length} missing calendar(s) defaulted to 5×8`,
      why: 'Activities referenced calendar IDs not present in the calendar definitions.',
    });
  } else if (diags.some(d => d.code === 'XER_MISSING_CALENDAR_TABLE' || d.code === 'P6XML_MISSING_CALENDARS' || d.code === 'SPRJ_MISSING_CALENDARS') || (m.warnings || []).some((w: unknown) => /no calendars: assumed/i.test(String(w)))) {
    items.push({
      what: 'Default 5-day 8h/day calendar applied',
      why: kind === 'P6XML' ? 'The P6 XML file had no <Calendar> definitions.' : kind === 'SPJ' ? 'The Spider file had no calendars table.' : 'The XER file had no CALENDAR table.',
    });
  } else if (diags.some(d => d.code === 'P6XML_MISSING_CALENDAR_REF')) {
    items.push({
      what: 'Missing P6 XML calendar reference(s) defaulted to 5×8',
      why: 'One or more activities referenced a CalendarObjectId not defined in the file.',
    });
  }
  const unkTables = diags.filter(d => d.code === 'XER_UNKNOWN_TABLE_PRESERVED' || d.code === 'SPRJ_UNKNOWN_TABLE_PRESERVED');
  const unkCols = diags.filter(d => d.code === 'XER_UNKNOWN_COLUMN_PRESERVED');
  const unkXml = diags.filter(d => d.code === 'P6XML_UNKNOWN_TOP_ELEMENT');
  if (unkTables.length || unkCols.length || unkXml.length) {
    const parts: string[] = [];
    if (unkTables.length) parts.push(`${unkTables.length} unknown table(s)`);
    if (unkCols.length) parts.push(`extra columns on ${unkCols.length} table(s)`);
    if (unkXml.length) parts.push(`${unkXml.length} unknown XML element(s)`);
    items.push({
      what: `Preserved ${parts.join(' and ')}`,
      why: 'Custom or vendor-specific fields are kept verbatim for export round-trip.',
    });
  }
  const tabUnk = diags.find(d => d.code === 'TABULAR_UNKNOWN_COLUMNS');
  if (tabUnk) {
    items.push({
      what: tabUnk.message || '',
      why: 'Only mapped schedule columns are imported; extra spreadsheet columns were left out.',
    });
  }
  const tabBadDates = diags.filter(d => d.code === 'TABULAR_UNPARSEABLE_DATE');
  if (tabBadDates.length) {
    const fmt = m.detectedDateFormat || (m.tabular && m.tabular.detectedDateFormat);
    items.push({
      what: `${tabBadDates.length} unparseable date cell(s) ignored`,
      why: fmt ? `Values did not match the detected date format (${fmt}).` : 'Values could not be read as valid calendar dates.',
    });
  }
  const tabMissingIds = diags.filter(d => d.code === 'TABULAR_MISSING_ID');
  const tabDupIds = diags.filter(d => d.code === 'TABULAR_DUPLICATE_ID');
  if (tabMissingIds.length || tabDupIds.length) {
    const parts: string[] = [];
    if (tabMissingIds.length) parts.push(`${tabMissingIds.length} missing ID`);
    if (tabDupIds.length) parts.push(`${tabDupIds.length} duplicate ID`);
    items.push({
      what: `Skipped rows with ${parts.join(' and ')}`,
      why: 'Every imported activity needs a unique Activity ID.',
    });
  }
  const tabBadPreds = diags.filter(d => d.code === 'TABULAR_BAD_PREDECESSOR');
  if (tabBadPreds.length) {
    items.push({
      what: `${tabBadPreds.length} bad predecessor link(s) ignored`,
      why: 'Predecessor strings referenced missing/skipped IDs, self-links, or invalid syntax.',
    });
  }
  const tabCirc = diags.filter(d => d.code === 'TABULAR_CIRCULAR_LINK');
  if (tabCirc.length) {
    items.push({
      what: `${tabCirc.length} circular link(s) removed`,
      why: 'Circular logic loops were broken so CPM dates could be calculated.',
    });
  }
  const sprjUnsupported = diags.filter(d => d.code === 'SPRJ_UNSUPPORTED_FEATURE');
  for (const d of sprjUnsupported) {
    items.push({
      what: d.message || '',
      why: 'Spider-specific construct has no 1:1 CPM equivalent; schedule activities and logic were imported.',
    });
  }
  if (m.tasks && m.tasks.unresolvedLinks > 0) {
    items.push({
      what: `${m.tasks.unresolvedLinks} orphan relationship(s) skipped`,
      why: 'Predecessor or successor activity ID did not exist in the imported project.',
    });
  }
  if (Array.isArray(m.skipped) && m.skipped.length) {
    items.push({
      what: `${m.skipped.length} row(s) skipped`,
      why: 'Rows were empty or missing required activity fields.',
    });
  }
  if (Array.isArray(m.unmapped) && m.unmapped.length) {
    const whyUnmapped = kind === 'P6XML'
      ? 'P6 XML element or field is preserved for round-trip or imported with a safe fallback.'
      : 'MS Project feature has no 1:1 CPM equivalent; imported with a safe fallback.';
    for (const u of m.unmapped) {
      items.push({
        what: String(u),
        why: whyUnmapped,
      });
    }
  }
  if (m.subDay && (m.subDay.durations || m.subDay.lags)) {
    items.push({
      what: `${m.subDay.durations || 0} sub-day duration(s) and ${m.subDay.lags || 0} lag(s) rounded`,
      why: 'The day grid displays whole working days; minute-level P6 parity preserves exact hours.',
    });
  }
  return items;
}

export function buildImportLogText(summary: Record<string, any> | null | undefined): string {
  if (!summary) return '';
  const w = wasmImportLogText(summary);
  if (w !== null) return w;
  const lines = [
    'Solvarium Import Log',
    '====================',
    `File: ${summary.name || '(unknown)'}`,
    `Format: ${summary.kind || 'UNKNOWN'}`,
    `Status: ${summary.status === 'error' ? 'FAILED' : 'IMPORTED'}`,
  ];
  if (summary.parseMs) lines.push(`Parse time: ${summary.parseMs} ms`);
  if (summary.encoding) lines.push(`Encoding: ${summary.encoding}`);
  if (summary.status === 'error') {
    lines.push('', 'Problem:', `  ${summary.headline || 'Import failed'}`, `  ${summary.problem || ''}`);
    if (Array.isArray(summary.whatToDo) && summary.whatToDo.length) {
      lines.push('', 'What to do:');
      summary.whatToDo.forEach((step: string, i: number) => lines.push(`  ${i + 1}. ${step}`));
    }
    if (summary.rawError) lines.push('', 'Technical detail:', `  ${summary.rawError}`);
    return lines.join('\n');
  }
  if (Array.isArray(summary.rows) && summary.rows.length) {
    lines.push('', 'Imported counts:');
    for (const [k, v] of summary.rows) lines.push(`  ${k}: ${v}`);
  }
  if (Array.isArray(summary.changes) && summary.changes.length) {
    lines.push('', 'What changed or was skipped:');
    for (const c of summary.changes) lines.push(`  - ${c.what} — ${c.why}`);
  }
  const wItems = Array.isArray(summary.warningItems) ? summary.warningItems : [];
  if (wItems.length) {
    lines.push('', `Warnings (${wItems.length}):`);
    for (const w of wItems) {
      lines.push(`  - [${w.severity || 'warning'}] ${w.message}`);
      if (w.fix) lines.push(`    Suggested fix: ${w.fix}`);
    }
  } else {
    lines.push('', 'Warnings: none');
  }
  return lines.join('\n');
}

export function buildImportErrorSummary(name: unknown, rawMessage: unknown, opts: { size?: number } = {}): ImportErrorSummary {
  const file = String(name || 'file');
  const raw = String(rawMessage || 'Unknown import error').trim();
  const w = wasmImportErrorSummary<ImportErrorSummary>(file, raw, Number(opts?.size) || 0);
  if (w && w.headline) return w;
  const detail = raw.startsWith(file + ': ') ? raw.slice(file.length + 2) : raw;
  const low = detail.toLowerCase();
  const extMatch = /\.([^.]+)$/.exec(file);
  const ext = extMatch ? '.' + extMatch[1].toLowerCase() : '';

  let headline = 'Could not import this file';
  let problem = detail;
  let whatToDo = [
    'Open the file in Classic Layout, Microsoft Project, SDPM Layout, or Excel to confirm it is valid.',
    'Re-export it as .xer, P6 .xml, MS Project .xml, .sprj, .slv, .xlsx, or .csv and try again.',
  ];

  if (/empty|kosong/.test(low)) {
    headline = 'This file is empty';
    problem = `"${file}" contains no schedule data (0 bytes or blank).`;
    whatToDo = [
      'Confirm the export finished in your scheduling tool and the file size is greater than 0 bytes.',
      'Re-export the schedule and import the new file.',
    ];
  } else if (/too large|exceeds|limit|mb\b|terlalu besar/.test(low)) {
    headline = 'File is too large to import here';
    problem = detail;
    whatToDo = [
      'In Classic Layout, export only the target project (uncheck unused baselines and global data) to reduce file size.',
      'Split very large multi-project files into one project per XER/XML under 50 MB.',
    ];
  } else if (ext === '.mpp' || /microsoft project.*xml|save as.*xml|native.*\.mpp/i.test(low)) {
    headline = 'Convert Microsoft Project .mpp to XML';
    problem = 'Native binary .mpp files require exporting to MS Project XML before import.';
    whatToDo = [
      'Open the file in Microsoft Project.',
      'Click File -> Save As -> XML Format (*.xml), then import the .xml file here.',
    ];
  } else if (/cannot open .* files|tidak bisa membuka berkas|unsupported|not a schedule|not supported|tidak didukung|context/.test(low)) {
    headline = `Unsupported file type${ext ? ' (' + ext + ')' : ''}`;
    problem = detail;
    whatToDo = [
      'Supported schedule formats: Solvarium (.slv), Classic Layout (.xer, .xml), MS Project (.xml), SDPM Layout (.sprj, .json), IFC 4.3 (.ifc), Excel (.xlsx), and CSV (.csv).',
      'If this is a PDF, Word doc, or email, attach it in Home chat as a reference document instead.',
    ];
  } else if (ext === '.ifc' || /ifc|step|iso-10303-21|ifctask/.test(low)) {
    headline = 'IFC 4.3 schedule file could not be read';
    problem = detail;
    whatToDo = [
      'Confirm the file is a valid STEP Part 21 IFC 4.3 (IFC4X3_ADD2) file containing IfcWorkSchedule and IfcTask entities.',
      'Re-export from Solvarium (Export -> IFC 4.3) or your 4D BIM tool and ensure the file ends with END-ISO-10303-21;.',
    ];
  } else if (ext === '.slv' || /\.slv|slv1|manifest\.json/.test(low)) {
    headline = 'Solvarium .slv archive could not be opened';
    problem = detail;
    whatToDo = [
      'Confirm the .slv archive finished downloading completely and was not renamed from another file format.',
      'Re-export from Solvarium (Export -> Solvarium .slv) and try importing again.',
    ];
  } else if (/spider \.sprj not read/i.test(low)) {
    headline = 'Spider .sprj file is incomplete or unreadable';
    problem = detail;
    whatToDo = [
      'Open the project in SDPM Layout and re-save the .sprj file (confirm the save finishes completely).',
      'Alternatively, export the schedule from SDPM Layout as JSON and import the .json file here.',
    ];
  } else if (/p6 xml has no <project>/i.test(low)) {
    headline = 'P6 XML file has no project data';
    problem = detail;
    whatToDo = [
      'In Classic Layout, choose File -> Export -> Classic Layout - (XML) and verify at least one project is selected.',
      'Re-export the file and confirm it contains <Project> and <Activity> elements.',
    ];
  } else if (/is named .* but its content|berkas ini bernama|signature|does not look like|not match|not an xer|missing ermhdr|missing project|no project row/.test(low)) {
    headline = 'File format does not match its contents';
    problem = detail;
    whatToDo = ext === '.sprj'
      ? [
          'Check that the file is a native SDPM Layout binary (.sprj) and was not renamed from another format.',
          'Re-save the project in SDPM Layout, or export as Spider JSON (.json) and import that instead.',
        ]
      : (ext === '.xml' || ext === '.p6xml')
        ? [
            'Check that the file is a valid Classic Layout XML or MS Project XML export and not a renamed non-XML file.',
            'Re-export from Classic Layout (File -> Export -> Classic Layout XML) or MS Project (Save As -> XML Format).',
          ]
        : [
            'Check that the file was not renamed from another format (for example, a text or image file renamed to .xer).',
            'For Classic Layout XER, verify the file starts with ERMHDR and re-export from P6 if it was truncated.',
          ];
  } else if (/xml|closing tag|root element|malformed/.test(low)) {
    headline = 'XML file is incomplete or malformed';
    problem = detail;
    whatToDo = [
      'The XML file appears cut off before its closing tag or contains invalid XML syntax.',
      'Re-export the schedule from MS Project or Classic Layout and wait until the file finishes writing.',
    ];
  } else if (/json|activities.*array/.test(low)) {
    headline = 'JSON file could not be read as a schedule';
    problem = detail;
    whatToDo = [
      'Verify the file is a valid SDPM Layout JSON or Milestonium (.yrm) export.',
      'Re-export the file and ensure it was not truncated during download.',
    ];
  } else if ((ext === '.xlsx' || ext === '.xlsm') && /not an \.xlsx|not an excel|zip|corrupt|invalid|end of central|truncated/.test(low)) {
    headline = 'Excel workbook could not be opened';
    problem = detail;
    whatToDo = [
      'Open the file in Microsoft Excel or LibreOffice Calc and save it again as Excel Workbook (.xlsx).',
      'Confirm the file is not password-protected, corrupted, or renamed from an older .xls or CSV file.',
    ];
  } else if (/no readable header|no readable activity rows|no task table|map .* column/.test(low)) {
    headline = 'Could not find a schedule table in this spreadsheet';
    problem = detail;
    whatToDo = [
      'Include a header row with at least Activity ID (or Name) and Duration (or Start and Finish dates).',
      'Remove merged title banners above the table, or save the schedule sheet as CSV and map the columns in Import Preview.',
    ];
  } else if (/no activities|nothing to schedule|tidak ada aktivitas/.test(low)) {
    headline = 'No activities found in this file';
    problem = detail;
    whatToDo = [
      'Confirm the exported project contains at least one activity (not only empty WBS nodes or summary headers).',
      'For Excel or CSV files, use File -> Import wizard to map your Activity ID, Name, and Duration/Date columns.',
    ];
  }

  const summary: ImportErrorSummary = {
    status: 'error',
    kind: 'ERROR',
    name: file,
    size: opts.size || 0,
    headline,
    problem,
    whatToDo,
    rawError: detail,
    rows: [],
    flags: [],
    changes: [],
    warnings: [],
    warningItems: [],
  };
  summary.logText = buildImportLogText(summary);
  return summary;
}
