// Learned templates committed under app/templates/import/*.json, bundled at build time (empty outside Vite).
let files: Record<string, unknown> = {};
try { files = import.meta.glob('../../templates/import/*.json', { eager: true, import: 'default' }); } catch { /* node tests */ }
export const SHIPPED_TEMPLATES: unknown[] = Object.values(files).flat();
