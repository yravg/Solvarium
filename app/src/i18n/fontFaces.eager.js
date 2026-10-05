// Eager twin of fontFaces.lazy.js: the faces ride in the entry chunk (the pre-T-08-11 behaviour).
import faces from './fonts.gen.js';
export const loadFaces = () => Promise.resolve(faces);
