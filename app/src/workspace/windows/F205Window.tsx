import React, { useState, useEffect, useMemo } from 'react'; // F205 People & Access: the shared panel of yravg-extensions (EXT-009, owner option A 13-Dec-2026) through Solvarium's adapter (logic/sharedAccessAdapter.js). People of the active organisation with admin / top / member access (owner / editor+approver / viewer), projects, hidden parts, New passcode (shown once), disable, remove (second click), the access log. Owners and server admins only: the server answers 403 to anyone else and the panel shows one line and no buttons. Server: server/sharedAccess.mjs (twin engine-rs src/shared_access.rs).
import { makePeopleAccessPanel } from '@yravg/extensions/ui/people-access';
import '@yravg/extensions/ui/access-feedback.css';
import { addStrings } from '../../i18n/index.js';
import strings from '../../i18n/ws/people.json' with { type: 'json' };
import { readAccount, pickOrg, savedOrg } from '../../projects/account.js';
import { solvariumAdapter } from '../logic/sharedAccessAdapter.js';
import './shared-access.css';
addStrings(strings);

const PeopleAccessPanel = makePeopleAccessPanel(React);

interface SignedInAccount {
  me: unknown;
  org: unknown;
}

export interface F205WindowProps {
  api: { t: (key: string, vars?: Record<string, unknown>) => string };
}

export default function F205Window({ api: wapi }: F205WindowProps) {
  const t = wapi.t;
  const [acct, setAcct] = useState<SignedInAccount | null | undefined>(undefined); // undefined reading the account | null no server | { me, org }
  useEffect(() => {
    readAccount().then((a: { state?: string; me?: unknown }) => setAcct(a.state === 'signed-in' ? { me: a.me, org: pickOrg(a.me, savedOrg(globalThis.localStorage)) } : null), () => setAcct(null));
  }, []);
  const adapter = useMemo(() => (acct ? (solvariumAdapter as unknown as (opts: Record<string, unknown>) => unknown)({ me: acct.me, org: acct.org, React }) : null), [acct]);
  if (acct === null) return <div className="pa" data-testid="f205" data-help="F205"><div role="status" data-testid="f205-no-server">{t('ws.pa.no_server')}</div></div>;
  if (!adapter) return <div className="pa" data-testid="f205" data-help="F205"><div role="status" data-testid="f205-loading">{t('ws.pa.loading')}</div></div>;
  return <div className="solv-yx" data-testid="f205" data-help="F205"><PeopleAccessPanel adapter={adapter} /></div>;
}
