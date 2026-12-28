// Workspace strings of cluster c06 (cost, materials, finance: F32 F58 F59 F64 F68 F73).
// The strings themselves are in c06.strings.js and load WITH the windows (workspace/windows/c06kit.jsx registers them in the i18n tables), so
// they stay out of the main chunk and the single-file budget. This module stays empty on purpose: scripts/test-ws-c06.mjs checks the real table.
export interface WsLocaleBundle {
  en: Record<string, string>;
  id: Record<string, string>;
}

const bundle: WsLocaleBundle = { en: {}, id: {} };
export default bundle;
