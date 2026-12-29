export function openAcumen(file: { size: number }, mode = 'risk'): Promise<any> {
  return new Promise<any>((resolve, reject) => {
    if (file.size > 256 * 1024 * 1024) throw new Error('File exceeds 256 MiB');
    const worker = new Worker(new URL('./acumenWorker.ts', import.meta.url), { type: 'module' });
    const stop = () => { worker.terminate(); clearTimeout(timer); };
    const fail = (msg: string) => { stop(); reject(new Error(msg)); };
    const timer = setTimeout(() => fail('Import timed out after 90 seconds'), 90000);
    worker.onerror = event => fail(event.message || 'Workbook import failed');
    worker.onmessage = ({ data }) => { stop(); if (data.error) reject(new Error(data.error)); else resolve(data.value); };
    worker.postMessage({ file, mode });
  });
}
