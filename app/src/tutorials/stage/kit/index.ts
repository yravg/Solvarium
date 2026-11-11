// Stageshow kit: only the parts the Tutorials stages use, copied unchanged from the tastestack stageshow skill (MIT, see LICENSE).
// Changed for Solvarium: none of the copied files. The kit's Icon (lucide-react, not a dependency here) and the Field and Chip that draw
// it are not copied: the stages draw the app's own glyphs (workspace/shell/glyphs.jsx `G`) and the Home composer's own text box.
// Components import their own CSS. To update: copy the same files again from the skill's kit/.
export { Stage } from './stage'
export type { Act } from './act'
export { Window, Bar, Text } from './window'
export { Collapse } from './motion/Collapse'
export { Stream } from './motion/Stream'
export { Check } from './parts/Check'
export { Button } from './controls/Button'
