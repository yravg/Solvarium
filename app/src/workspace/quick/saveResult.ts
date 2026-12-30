export async function saveNewProject(pv: { saveCurrent: () => Promise<unknown> }, notify: () => void): Promise<boolean> {
  const created = await pv.saveCurrent();
  if (!created) return false;
  notify();
  return true;
}
