export function openAcumen(file, mode = 'risk') {
  return new Promise((resolve, reject) => {
    if (file.size > 256 * 1024 * 1024) throw new Error('File exceeds 256 MiB');
    const worker = new Worker(new URL('./acumenWorker.js', import.meta.url), { type: 'module' });
    const stop = () => { worker.terminate(); clearTimeout(timer); };
    const fail = msg => { stop(); reject(new Error(msg)); };
    const timer = setTimeout(() => fail('Import timed out after 90 seconds'), 90000);
    worker.onerror = event => fail(event.message || 'Workbook import failed');
    worker.onmessage = ({ data }) => { stop(); if (data.error) reject(new Error(data.error)); else resolve(data.value); };
    worker.postMessage({ file, mode });
  });
}
