// Renders its children once the lazy workspace strings (workspace/strings.js, i18n/ws/lazy.js) are in the tables. The on-demand parts of the kit (palette,
// Go to, Find, the quick bar, the mini toolbar, the drag labels) show text from those strings, so they wait for them. Offline in the single file the chunk
// is not there: the part then stays hidden instead of showing keys.
import { useEffect, useState } from 'react';
import { loadWsStrings } from '../strings.js';

let done = false;
export default function WithStrings({ children }) {
  const [ok, setOk] = useState(done);
  useEffect(() => {
    if (done) return undefined;
    let live = true;
    loadWsStrings().then(() => { done = true; if (live) setOk(true); }, () => {});
    return () => { live = false; };
  }, []);
  return ok ? children : null;
}
