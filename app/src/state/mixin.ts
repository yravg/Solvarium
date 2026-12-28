// App.jsx keeps one class component; its method groups live in state/*.ts as plain objects.
// mixin() binds each group's methods onto the instance, as the class's arrow fields were bound.
export type MethodGroup = Record<string, (this: any, ...args: any[]) => any>;

export const mixin = <T extends Record<string, any>>(self: T, ...groups: MethodGroup[]): boolean => {
  for (const g of groups) {
    for (const k of Object.keys(g)) {
      (self as Record<string, any>)[k] = g[k].bind(self);
    }
  }
  return true;
};
