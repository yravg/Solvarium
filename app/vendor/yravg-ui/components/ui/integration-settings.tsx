// Integration settings: a card for one connected service with an on/off switch, API key, validated site address, time zone and a save bar.
import { useId, useState } from "react";
import { useCss, useReducedMotion, cx } from "../_shared";

const CSS = `
.yr-integration-settings { position: relative; width: 100%; max-width: 480px; border: 1px solid var(--line); border-radius: 18px; background: var(--surface); color: var(--ink);
  font-family: var(--font); box-shadow: 0 24px 50px -32px rgba(0,0,0,.5); overflow: hidden; }
.yr-integration-settings__head { display: flex; align-items: center; gap: 12px; padding: 18px 20px; border-bottom: 1px solid var(--line); }
.yr-integration-settings__logo { display: grid; place-items: center; width: 40px; height: 40px; border-radius: 11px; color: #fff; font-weight: 700; font-size: 18px; flex: none; }
.yr-integration-settings__name { font-size: 16px; font-weight: 650; }
.yr-integration-settings__state { display: flex; align-items: center; gap: 6px; margin-top: 2px; font-size: 12px; color: var(--ink-faint); }
.yr-integration-settings__state i { width: 7px; height: 7px; border-radius: 99px; background: var(--ink-off); transition: background 300ms ease, box-shadow 300ms ease; }
.yr-integration-settings[data-on] .yr-integration-settings__state i { background: var(--ok); box-shadow: 0 0 0 3px color-mix(in srgb, var(--ok) 22%, transparent); }
.yr-integration-settings__switch { margin-left: auto; position: relative; width: 44px; height: 26px; flex: none; border: 0; border-radius: 99px; background: var(--track); cursor: pointer; padding: 0;
  transition: background 260ms ease; }
.yr-integration-settings__switch[aria-checked="true"] { background: var(--accent); }
.yr-integration-settings__switch::after { content: ""; position: absolute; top: 3px; left: 3px; width: 20px; height: 20px; border-radius: 99px; background: #fff; box-shadow: 0 1px 3px rgba(0,0,0,.3);
  transition: transform 380ms cubic-bezier(.34,1.56,.64,1), width 200ms ease; }
.yr-integration-settings__switch:active::after { width: 25px; }
.yr-integration-settings__switch[aria-checked="true"]::after { transform: translateX(18px); }
.yr-integration-settings__switch[aria-checked="true"]:active::after { transform: translateX(13px); }
.yr-integration-settings__body { display: grid; gap: 16px; padding: 18px 20px 20px; transition: opacity 300ms ease, filter 300ms ease; }
.yr-integration-settings__body:disabled { opacity: .45; filter: saturate(.4); }
fieldset.yr-integration-settings__body { border: 0; margin: 0; min-width: 0; }
.yr-integration-settings__field { display: grid; gap: 6px; }
.yr-integration-settings__field > label { font-size: 13px; font-weight: 600; }
.yr-integration-settings__help { font-size: 12px; color: var(--ink-faint); }
.yr-integration-settings__err { font-size: 12px; color: var(--danger); animation: yr-integration-settings-drop 240ms cubic-bezier(.22,1,.36,1); }
.yr-integration-settings__box { display: flex; align-items: center; gap: 4px; padding: 0 4px 0 12px; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--canvas);
  transition: border-color 160ms ease, box-shadow 200ms ease; }
.yr-integration-settings__box:focus-within { border-color: var(--accent); box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 16%, transparent); }
.yr-integration-settings__box[data-invalid] { border-color: var(--danger); }
.yr-integration-settings__box[data-invalid]:focus-within { box-shadow: 0 0 0 4px color-mix(in srgb, var(--danger) 16%, transparent); }
.yr-integration-settings__input { flex: 1; min-width: 0; padding: 10px 0; border: 0; outline: 0; background: transparent; color: var(--ink); font: inherit; font-size: 14px; }
.yr-integration-settings__input--mono { font-family: var(--mono); font-size: 13px; letter-spacing: .02em; }
.yr-integration-settings__icon { display: grid; place-items: center; width: 30px; height: 30px; border: 0; border-radius: 7px; background: transparent; color: var(--ink-dim); cursor: pointer; flex: none;
  transition: background 140ms ease, color 140ms ease; }
.yr-integration-settings__icon:hover { background: color-mix(in srgb, var(--ink) 8%, transparent); color: var(--ink); }
.yr-integration-settings__copied { font-size: 12px; color: var(--ok); animation: yr-integration-settings-drop 240ms cubic-bezier(.22,1,.36,1); padding-right: 4px; }
.yr-integration-settings__valid { color: var(--ok); flex: none; margin-right: 6px; animation: yr-integration-settings-pop 360ms cubic-bezier(.34,1.56,.64,1); }
.yr-integration-settings__select { width: 100%; padding: 10px 12px; border: 1px solid var(--line-strong); border-radius: 10px; background: var(--canvas); color: var(--ink); font: inherit; font-size: 14px; }
.yr-integration-settings__select:focus { outline: 0; border-color: var(--accent); box-shadow: 0 0 0 4px color-mix(in srgb, var(--accent) 16%, transparent); }
.yr-integration-settings__clock { font-size: 12px; color: var(--ink-faint); font-variant-numeric: tabular-nums; }
.yr-integration-settings__bar { display: flex; align-items: center; gap: 8px; padding: 12px 14px 12px 20px; border-top: 1px solid var(--line);
  background: color-mix(in srgb, var(--ink) 3%, var(--surface)); font-size: 13px; color: var(--ink-dim); animation: yr-integration-settings-up 360ms cubic-bezier(.22,1,.36,1); }
.yr-integration-settings__bar span { margin-right: auto; }
.yr-integration-settings__btn { padding: 8px 14px; border-radius: 9px; border: 1px solid var(--line-strong); background: transparent; color: var(--ink); font: inherit; font-size: 13px; cursor: pointer;
  transition: transform 160ms ease; display: inline-flex; align-items: center; gap: 6px; }
.yr-integration-settings__btn:active { transform: scale(.96); }
.yr-integration-settings__btn--primary { border-color: var(--accent); background: var(--accent); color: #fff; font-weight: 600; }
.yr-integration-settings__btn:disabled { opacity: .5; cursor: default; }
.yr-integration-settings__spin { width: 12px; height: 12px; border: 2px solid color-mix(in srgb, #fff 40%, transparent); border-top-color: #fff; border-radius: 99px; animation: yr-integration-settings-spin 700ms linear infinite; }
.yr-integration-settings button:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
.yr-integration-settings--reduced * { animation: none !important; transition: none !important; }
@keyframes yr-integration-settings-drop { from { opacity: 0; transform: translateY(-3px); } }
@keyframes yr-integration-settings-pop { from { transform: scale(0); } }
@keyframes yr-integration-settings-up { from { opacity: 0; transform: translateY(100%); } }
@keyframes yr-integration-settings-spin { to { rotate: 1turn; } }
`;

export type IntegrationConfig = { enabled: boolean; apiKey: string; site: string; timeZone: string };
export type IntegrationSettingsProps = {
  service: { name: string; letter: string; color: string };
  value: IntegrationConfig;
  /** Resolves once the settings are stored */
  onSave: (next: IntegrationConfig) => Promise<void>;
  timeZones: string[];
};

export function siteError(site: string) {
  if (!site.trim()) return "Enter the site address";
  try {
    const u = new URL(site.includes("://") ? site : `https://${site}`);
    if (u.protocol !== "https:") return "Use an https address";
    if (!/^[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(u.hostname)) return "That does not look like a domain";
    return "";
  } catch { return "That does not look like a web address"; }
}

const mask = (k: string) => k.slice(0, 4) + "•".repeat(Math.max(0, k.length - 8)) + k.slice(-4);

export function IntegrationSettings({ service, value, onSave, timeZones }: IntegrationSettingsProps) {
  useCss("integration-settings", CSS);
  const reduced = useReducedMotion();
  const id = useId();
  const [saved, setSaved] = useState(value);
  const [draft, setDraft] = useState(value);
  const [show, setShow] = useState(false);
  const [copied, setCopied] = useState(false);
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState("");

  const dirty = JSON.stringify(draft) !== JSON.stringify(saved);
  const err = siteError(draft.site);
  const set = <K extends keyof IntegrationConfig>(k: K, v: IntegrationConfig[K]) => { setDraft((d) => ({ ...d, [k]: v })); setNote(""); };
  const time = new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", timeZone: draft.timeZone });

  const save = async () => {
    setTouched(true);
    if (err) return;
    setSaving(true);
    try { await onSave(draft); setSaved(draft); setNote("Settings saved"); setTimeout(() => setNote((n) => (n === "Settings saved" ? "" : n)), 2500); } catch { setNote("Could not save, try again"); } finally { setSaving(false); }
  };

  return (
    <form className={cx("yr-integration-settings", reduced && "yr-integration-settings--reduced")} data-on={draft.enabled || undefined} aria-label={`${service.name} settings`}
      onSubmit={(e) => { e.preventDefault(); save(); }}>
      <div className="yr-integration-settings__head">
        <span className="yr-integration-settings__logo" style={{ background: service.color }} aria-hidden="true">{service.letter}</span>
        <div>
          <div className="yr-integration-settings__name">{service.name}</div>
          <div className="yr-integration-settings__state"><i />{draft.enabled ? "Active · syncing every 5 minutes" : "Paused"}</div>
        </div>
        <button type="button" role="switch" aria-checked={draft.enabled} aria-label={`Sync with ${service.name}`} className="yr-integration-settings__switch"
          onClick={() => set("enabled", !draft.enabled)} />
      </div>
      <fieldset className="yr-integration-settings__body" disabled={!draft.enabled}>
        <div className="yr-integration-settings__field">
          <label htmlFor={`${id}-key`}>API key</label>
          <div className="yr-integration-settings__box">
            <input id={`${id}-key`} className="yr-integration-settings__input yr-integration-settings__input--mono" spellCheck={false} autoComplete="off"
              value={show ? draft.apiKey : mask(draft.apiKey)} readOnly={!show} onChange={(e) => set("apiKey", e.target.value.trim())} />
            {copied && <span className="yr-integration-settings__copied" role="status">Copied</span>}
            <button type="button" className="yr-integration-settings__icon" aria-label={show ? "Hide key" : "Show and edit key"} aria-pressed={show} onClick={() => setShow((v) => !v)}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
                <path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z" /><circle cx="8" cy="8" r="2" />{show && <path d="M2.5 13.5l11-11" strokeLinecap="round" />}
              </svg>
            </button>
            <button type="button" className="yr-integration-settings__icon" aria-label="Copy key"
              onClick={() => { navigator.clipboard?.writeText(draft.apiKey).catch(() => {}); setCopied(true); setTimeout(() => setCopied(false), 1400); }}>
              <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><rect x="5" y="5" width="8.5" height="8.5" rx="2" /><path d="M10.5 5V3.5A1.5 1.5 0 009 2H4A1.5 1.5 0 002.5 3.5V9A1.5 1.5 0 004 10.5h1" /></svg>
            </button>
          </div>
          <span className="yr-integration-settings__help">Stored encrypted. Only admins can see it.</span>
        </div>

        <div className="yr-integration-settings__field">
          <label htmlFor={`${id}-site`}>Site address</label>
          <div className="yr-integration-settings__box" data-invalid={touched && err ? "" : undefined}>
            <input id={`${id}-site`} className="yr-integration-settings__input" inputMode="url" placeholder="https://shop.example.com" value={draft.site}
              aria-invalid={touched && !!err} aria-describedby={touched && err ? `${id}-site-e` : undefined}
              onChange={(e) => set("site", e.target.value)} onBlur={() => setTouched(true)} />
            {!err && (
              <svg key={draft.site} className="yr-integration-settings__valid" width="18" height="18" viewBox="0 0 18 18" aria-label="Valid address">
                <circle cx="9" cy="9" r="8" fill="currentColor" opacity=".16" /><path d="M5.5 9.3l2.3 2.2 4.7-5" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            )}
          </div>
          {touched && err && <span className="yr-integration-settings__err" id={`${id}-site-e`} role="alert">{err}</span>}
        </div>

        <div className="yr-integration-settings__field">
          <label htmlFor={`${id}-tz`}>Time zone</label>
          <select id={`${id}-tz`} className="yr-integration-settings__select" value={draft.timeZone} onChange={(e) => set("timeZone", e.target.value)}>
            {timeZones.map((tz) => <option key={tz} value={tz}>{tz.replace(/_/g, " ")}</option>)}
          </select>
          <span className="yr-integration-settings__clock">Reports run at 08:00 there · now {time}</span>
        </div>
      </fieldset>
      {(dirty || note) && (
        <div className="yr-integration-settings__bar" aria-live="polite">
          <span>{dirty ? "Unsaved changes" : note}</span>
          {dirty && <>
            <button type="button" className="yr-integration-settings__btn" disabled={saving} onClick={() => { setDraft(saved); setTouched(false); }}>Discard</button>
            <button type="submit" className="yr-integration-settings__btn yr-integration-settings__btn--primary" disabled={saving}>
              {saving && <span className="yr-integration-settings__spin" aria-hidden="true" />}{saving ? "Saving" : "Save changes"}
            </button>
          </>}
        </div>
      )}
    </form>
  );
}

export function Demo() {
  return (
    <div style={{ width: 460, minHeight: 520, padding: 8 }}>
      <IntegrationSettings service={{ name: "Northwind", letter: "N", color: "#6d5bd0" }}
        value={{ enabled: true, apiKey: "nwk_7Q2f9xT4bL8mR1cZ5vK0", site: "https://shop.northwind.example", timeZone: "Europe/Berlin" }}
        timeZones={["America/Los_Angeles", "America/New_York", "Europe/London", "Europe/Berlin", "Asia/Jakarta", "Asia/Tokyo", "Australia/Sydney"]}
        onSave={() => new Promise((res) => setTimeout(res, 1100))} />
    </div>
  );
}
