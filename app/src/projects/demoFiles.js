// Public P6 and Spider demo files, served from public/uploads/demo-files/<folder id>/ and fetched only on a click. Owner decision 2026-11-02: open to every account.
// [file name, bytes]; test:demo-files checks this list against the folder.
export const DEMO_FOLDERS = [
  { id: 'p6-24.12', name: 'Primavera P6 24.12', files: [
    ['EC00501.xer', 118907],
    ['EC00515.xer', 130137],
    ['EC00530.xer', 113296],
    ['EC00610.xer', 264542],
    ['EC00620.xer', 249230],
    ['EC00630.xer', 266428],
    ['IT00065.xer', 55245],
    ['IT00112.xer', 149071],
    ['IT00351.xer', 71839],
    ['IT00509.xer', 50988],
    ['IT00731.xer', 54780],
    ['IT00800.xer', 55447],
    ['IT00992.xer', 55072],
  ] },
  { id: 'p6-25.12', name: 'Primavera P6 25.12', files: [
    ['P6 25.12 Compiled Demo Projects.xer', 3591583],
  ] },
  { id: 'spider', name: 'Spider Project', files: [
    ['1km_CS_exp.001.sprj', 1753431],
    ['1km_CS_opt.001.sprj', 1753130],
    ['1km_CS_pes.001.sprj', 1754377],
    ['1km_CS.001.sprj', 1759313],
    ['1km_road_CPM.001.sprj', 1524106],
    ['1km_road_CPM.002.sprj', 2019096],
    ['1km_road_CPM.003.sprj', 1970670],
    ['1km_road_CPM.004.sprj', 1982179],
    ['1km_road_CPM.005.sprj', 2004105],
    ['1km_road_exp.001.sprj', 1489292],
    ['1km_road_exp.002.sprj', 1495218],
    ['1km_road_exp.003.sprj', 1501888],
    ['1km_road_exp.004.sprj', 1505260],
    ['1km_road_exp.005.sprj', 1507784],
    ['1km_road_opt.001.sprj', 1492476],
    ['1km_road_opt.002.sprj', 1498424],
    ['1km_road_opt.003.sprj', 1505041],
    ['1km_road_opt.004.sprj', 1508389],
    ['1km_road_opt.005.sprj', 1510921],
    ['1km_road_pes.001.sprj', 1489544],
    ['1km_road_pes.002.sprj', 1495423],
    ['1km_road_pes.003.sprj', 1501894],
    ['1km_road_pes.004.sprj', 1505132],
    ['1km_road_pes.005.sprj', 1507846],
    ['1km_road.001.sprj', 1492583],
    ['1km_road.002.sprj', 1987965],
    ['1km_road.003.sprj', 1938817],
    ['1km_road.004.sprj', 1950861],
    ['1km_road.005.sprj', 1974463],
    ['adjustment.001.sprj', 264024],
    ['Building.001.sprj', 288559],
    ['Construction_Investment.001.sprj', 666698],
    ['Cost_Leveling.001.sprj', 378624],
    ['Links.001.sprj', 270748],
    ['PP4.001.sprj', 752385],
    ['SD.001.sprj', 1062422],
    ['SS.001.sprj', 897098],
    ['WBS_Template.001.sprj', 270613],
  ] },
];
export const demoFileUrl = (folder, name) => '/uploads/demo-files/' + folder + '/' + encodeURIComponent(name);
// Model tab samples (owner, 2026-11-05; made by scripts/gen-model-sample.mjs, no client data). Not in DEMO_FOLDERS: an IFC or a BoQ is not a
// schedule, so each opens from its own screen's "Open sample" button through the same handler as a picked file.
export const MODEL_SAMPLES = { ifc: 'model-demo-building.ifc', recipes: 'model-demo-recipes.csv', boq: 'model-demo-boq.csv' };
/** a demo file as a File, so a screen's file-input handler takes it unchanged */
export async function demoFile(folder, name) {
  const r = await fetch(demoFileUrl(folder, name));
  if (!r.ok) throw new Error(name + ': HTTP ' + r.status);
  return new File([await r.blob()], name);
}
/** the change event a file input would send, for handlers written as onChange={open} */
export const sampleEvent = (f) => ({ target: { files: [f], value: '' } });
