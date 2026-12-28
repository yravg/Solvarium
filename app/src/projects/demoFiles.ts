// Clean-room Solvarium demo files, served from public/uploads/demo-files/<folder id>/ and fetched on click.
export type DemoFileEntry = [name: string, bytes: number];

export interface DemoFolder {
  id: string;
  name: string;
  files: DemoFileEntry[];
}

export interface SampleChangeEvent {
  target: {
    files: [File];
    value: string;
  };
}

export const DEMO_FOLDERS: DemoFolder[] = [
  { id: 'solvarium-p6', name: 'Solvarium P6 (XER) Demos', files: [
    ['solvarium-fpso-epcic.xer', 49081],
    ['solvarium-highrise-tower.xer', 42055],
    ['solvarium-highway-upgrade.xer', 25891],
    ['solvarium-hospital-fitout.xer', 24664],
    ['solvarium-offshore-campaign.xer', 27390],
    ['solvarium-refinery-turnaround.xer', 41189],
  ] },
];
export const demoFileUrl = (folder: string, name: string): string => '/uploads/demo-files/' + folder + '/' + encodeURIComponent(name);
// Model tab samples (owner, 2026-11-05; made by scripts/gen-model-sample.mjs, no client data). Not in DEMO_FOLDERS: an IFC or a BoQ is not a
// schedule, so each opens from its own screen's "Open sample" button through the same handler as a picked file.
export const MODEL_SAMPLES: Record<'ifc' | 'recipes' | 'boq', string> = { ifc: 'model-demo-building.ifc', recipes: 'model-demo-recipes.csv', boq: 'model-demo-boq.csv' };
/** a demo file as a File, so a screen's file-input handler takes it unchanged */
export async function demoFile(folder: string, name: string): Promise<File> {
  const r = await fetch(demoFileUrl(folder, name));
  if (!r.ok) throw new Error(name + ': HTTP ' + r.status);
  return new File([await r.blob()], name);
}
/** the change event a file input would send, for handlers written as onChange={open} */
export const sampleEvent = (f: File): SampleChangeEvent => ({ target: { files: [f], value: '' } });
