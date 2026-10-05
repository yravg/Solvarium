// Shared browser download (CODE-17): one file save for every screen. Text exports carry the source stamp (analysis/parity/stamp.js: the
// revision, its parity status and the calculation profile) unless `stamp: false`; binary data and Blobs are saved as they are.
// A no-op outside the DOM (node suites, workers).
import { stamped } from '../analysis/parity/stamp.js';

/** name: file name; data: string | Uint8Array | ArrayBuffer | Blob; type: MIME (default octet-stream); opts: { stamp = true } */
export function downloadFile(name, data, type, { stamp = true } = {}) {
  if (typeof document === 'undefined') return;
  const blob = data instanceof Blob ? data : new Blob([stamp ? stamped(name, data) : data], { type: type || 'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a'); a.href = url; a.download = name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
