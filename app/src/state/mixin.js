// App.jsx keeps one class component; its method groups live in state/*.js as plain objects.
// mixin() binds each group's methods onto the instance, as the class's arrow fields were bound.
export const mixin = (self, ...groups) => { for (const g of groups) for (const k of Object.keys(g)) self[k] = g[k].bind(self); return true; };
