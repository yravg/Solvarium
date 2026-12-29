// I-05: Publish (F65) uploads the published page to a saved FTP / SFTP target (the ones kept on the Targets tab of F67), through the same server routes as the
// Distribution tab (io/transportClient.js). The password or key is typed here, kept in memory only. FTPS and cloud targets are not offered: the server transport has no client for them.
import React, { useState, useEffect } from 'react';
import type { ReactElement } from 'react';
import { Btn as RawBtn, Sec as RawSec } from './c07kit.tsx';
import { bestEffort } from '../../util/safe.js';
import * as X from '../../io/transportClient.ts';
import { call } from './F67Targets.tsx';
import { useXfer, whyOff, xferError, SecretField, hasSecret, asciiName } from './xfer.tsx';
import type { XferSecret } from './xfer.tsx';

type JsxComp = (props: Record<string, unknown>) => ReactElement | null;
const Btn = RawBtn as unknown as JsxComp;
const Sec = RawSec as unknown as JsxComp;

interface StorageTarget {
  id: string;
  name: string;
  type: 'ftp' | 'sftp' | string;
  auth?: string;
  host: string;
  port: number | string;
  folder?: string;
  hostKey?: string;
}

export interface F65TargetsProps {
  api: {
    t: (key: string, params?: Record<string, unknown>) => string;
    log: (kind: string, title: string, detail: string) => void;
  };
  html: () => string | Uint8Array;
  name: string;
  viewer?: boolean;
}

export default function F65Targets({ api, html, name, viewer }: F65TargetsProps) {
  const t = api.t;
  const x = useXfer();
  const [list, setList] = useState<StorageTarget[] | null>(null);
  const [tid, setTid] = useState('');
  const [secret, setSecret] = useState<XferSecret>({});
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  useEffect(() => {
    if (x.state === 'ok') {
      call('GET', '/api/storage-targets').then(
        (o: { targets: StorageTarget[] }) => setList(o.targets.filter((y) => y.type === 'ftp' || y.type === 'sftp')),
        (e: unknown) => {
          bestEffort('publish: the target list is unavailable')(e);
          setList([]);
        },
      );
    }
  }, [x.state]);
  const targets = (list || []).filter((y) => !whyOff(x, y.type));
  const cur = targets.find((y) => y.id === tid) || targets[0] || null;
  const off = x.state !== 'ok' ? whyOff(x, 'ftp') : '';
  const pinned = !cur || cur.type !== 'sftp' || !!X.fpHex(cur.hostKey);
  const upload = async () => {
    if (!cur || !x.org) return;
    const fileName = asciiName(name) + '.html';
    setMsg(null);
    setBusy(true);
    try {
      await (X.send as (orgId: string, target: StorageTarget, opts: Record<string, unknown>) => Promise<unknown>)(x.org.id, cur, { secret, fileName, bytes: html() });
      setMsg({ ok: true, text: t('ws.xfer.up_ok', { name: fileName, where: cur.host + ':' + cur.port + (cur.folder ? ' ' + cur.folder : '') }) });
      api.log('export', 'Publish', fileName);
    } catch (e: unknown) {
      setMsg({ ok: false, text: xferError(t, e) });
    } finally {
      setBusy(false);
    }
  };
  return (
    <Sec title={t('ws.imx.pub_h')} testid="f65-tg">
      <div className="c7-note">{t('ws.imx.pub_n')}</div>
      {off ? <div className="c7-note" data-testid="f65-tg-off">{t('ws.xfer.' + off)}</div> : null}
      {x.state === 'ok' && list && !targets.length ? <div className="c7-note" data-testid="f65-tg-none">{t('ws.imx.pub_none')}</div> : null}
      {cur ? (
        <div className="c7-row">
          <label className="c7-lab">{t('ws.imx.pub_target')}
            <select value={cur.id} onChange={(e) => { setTid(e.target.value); setSecret({}); setMsg(null); }} data-testid="f65-tg-target">
              {targets.map((y) => <option key={y.id} value={y.id}>{y.name + ' (' + y.type.toUpperCase() + ' ' + y.host + ')'}</option>)}
            </select>
          </label>
          <SecretField target={cur} value={secret} onChange={setSecret} disabled={viewer || busy} t={t} className="c7-lab" tid="f65-tg" />
          <Btn kind="primary" onClick={upload} disabled={viewer || busy || !pinned || !hasSecret(cur, secret)} data-testid="f65-tg-upload">{t('ws.imx.pub_btn')}</Btn>
        </div>
      ) : null}
      {cur && !pinned ? <div className="c7-note" role="alert" data-testid="f65-tg-nopin">{t('ws.dist.tr_ftp_pin')}</div> : null}
      {msg ? <Sec kind={msg.ok ? 'good' : 'bad'} testid={msg.ok ? 'f65-tg-ok' : 'f65-tg-err'}><span>{msg.text}</span></Sec> : null}
    </Sec>
  );
}
