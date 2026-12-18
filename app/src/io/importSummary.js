// Pure plain-language import summary, warning-to-fix suggestions, skipped/changed list,
// import log text, and actionable error guidance for planners (P6 / MS Project / Spider / Excel).

const WARNING_FIX_RULES = [
  [/missing the trailing %E|missing trailing %E|fewer columns than its %F/i, 'Re-export from Primavera P6 (File -> Export -> Primavera PM XER) and wait for the export to finish cleanly.'],
  [/not valid UTF-8|decoded using/i, 'Check activity and WBS names with accents or non-Latin characters; re-export as UTF-8 if any names look garbled.'],
  [/no CALENDAR table|not in CALENDAR table|no readable working-time data|missing calendar/i, 'Open Calendars (F05) or Activity Inspector to assign the intended working calendar.'],
  [/Unknown table|unknown field\(s\)|preserved verbatim/i, 'No action needed: extra P6 tables and fields are preserved on XER export. Use User Fields (F49) to edit custom data.'],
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
];

export function suggestFixForWarning(message, diagnostics = []) {
  const msg = String(message || '').trim();
  if (Array.isArray(diagnostics)) {
    const match = diagnostics.find(d => d && d.suggestion && d.message === msg);
    if (match) return match.suggestion;
  }
  for (const [re, fix] of WARNING_FIX_RULES) {
    if (re.test(msg)) return fix;
  }
  return 'Review the affected items in Gantt or Activity Inspector before publishing.';
}

export function normalizeWarnings(warnings = [], diagnostics = []) {
  const seen = new Set();
  const out = [];
  for (const raw of warnings || []) {
    const text = typeof raw === 'string' ? raw.trim() : String((raw && raw.message) || '').trim();
    if (!text || seen.has(text)) continue;
    seen.add(text);
    const fix = (typeof raw === 'object' && raw && raw.fix) || suggestFixForWarning(text, diagnostics);
    const severity = (typeof raw === 'object' && raw && raw.severity)
      || (/Unknown table|unknown field\(s\)|preserved verbatim|notebook|step\(s\)/i.test(text) ? 'info' : 'warning');
    out.push({ message: text, fix, severity });
  }
  return out;
}

export function buildSkippedAndChanged(kind, project, meta = {}) {
  const items = [];
  const m = meta || {};
  const diags = Array.isArray(m.diagnostics) ? m.diagnostics : [];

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
  const missingCals = (m.calendars || []).filter(c => /^Missing calendar /.test(String(c.name || '')));
  if (missingCals.length) {
    items.push({
      what: `${missingCals.length} missing calendar(s) defaulted to 5×8`,
      why: 'Activities referenced calendar IDs not present in the CALENDAR table.',
    });
  } else if (diags.some(d => d.code === 'XER_MISSING_CALENDAR_TABLE')) {
    items.push({
      what: 'Default 5-day 8h/day calendar applied',
      why: 'The XER file had no CALENDAR table.',
    });
  }
  const unkTables = diags.filter(d => d.code === 'XER_UNKNOWN_TABLE_PRESERVED');
  const unkCols = diags.filter(d => d.code === 'XER_UNKNOWN_COLUMN_PRESERVED');
  if (unkTables.length || unkCols.length) {
    const parts = [];
    if (unkTables.length) parts.push(`${unkTables.length} unknown table(s)`);
    if (unkCols.length) parts.push(`extra columns on ${unkCols.length} table(s)`);
    items.push({
      what: `Preserved ${parts.join(' and ')}`,
      why: 'Custom or vendor-specific XER fields are kept verbatim for export round-trip.',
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
    for (const u of m.unmapped) {
      items.push({
        what: String(u),
        why: 'MS Project feature has no 1:1 CPM equivalent; imported with a safe fallback.',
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

export function buildImportLogText(summary) {
  if (!summary) return '';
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
      summary.whatToDo.forEach((step, i) => lines.push(`  ${i + 1}. ${step}`));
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

export function buildImportErrorSummary(name, rawMessage, opts = {}) {
  const file = String(name || 'file');
  const raw = String(rawMessage || 'Unknown import error').trim();
  const detail = raw.startsWith(file + ': ') ? raw.slice(file.length + 2) : raw;
  const low = detail.toLowerCase();
  const extMatch = /\.([^.]+)$/.exec(file);
  const ext = extMatch ? '.' + extMatch[1].toLowerCase() : '';

  let headline = 'Could not import this file';
  let problem = detail;
  let whatToDo = [
    'Open the file in Primavera P6, Microsoft Project, Spider Project, or Excel to confirm it is valid.',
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
      'In Primavera P6, export only the target project (uncheck unused baselines and global data) to reduce file size.',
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
      'Supported schedule formats: Primavera P6 (.xer, .xml), MS Project (.xml), Spider Project (.sprj, .json), Solvarium (.slv), Excel (.xlsx), and CSV (.csv).',
      'If this is a PDF, Word doc, or email, attach it in Home chat as a reference document instead.',
    ];
  } else if (/is named .* but its content|berkas ini bernama|signature|does not look like|not match|not an xer|missing ermhdr|missing project|no project row/.test(low)) {
    headline = 'File format does not match its contents';
    problem = detail;
    whatToDo = [
      'Check that the file was not renamed from another format (for example, a text or image file renamed to .xer).',
      'For Primavera P6 XER, verify the file starts with ERMHDR and re-export from P6 if it was truncated.',
    ];
  } else if (/xml|closing tag|root element|malformed/.test(low)) {
    headline = 'XML file is incomplete or malformed';
    problem = detail;
    whatToDo = [
      'The XML file appears cut off before its closing tag or contains invalid XML syntax.',
      'Re-export the schedule from MS Project or Primavera P6 and wait until the file finishes writing.',
    ];
  } else if (/json|activities.*array/.test(low)) {
    headline = 'JSON file could not be read as a schedule';
    problem = detail;
    whatToDo = [
      'Verify the file is a valid Spider Project JSON or Milestonium (.yrm) export.',
      'Re-export the file and ensure it was not truncated during download.',
    ];
  } else if (/no activities|nothing to schedule|tidak ada aktivitas/.test(low)) {
    headline = 'No activities found in this file';
    problem = detail;
    whatToDo = [
      'Confirm the exported project contains at least one activity (not only empty WBS nodes or summary headers).',
      'For Excel or CSV files, use File -> Import wizard to map your Activity ID, Name, and Duration/Date columns.',
    ];
  }

  const summary = {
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
