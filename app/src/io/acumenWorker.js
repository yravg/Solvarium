import { importAcumen } from './acumenImport.js';
self.onmessage = async ({ data: { file, mode } }) => {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    self.postMessage({ value: await importAcumen(file.name, bytes, mode) });
  } catch (e) { self.postMessage({ error: e.message || 'Invalid or damaged Acumen file' }); }
};
