// App Shell laid flat: gray sidebar and an edge-to-edge page split by one hairline. The shell itself lives in app-shell.tsx.
import { ShellDemo } from "./app-shell";

export { AppShell } from "./app-shell";

export function Demo() {
  return <ShellDemo flat />;
}
