// G-06: the optional comment count on a Gantt phase row. Reads the project's comments once from the organisation (server/collab.mjs, target phase:<WBS code>),
// keeps them fresh over the live channel, and gives the Gantt a count per WBS path. Signed out (no organisation), or off the WBS structure, it does nothing.
import { useEffect, useMemo, useState } from 'react';
import { auditOrg } from '../../projects/auditLog.js';
import { orgRequest, collabClient, targetOf, liveChannel, scheduleKey, commentCounts } from '../logic/collab.js';
import { wbsCodes } from '../logic/wbsCodes.js';

/** -> null, or { count(path), code(path) }; `on` is false when the Gantt is not grouped by WBS */
export default function usePhaseComments(app, on, org = auditOrg()) {
  const client = useMemo(() => (org != null && on ? collabClient(orgRequest(), org) : null), [org, on]);
  const schedule = scheduleKey(app), [counts, setCounts] = useState({});
  useEffect(() => {
    if (!client) return undefined;
    let off = false;
    const load = async () => { const r = await client.comments(schedule); if (!off && r.ok) setCounts(commentCounts(r.rows)); };
    const ch = liveChannel({ url: client.streamUrl(schedule), poll: load, on: (type) => { if (type === 'comment') load(); } });
    return () => { off = true; ch.close(); };
  }, [client, schedule]);
  const codes = useMemo(() => (client && app.project ? wbsCodes(app.project) : {}), [client, app.project]);
  return client ? { code: (path) => codes[path], count: (path) => (codes[path] ? counts[targetOf('phase', codes[path])] || 0 : 0) } : null;
}
