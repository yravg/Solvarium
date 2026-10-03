// What is being dragged inside the page. A browser hides the dragged data until the drop (dataTransfer.getData is empty during dragover), so the sources
// say what they carry here and the drop targets read it for their live preview. Cleared on dragend and on drop.
let cur = null;
export const setDrag = (d) => { cur = d; };
export const getDrag = () => cur;
export const clearDrag = () => { cur = null; };
