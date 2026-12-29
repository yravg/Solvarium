import { importAcumen } from './acumenImport.ts';

export interface AcumenWorkerRequest {
  file: File;
  mode?: string;
}

self.onmessage = async ({ data: { file, mode } }: MessageEvent<AcumenWorkerRequest>) => {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    self.postMessage({ value: await importAcumen(file.name, bytes, mode) });
  } catch (e: any) {
    self.postMessage({ error: e.message || 'Invalid or damaged workbook' });
  }
};
