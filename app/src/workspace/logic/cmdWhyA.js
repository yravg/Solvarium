// One-line reasons of the script commands from A to M that stay unsupported (cmdRegistry.js shows them as the status note; docs/prds/spider-commands-status.md lists them).
// A command is here only while it has no script binding: the PRD gives it no meaning we can implement without guessing, or the thing it needs does not exist headless.
export const WHY_A = {
  CREATEPORTFOLIOFILE: 'the text-file layout of a Spider portfolio is not in the PRD; CREATEPORTFOLIOJSON reopens a portfolio file written by PROJPORTFOLIOCONSOLIDATE',
  DIAGRAM: 'only switches the next PROJMAKE... report between a table and a diagram; those report commands have no script binding, so it would change nothing',
  DOCAPPLYCOLUMNS: 'the PRD does not say what a "columns document" is (rows that describe columns?); DOCADDCOLUMNDOC and DOCAPPLYCURRPROJ cover the documented cases',
  DOCAPPLYFILTER: 'needs saved, named filters on documents; the sheet keeps one filter, set by DOCAPPLYFILTERVALUES',
  DOCAPPLYFORMULAGROUP: 'documents have no formula groups; DOCRUNFORMULA runs one formula',
  DOCAPPLYUSERSLIST: 'the users list belongs to the organisation window (F74) and the PRD gives no mapping from document columns to a user',
  DOCPRINT: 'printing opens the print preview (F47) or a printer, which a headless session has not; export with DOCHTMLEXPORT instead',
  DOCSETCONNECTINGFIELDS2: 'the PRD calls these "special connecting fields" without saying what they connect; DOCSETCONNECTINGFIELDS is bound',
  DOCSETCONNECTINGFIELDS3: 'the PRD calls these "special connecting fields" without saying what they connect; DOCSETCONNECTINGFIELDS is bound',
  DOCSETCONNECTINGFIELDS4: 'the PRD calls these "special connecting fields" without saying what they connect; DOCSETCONNECTINGFIELDS is bound',
};
