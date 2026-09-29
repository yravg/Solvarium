// One way into the help overlay from anywhere (header, import panel, search popover, Validation):
// openHelp('help', 'import') opens the import guide; openHelp('notes') the release notes.
export const HELP_EVENT = 'schedmate:help';
export function openHelp(view = 'help', section = null) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(HELP_EVENT, { detail: { view, section } }));
}
