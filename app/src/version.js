// Baked in at build time by vite.config.js (define); 'dev' when the module runs outside Vite.
/* global __SM_VERSION__, __SM_COMMIT__ */
export const APP_VERSION = typeof __SM_VERSION__ !== 'undefined' ? __SM_VERSION__ : 'dev';
export const APP_COMMIT = typeof __SM_COMMIT__ !== 'undefined' ? __SM_COMMIT__ : 'dev';
