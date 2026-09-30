// Learned templates committed under app/templates/import/*.json, bundled at build time (empty outside Vite).
let files = {};
try { files = import.meta.glob('../../templates/import/*.json', { eager: true, import: 'default' }); } catch { /* node tests */ }
export const SHIPPED_TEMPLATES = Object.values(files).flat();
