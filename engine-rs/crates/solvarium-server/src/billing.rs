//! Slice 4, billing: port of `server/billing.mjs` (sandbox provider, `handleWebhook`, `billingSummary`), `server/billing/routes.mjs`
//! (quote, summary, checkout, cancel / resume, the provider webhooks), `providers.mjs` (which provider by country and keys),
//! `xendit.mjs`, `paddle.mjs`, `meta.mjs` and `common.mjs`, with the prices of `app/src/billing/plans.js`. The keys come from the
//! environment, read on each request as Node does (`process.env`). A webhook verifies the raw body: the sandbox HMAC-SHA256 hex
//! (`x-sandbox-signature`), the Xendit callback token (`x-callback-token`), the Paddle `ts=…;h1=…` signature over `ts:body`
//! within 300 s (`paddle-signature`). Provider calls go through `Transport` (the real one is [`crate::outbound`] as fetch;
//! tests record). Not ported: the chat credit-pack callback on the Xendit URL (`chat/topup.mjs`) answers 501, and the dev pay
//! sandbox (`SOLV_PAY_SANDBOX`, `chat/sandboxPay.mjs`) is off, so a sandbox checkout answers `checkoutUrl: null` as Node does
//! without it.

use crate::auth::User;
use crate::db::{DbError, SqlValue, Tx};
use crate::jsvalue::{self, JsValue};
use crate::pipeline::{App, Ctx, Fail, Reply};
use crate::plans::{self, E, http};
use crate::{crypto, js, migrate};
use sha2::{Digest, Sha256};
use std::future::Future;
use std::pin::Pin;

type Obj = Vec<(String, JsValue)>;

// ---- environment (providers.mjs)

fn env(k: &str) -> Option<String> {
    std::env::var(k).ok()
}

/// `!!(env[k] && String(env[k]).trim())`
fn has(k: &str) -> bool {
    env(k).is_some_and(|v| !js::trim(&v).is_empty())
}

/// `configured(env)[name]`
fn configured(name: &str) -> bool {
    match name {
        "xendit" => has("XENDIT_SECRET_KEY") && has("XENDIT_WEBHOOK_TOKEN"),
        "paddle" => has("PADDLE_API_KEY") && has("PADDLE_WEBHOOK_SECRET"),
        "sandbox" => has("BILLING_SANDBOX_SECRET"),
        _ => false,
    }
}

/// `normCountry(c)`
fn norm_country(c: &str) -> String {
    let s = js::trim(c).to_uppercase();
    if s.len() == 2 && s.bytes().all(|b| b.is_ascii_uppercase()) {
        s
    } else {
        String::new()
    }
}

/// `providerNameFor(country, env)`
fn provider_name_for(country: &str) -> &'static str {
    let want = if norm_country(country) == "ID" {
        "xendit"
    } else {
        "paddle"
    };
    if configured(want) { want } else { "sandbox" }
}

fn currency_for(name: &str, country: &str) -> &'static str {
    match name {
        "xendit" => "IDR",
        "paddle" => "USD",
        _ if norm_country(country) == "ID" => "IDR",
        _ => "USD",
    }
}

/// `priceFor(tier, currency)`: whole units of the currency (`cents` = amount * 100); `None` when the tier has no such price.
fn price_for(tier: &str, currency: &str) -> Option<i64> {
    match (tier, currency) {
        ("plus", "USD") => Some(11),
        ("plus", "IDR") => Some(149_000),
        ("pro", "USD") => Some(29),
        ("pro", "IDR") => Some(399_000),
        _ => None,
    }
}

// ---- crypto (common.mjs)

fn hmac_hex(key: &[u8], msg: &[u8]) -> String {
    let mut k = [0u8; 64];
    if key.len() > 64 {
        k[..32].copy_from_slice(&Sha256::digest(key));
    } else {
        k[..key.len()].copy_from_slice(key);
    }
    let pad = |b: u8| k.iter().map(|x| x ^ b).collect::<Vec<u8>>();
    let inner = Sha256::new()
        .chain_update(pad(0x36))
        .chain_update(msg)
        .finalize();
    let outer = Sha256::new()
        .chain_update(pad(0x5c))
        .chain_update(inner)
        .finalize();
    outer.iter().map(|b| format!("{b:02x}")).collect()
}

/// `timingSafeEqual` of two equal-length byte strings.
fn ct_eq(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}

/// `safeEqual(a, b)`: both sides hashed first, so the length is hidden too.
fn safe_equal(a: &str, b: &str) -> bool {
    ct_eq(&Sha256::digest(a.as_bytes()), &Sha256::digest(b.as_bytes()))
}

/// `Buffer.from(s).toString('base64')`
fn base64(bytes: &[u8]) -> String {
    let mut s = crypto::base64url(bytes).replace('-', "+").replace('_', "/");
    while !s.len().is_multiple_of(4) {
        s.push('=');
    }
    s
}

/// `encodeURIComponent(String(v))`
fn encode_uri_component(s: &str) -> String {
    let mut out = String::new();
    for b in s.bytes() {
        if b.is_ascii_alphanumeric() || b"-_.!~*'()".contains(&b) {
            out.push(char::from(b));
        } else {
            out.push_str(&format!("%{b:02X}"));
        }
    }
    out
}

// ---- JS value helpers

/// `o.k` of a value that is not null (`None` = undefined).
fn g<'a>(o: Option<&'a JsValue>, k: &str) -> Option<&'a JsValue> {
    o.and_then(|v| v.get(k))
}

fn truthy(v: Option<&JsValue>) -> bool {
    v.is_some_and(JsValue::truthy)
}

/// `a || b`
fn or<'a>(a: Option<&'a JsValue>, b: Option<&'a JsValue>) -> Option<&'a JsValue> {
    if truthy(a) { a } else { b }
}

fn num(v: Option<&JsValue>) -> f64 {
    v.map_or(f64::NAN, JsValue::number)
}

fn string(v: Option<&JsValue>) -> String {
    jsvalue::to_js_string(v)
}

fn s(v: &str) -> JsValue {
    JsValue::Str(v.into())
}

fn owned(v: Option<&JsValue>) -> Option<JsValue> {
    v.cloned()
}

/// A JS value as node:sqlite binds it: undefined / null / NaN are NULL, a boolean is 1 / 0; an object or array throws (500; node:sqlite reads
/// an object in the first place as named parameters instead, not followed here).
fn bind(v: Option<&JsValue>) -> Result<SqlValue, Fail> {
    match v {
        None | Some(JsValue::Null) => Ok(SqlValue::Null),
        Some(JsValue::Str(x)) => Ok(SqlValue::Text(x.clone())),
        Some(JsValue::Num(n)) => Ok(SqlValue::number(*n)),
        Some(JsValue::Bool(b)) => Ok(SqlValue::Integer(i64::from(*b))),
        Some(_) => Err(Fail::Internal(
            "TypeError: Provided value cannot be bound to SQLite parameter".into(),
        )),
    }
}

/// `new Date(v)` as a time value (NaN when invalid).
fn new_date(v: Option<&JsValue>) -> f64 {
    let t = match v {
        None => f64::NAN,
        Some(JsValue::Null) => 0.0,
        Some(JsValue::Bool(b)) => f64::from(u8::from(*b)),
        Some(JsValue::Num(n)) => *n,
        Some(x) => jsvalue::date_parse(&x.string()),
    };
    if t.is_finite() && t.abs() <= 8.64e15 {
        t.trunc()
    } else {
        f64::NAN
    }
}

/// `addMonthIso(iso)`: one calendar month later (`setUTCMonth(getUTCMonth() + 1)`, day overflow rolls over); `Err` where
/// `toISOString` throws (an invalid date): the provider's `parse` throws, so the webhook answers 400.
fn add_month_iso(v: Option<&JsValue>) -> Result<JsValue, ()> {
    let t = new_date(v);
    if t.is_nan() {
        return Err(());
    }
    let (y, m, d, rest) = plans::utc_parts(t as i64);
    let n = plans::date_utc(y, m, d, 0, 0, 0) + rest;
    if (n as f64).abs() > 8.64e15 {
        return Err(());
    }
    Ok(JsValue::Str(jsvalue::to_iso(n as f64)))
}

// ---- providers (sandbox in billing.mjs, xendit.mjs, paddle.mjs)

/// A normalised event: `{ id, type, occurredAt, accountId, ignored?, subscription?, invoice? }`.
#[derive(Debug, Clone, Default, PartialEq)]
pub(crate) struct Event {
    id: Option<JsValue>,
    kind: Option<JsValue>,
    at: Option<JsValue>,
    account: f64,
    ignored: Option<String>,
    sub: Option<Sub>,
    inv: Option<Inv>,
}

#[derive(Debug, Clone, Default, PartialEq)]
struct Sub {
    id: Option<JsValue>,
    tier: Option<JsValue>,
    status: Option<JsValue>,
    renews: Option<JsValue>,
    cancel: bool,
    currency: Option<JsValue>,
}

#[derive(Debug, Clone, Default, PartialEq)]
struct Inv {
    id: Option<JsValue>,
    cents: Option<JsValue>,
    currency: Option<JsValue>,
    status: Option<JsValue>,
    issued: Option<JsValue>,
    pdf: Option<JsValue>,
}

/// A provider built from the environment (`buildProvider`).
#[derive(Debug, Clone)]
pub(crate) enum Provider {
    /// signs with BILLING_SANDBOX_SECRET
    Sandbox { secret: String },
    /// Indonesia, IDR
    Xendit {
        secret_key: String,
        token: String,
        invoice_flow: bool,
    },
    /// international, USD
    Paddle {
        api_key: String,
        secret: String,
        production: bool,
        price_pro: String,
        price_plus: String,
    },
}

/// A provider failure (`ProviderError`) or anything else (500).
#[derive(Debug)]
pub(crate) enum PErr {
    /// `ProviderError(message, { status, body })`
    Provider(String, u16, JsValue),
    /// not a ProviderError: rethrown
    Other(Fail),
}

impl From<Fail> for PErr {
    fn from(f: Fail) -> Self {
        PErr::Other(f)
    }
}

fn perr(m: &str) -> PErr {
    PErr::Provider(m.into(), 0, JsValue::Null)
}

/// One HTTP call to a provider.
#[derive(Debug, Clone, PartialEq)]
pub(crate) struct Call {
    pub(crate) method: &'static str,
    pub(crate) url: String,
    pub(crate) headers: Vec<(&'static str, String)>,
    pub(crate) body: Option<String>,
}

type Sent<'a> = Pin<Box<dyn Future<Output = Result<(u16, JsValue), Fail>> + Send + 'a>>;

/// `transport(url, { method, headers, body }) -> { status, json }` (`json` null when the answer is empty or not JSON).
pub(crate) trait Transport: Sync {
    fn call(&self, c: Call) -> Sent<'_>;
}

/// `fetchTransport()`: fetch over [`crate::outbound`]; a network failure is fetch's TypeError (500).
struct Net;

impl Transport for Net {
    fn call(&self, c: Call) -> Sent<'_> {
        Box::pin(async move {
            let h: Vec<(&str, &str)> = c.headers.iter().map(|(k, v)| (*k, v.as_str())).collect();
            let a = crate::outbound::send(
                c.method,
                &c.url,
                &h,
                c.body.map(String::into_bytes),
                &crate::outbound::Policy::fetch(),
            )
            .await
            .map_err(|e| Fail::Internal(format!("TypeError: fetch failed ({e:?})")))?;
            let text = a.text();
            let json = if text.is_empty() {
                JsValue::Null
            } else {
                jsvalue::parse(&text).unwrap_or(JsValue::Null)
            };
            Ok((a.status, json))
        })
    }
}

/// `callJson(transport, url, { method, headers, body })`
async fn call_json(
    t: &dyn Transport,
    url: String,
    method: &'static str,
    auth: Vec<(&'static str, String)>,
    body: Option<JsValue>,
) -> Result<JsValue, PErr> {
    let mut headers: Vec<(&'static str, String)> = vec![("accept", "application/json".into())];
    if body.is_some() {
        headers.push(("content-type", "application/json".into()));
    }
    headers.extend(auth);
    let path = url::Url::parse(&url)
        .map(|u| u.path().to_string())
        .unwrap_or_default();
    let (status, json) = t
        .call(Call {
            method,
            url,
            headers,
            body: body.map(|b| b.stringify()),
        })
        .await?;
    if !(200..300).contains(&status) {
        return Err(PErr::Provider(
            format!("{method} {path} answered {status}"),
            status,
            json,
        ));
    }
    Ok(json)
}

fn obj(pairs: Vec<(&str, Option<JsValue>)>) -> JsValue {
    // JSON.stringify leaves out undefined members
    JsValue::Obj(
        pairs
            .into_iter()
            .filter_map(|(k, v)| v.map(|v| (k.to_string(), v)))
            .collect(),
    )
}

const XENDIT_HOST: &str = "https://api.xendit.co";

/// The account of a Xendit object: `metadata.account_id`, else `schedmate-acct-<n>` in `reference_id` / `external_id`.
fn xendit_account(o: Option<&JsValue>) -> f64 {
    let md = g(o, "metadata");
    if truthy(md) {
        let m = num(g(md, "account_id"));
        if m != 0.0 && !m.is_nan() {
            return m;
        }
    }
    let x = or(g(o, "reference_id"), g(o, "external_id"));
    let text = if truthy(x) { string(x) } else { String::new() };
    text.find("schedmate-acct-")
        .and_then(|i| {
            let d: String = text[i + 15..]
                .chars()
                .take_while(char::is_ascii_digit)
                .collect();
            (!d.is_empty()).then(|| js::number_of_str(&d))
        })
        .unwrap_or(0.0)
}

fn xendit_tier(o: Option<&JsValue>) -> Option<JsValue> {
    let m = g(o, "metadata");
    let t = if truthy(m) { g(m, "tier") } else { None };
    Some(if truthy(t) {
        t.cloned().unwrap_or(JsValue::Null)
    } else {
        JsValue::Null
    })
}

/// `Math.round(Number(amount) * 100)`
fn cents(v: Option<&JsValue>) -> Option<JsValue> {
    let x = num(v) * 100.0;
    Some(JsValue::Num(if x.is_finite() {
        (x + 0.5).floor()
    } else {
        x
    }))
}

fn xendit_sub(account: f64, status: &str) -> Sub {
    Sub {
        id: Some(JsValue::Str(format!(
            "xendit-acct-{}",
            js::number_string(account)
        ))),
        tier: Some(JsValue::Null),
        status: Some(s(status)),
        renews: Some(JsValue::Null),
        cancel: false,
        currency: Some(s("IDR")),
    }
}

fn with_id(mut sub: Sub, id: Option<&JsValue>) -> Sub {
    if truthy(id) {
        sub.id = id.cloned();
    }
    sub
}

fn parse_xendit(e: &JsValue) -> Result<Event, ()> {
    if matches!(e, JsValue::Null) {
        return Err(());
    }
    let ev = Some(e);
    if !truthy(g(ev, "event")) {
        let account = xendit_account(ev);
        let st = g(ev, "status");
        let status = if truthy(st) {
            string(st)
        } else {
            String::new()
        }
        .to_uppercase();
        let at = or(or(g(ev, "updated"), g(ev, "paid_at")), g(ev, "created"));
        let base = Event {
            id: Some(JsValue::Str(format!(
                "invoice:{}:{status}",
                string(g(ev, "id"))
            ))),
            kind: Some(JsValue::Str(format!("invoice.{}", status.to_lowercase()))),
            at: owned(at),
            account,
            ..Event::default()
        };
        if account == 0.0 || account.is_nan() {
            return Ok(Event {
                ignored: Some("no account in external_id".into()),
                ..base
            });
        }
        let invoice = |st: &str| Inv {
            id: owned(g(ev, "id")),
            cents: cents(or(g(ev, "paid_amount"), g(ev, "amount"))),
            currency: owned(or(g(ev, "currency"), Some(&s("IDR")))),
            status: Some(s(st)),
            issued: owned(or(or(g(ev, "paid_at"), g(ev, "created")), at)),
            pdf: Some(JsValue::Null),
        };
        return Ok(match status.as_str() {
            "PAID" | "SETTLED" => {
                let paid = or(g(ev, "paid_at"), at);
                let sub = Sub {
                    renews: Some(add_month_iso(paid)?),
                    tier: xendit_tier(ev),
                    ..xendit_sub(account, "active")
                };
                Event {
                    inv: Some(invoice("paid")),
                    sub: Some(sub),
                    ..base
                }
            }
            "EXPIRED" | "FAILED" => Event {
                inv: Some(invoice("failed")),
                ..base
            },
            _ => Event {
                ignored: Some(format!("invoice status {status}")),
                ..base
            },
        });
    }
    let empty = JsValue::Obj(vec![]);
    let d = or(g(ev, "data"), Some(&empty));
    let kind = string(g(ev, "event"));
    let account = xendit_account(d);
    let base = Event {
        id: Some(JsValue::Str(format!(
            "{kind}:{}:{}",
            string(g(d, "id")),
            string(g(ev, "created"))
        ))),
        kind: Some(JsValue::Str(kind.clone())),
        at: owned(or(g(d, "updated"), g(ev, "created"))),
        account,
        ..Event::default()
    };
    if account == 0.0 || account.is_nan() {
        return Ok(Event {
            ignored: Some("no account in reference_id".into()),
            ..base
        });
    }
    let inv = |st: &str, issued: Option<&JsValue>| Inv {
        id: owned(g(d, "id")),
        cents: cents(g(d, "amount")),
        currency: owned(or(g(d, "currency"), Some(&s("IDR")))),
        status: Some(s(st)),
        issued: owned(issued),
        pdf: Some(JsValue::Null),
    };
    let plan_id = g(d, "plan_id");
    Ok(match kind.as_str() {
        "recurring.cycle.succeeded" => {
            let at = or(
                or(g(d, "scheduled_timestamp"), g(d, "updated")),
                g(ev, "created"),
            );
            let sub = Sub {
                renews: Some(add_month_iso(at)?),
                tier: xendit_tier(d),
                ..with_id(xendit_sub(account, "active"), plan_id)
            };
            Event {
                inv: Some(inv("paid", at)),
                sub: Some(sub),
                ..base
            }
        }
        "recurring.cycle.failed" => {
            let issued = or(g(d, "scheduled_timestamp"), base.at.as_ref());
            Event {
                inv: Some(inv("failed", issued)),
                sub: Some(with_id(xendit_sub(account, "past_due"), plan_id)),
                ..base
            }
        }
        "recurring.cycle.retrying" => Event {
            sub: Some(with_id(xendit_sub(account, "past_due"), plan_id)),
            ..base
        },
        "recurring.plan.activated" => {
            let renews = add_month_iso(or(g(d, "scheduled_timestamp"), g(ev, "created")))?;
            Event {
                sub: Some(Sub {
                    renews: Some(renews),
                    ..with_id(xendit_sub(account, "active"), g(d, "id"))
                }),
                ..base
            }
        }
        "recurring.plan.inactivated" => Event {
            sub: Some(with_id(xendit_sub(account, "canceled"), g(d, "id"))),
            ..base
        },
        _ => Event {
            ignored: Some("event type not handled".into()),
            ..base
        },
    })
}

fn parse_paddle(e: &JsValue) -> Result<Event, ()> {
    if matches!(e, JsValue::Null) {
        return Err(());
    }
    let ev = Some(e);
    let empty = JsValue::Obj(vec![]);
    let d = or(g(ev, "data"), Some(&empty));
    let cd = g(d, "custom_data");
    let account = if truthy(cd) {
        num(g(cd, "account_id"))
    } else {
        num(cd)
    };
    let base = Event {
        id: owned(g(ev, "event_id")),
        kind: owned(g(ev, "event_type")),
        at: owned(g(ev, "occurred_at")),
        account,
        ..Event::default()
    };
    let kind = if truthy(g(ev, "event_type")) {
        string(g(ev, "event_type"))
    } else {
        String::new()
    };
    let known = matches!(
        kind.as_str(),
        "subscription.created"
            | "subscription.activated"
            | "subscription.updated"
            | "subscription.canceled"
            | "subscription.past_due"
            | "transaction.completed"
            | "transaction.payment_failed"
    );
    if !known {
        return Ok(Event {
            ignored: Some("event type not handled".into()),
            ..base
        });
    }
    if account == 0.0 || account.is_nan() {
        return Ok(Event {
            ignored: Some("no account_id in custom_data".into()),
            ..base
        });
    }
    if kind.starts_with("transaction.") {
        let det = g(d, "details");
        let tot = if truthy(det) { g(det, "totals") } else { None };
        let total = if truthy(tot) {
            g(tot, "grand_total")
        } else {
            None
        };
        let inv = Inv {
            id: owned(g(d, "id")),
            cents: Some(JsValue::Num(num(total))),
            currency: owned(g(d, "currency_code")),
            status: Some(s(if kind == "transaction.completed" {
                "paid"
            } else {
                "failed"
            })),
            issued: owned(or(
                or(g(d, "billed_at"), g(d, "created_at")),
                g(ev, "occurred_at"),
            )),
            pdf: Some(JsValue::Null),
        };
        return Ok(Event {
            inv: Some(inv),
            ..base
        });
    }
    let status = match g(d, "status").map(JsValue::string).as_deref() {
        Some("active" | "trialing") => "active",
        Some("past_due") => "past_due",
        Some("paused" | "canceled") => "canceled",
        _ => match kind.as_str() {
            "subscription.canceled" => "canceled",
            "subscription.past_due" => "past_due",
            _ => return Err(()),
        },
    };
    let sc = g(d, "scheduled_change");
    let cancel = truthy(sc) && g(sc, "action").is_some_and(|a| a.is_str("cancel"));
    let tier = if truthy(cd) { g(cd, "tier") } else { None };
    let renews = if status == "canceled" {
        JsValue::Null
    } else {
        let eff = if cancel { g(sc, "effective_at") } else { None };
        or(or(eff, g(d, "next_billed_at")), None)
            .filter(|v| v.truthy())
            .cloned()
            .unwrap_or(JsValue::Null)
    };
    let sub = Sub {
        id: owned(g(d, "id")),
        tier: Some(if truthy(tier) {
            tier.cloned().unwrap_or(JsValue::Null)
        } else {
            s("pro")
        }),
        status: Some(s(status)),
        currency: Some(if truthy(g(d, "currency_code")) {
            g(d, "currency_code").cloned().unwrap_or(JsValue::Null)
        } else {
            JsValue::Null
        }),
        renews: Some(renews),
        cancel,
    };
    Ok(Event {
        sub: Some(sub),
        ..base
    })
}

fn parse_sandbox(e: &JsValue) -> Result<Event, ()> {
    if matches!(e, JsValue::Null) {
        return Err(());
    }
    let ev = Some(e);
    let empty = JsValue::Obj(vec![]);
    let d = or(g(ev, "data"), Some(&empty));
    let sub = g(d, "subscription").filter(|v| v.truthy()).map(|x| {
        let x = Some(x);
        Sub {
            id: owned(g(x, "id")),
            tier: owned(g(x, "plan")),
            status: owned(g(x, "status")),
            renews: Some(
                or(g(x, "next_billed_at"), None)
                    .filter(|v| v.truthy())
                    .cloned()
                    .unwrap_or(JsValue::Null),
            ),
            cancel: truthy(g(x, "cancel_at_period_end")),
            currency: None,
        }
    });
    let inv = g(d, "invoice").filter(|v| v.truthy()).map(|x| {
        let x = Some(x);
        Inv {
            id: owned(g(x, "id")),
            cents: owned(g(x, "amount_cents")),
            currency: owned(g(x, "currency")),
            status: owned(g(x, "status")),
            issued: owned(g(x, "issued_at")),
            pdf: Some(
                g(x, "pdf_url")
                    .filter(|v| v.truthy())
                    .cloned()
                    .unwrap_or(JsValue::Null),
            ),
        }
    });
    Ok(Event {
        id: owned(g(ev, "event_id")),
        kind: owned(g(ev, "event_type")),
        at: owned(g(ev, "occurred_at")),
        account: num(g(d, "account_id")),
        ignored: None,
        sub,
        inv,
    })
}

/// `parseSignatureHeader(header)`: `{ ts, h1: [...] }`.
fn paddle_header(header: &str) -> (Option<String>, Vec<String>) {
    let (mut ts, mut h1) = (None, Vec::new());
    for part in header.split(';') {
        let Some((k, v)) = part.split_once('=') else {
            continue;
        };
        let (k, v) = (js::trim(k), js::trim(v).to_string());
        if k == "ts" {
            ts = Some(v);
        } else if k == "h1" {
            h1.push(v);
        }
    }
    (ts, h1)
}

impl Provider {
    /// `buildProvider(name, env)`; `Err` is the plain Error Node throws (500).
    pub(crate) fn build(name: &str) -> Result<Provider, Fail> {
        let v = |k: &str| env(k).unwrap_or_default();
        match name {
            "xendit" => Ok(Provider::Xendit {
                secret_key: v("XENDIT_SECRET_KEY"),
                token: v("XENDIT_WEBHOOK_TOKEN"),
                invoice_flow: v("XENDIT_FLOW") == "invoice",
            }),
            "paddle" => {
                let penv = env("PADDLE_ENV")
                    .filter(|x| !x.is_empty())
                    .unwrap_or_else(|| "sandbox".into())
                    .to_lowercase();
                if penv != "sandbox" && penv != "production" {
                    return Err(Fail::Internal(
                        "Error: PADDLE_ENV must be sandbox or production".into(),
                    ));
                }
                Ok(Provider::Paddle {
                    api_key: v("PADDLE_API_KEY"),
                    secret: v("PADDLE_WEBHOOK_SECRET"),
                    production: penv == "production",
                    price_pro: v("PADDLE_PRICE_ID_PRO"),
                    price_plus: v("PADDLE_PRICE_ID_PLUS"),
                })
            }
            "sandbox" if has("BILLING_SANDBOX_SECRET") => Ok(Provider::Sandbox {
                secret: v("BILLING_SANDBOX_SECRET"),
            }),
            "sandbox" => Err(Fail::Internal(
                "Error: sandbox webhooks need BILLING_SANDBOX_SECRET".into(),
            )),
            _ => Err(Fail::Internal(format!(
                "Error: unknown billing provider {name}"
            ))),
        }
    }

    fn name(&self) -> &'static str {
        match self {
            Provider::Sandbox { .. } => "sandbox",
            Provider::Xendit { .. } => "xendit",
            Provider::Paddle { .. } => "paddle",
        }
    }

    fn mode(&self) -> &'static str {
        match self {
            Provider::Sandbox { .. } => "sandbox",
            Provider::Xendit { secret_key, .. } if secret_key.starts_with("xnd_production_") => {
                "live"
            }
            Provider::Paddle {
                production: true, ..
            } => "live",
            _ => "test",
        }
    }

    /// The header that carries the webhook proof.
    fn signature_header(&self) -> &'static str {
        match self {
            Provider::Sandbox { .. } => "x-sandbox-signature",
            Provider::Xendit { .. } => "x-callback-token",
            Provider::Paddle { .. } => "paddle-signature",
        }
    }

    /// `verify(raw, header)`; `now_ms` for Paddle's 300 s window.
    pub(crate) fn verify(&self, raw: &str, header: Option<&str>, now_ms: i64) -> bool {
        match self {
            Provider::Sandbox { secret } => ct_eq(
                hmac_hex(secret.as_bytes(), raw.as_bytes()).as_bytes(),
                header.unwrap_or("").as_bytes(),
            ),
            Provider::Xendit { token, .. } => {
                header.is_some_and(|h| !h.is_empty() && safe_equal(h, token))
            }
            Provider::Paddle { secret, .. } => {
                let (ts, h1) = paddle_header(header.unwrap_or(""));
                let Some(ts) =
                    ts.filter(|t| !t.is_empty() && t.bytes().all(|b| b.is_ascii_digit()))
                else {
                    return false;
                };
                if h1.is_empty() || (now_ms as f64 / 1000.0 - js::number_of_str(&ts)).abs() > 300.0
                {
                    return false;
                }
                let want = hmac_hex(secret.as_bytes(), format!("{ts}:{raw}").as_bytes());
                h1.iter().fold(false, |hit, h| safe_equal(&want, h) | hit)
            }
        }
    }

    /// `parse(raw)`; `Err` where Node's parse throws (the webhook answers 400 bad payload).
    pub(crate) fn parse(&self, raw: &str) -> Result<Event, ()> {
        let e = jsvalue::parse(raw).map_err(|_| ())?;
        match self {
            Provider::Sandbox { .. } => parse_sandbox(&e),
            Provider::Xendit { .. } => parse_xendit(&e),
            Provider::Paddle { .. } => parse_paddle(&e),
        }
    }

    fn paddle_host(production: bool) -> &'static str {
        if production {
            "https://api.paddle.com"
        } else {
            "https://sandbox-api.paddle.com"
        }
    }

    fn auth(&self) -> Result<Vec<(&'static str, String)>, PErr> {
        match self {
            Provider::Xendit { secret_key, .. } if !secret_key.is_empty() => Ok(vec![(
                "authorization",
                format!("Basic {}", base64(format!("{secret_key}:").as_bytes())),
            )]),
            Provider::Xendit { .. } => Err(perr("XENDIT_SECRET_KEY is not set")),
            Provider::Paddle { api_key, .. } if !api_key.is_empty() => Ok(vec![
                ("authorization", format!("Bearer {api_key}")),
                ("paddle-version", "1".into()),
            ]),
            Provider::Paddle { .. } => Err(perr("PADDLE_API_KEY is not set")),
            Provider::Sandbox { .. } => Err(perr("sandbox has no API")),
        }
    }

    /// `checkout({ accountId, email, tier, price, returnUrl, termsVersion })` -> (checkoutUrl, providerRef).
    #[allow(
        clippy::too_many_arguments,
        reason = "the members of Node's checkout argument"
    )]
    pub(crate) async fn checkout(
        &self,
        t: &dyn Transport,
        account: f64,
        email: &str,
        tier: &JsValue,
        amount: i64,
        return_url: Option<&str>,
        terms: Option<&JsValue>,
        now_ms: i64,
    ) -> Result<(JsValue, JsValue), PErr> {
        let acct = js::number_string(account);
        let mut meta = vec![
            ("account_id", Some(JsValue::Str(acct.clone()))),
            ("tier", Some(tier.clone())),
        ];
        if truthy(terms) {
            meta.push(("terms_version", Some(JsValue::Str(string(terms)))));
        }
        let meta = obj(meta);
        match self {
            Provider::Xendit { invoice_flow, .. } => {
                let r#ref = format!("schedmate-acct-{acct}-{now_ms}");
                let back = |w: &str| {
                    return_url.map(|u| {
                        JsValue::Str(format!(
                            "{u}{}checkout={w}",
                            if u.contains('?') { '&' } else { '?' }
                        ))
                    })
                };
                let tier_s = tier.string();
                if *invoice_flow {
                    let body = obj(vec![
                        ("external_id", Some(JsValue::Str(r#ref.clone()))),
                        ("amount", Some(JsValue::Num(amount as f64))),
                        ("currency", Some(s("IDR"))),
                        ("payer_email", Some(s(email))),
                        (
                            "description",
                            Some(JsValue::Str(format!("Solvarium {tier_s}, 1 month"))),
                        ),
                        ("success_redirect_url", back("ok")),
                        ("failure_redirect_url", back("failed")),
                        ("invoice_duration", Some(JsValue::Num(86_400.0))),
                        ("metadata", Some(meta)),
                    ]);
                    let auth = self.auth()?;
                    let r = call_json(
                        t,
                        format!("{XENDIT_HOST}/v2/invoices"),
                        "POST",
                        auth,
                        Some(body),
                    )
                    .await?;
                    if !truthy(r.get("id")) || !truthy(r.get("invoice_url")) {
                        return Err(perr("Xendit answered without an invoice URL"));
                    }
                    return Ok((
                        r.get("invoice_url").cloned().unwrap_or(JsValue::Null),
                        r.get("id").cloned().unwrap_or(JsValue::Null),
                    ));
                }
                let given = email.split('@').next().unwrap_or("");
                let given = if email.is_empty() { "Solvarium" } else { given };
                let body = obj(vec![
                    (
                        "reference_id",
                        Some(JsValue::Str(format!("{}-cust", r#ref))),
                    ),
                    ("type", Some(s("INDIVIDUAL"))),
                    ("email", Some(s(email))),
                    (
                        "individual_detail",
                        Some(obj(vec![("given_names", Some(s(given)))])),
                    ),
                ]);
                let auth = self.auth()?;
                let cust = call_json(
                    t,
                    format!("{XENDIT_HOST}/customers"),
                    "POST",
                    auth,
                    Some(body),
                )
                .await?;
                if !truthy(cust.get("id")) {
                    return Err(perr("Xendit answered without a customer"));
                }
                let body = obj(vec![
                    ("reference_id", Some(JsValue::Str(r#ref.clone()))),
                    ("customer_id", cust.get("id").cloned()),
                    ("recurring_action", Some(s("PAYMENT"))),
                    ("currency", Some(s("IDR"))),
                    ("amount", Some(JsValue::Num(amount as f64))),
                    (
                        "schedule",
                        Some(obj(vec![
                            (
                                "reference_id",
                                Some(JsValue::Str(format!("{}-sched", r#ref))),
                            ),
                            ("interval", Some(s("MONTH"))),
                            ("interval_count", Some(JsValue::Num(1.0))),
                        ])),
                    ),
                    ("immediate_action_type", Some(s("FULL_AMOUNT"))),
                    ("failed_cycle_action", Some(s("STOP"))),
                    (
                        "description",
                        Some(JsValue::Str(format!("Solvarium {tier_s}, monthly"))),
                    ),
                    ("success_return_url", back("ok")),
                    ("failure_return_url", back("failed")),
                    ("metadata", Some(meta)),
                ]);
                let auth = self.auth()?;
                let plan = call_json(
                    t,
                    format!("{XENDIT_HOST}/recurring/plans"),
                    "POST",
                    auth,
                    Some(body),
                )
                .await?;
                let actions = plan.get("actions");
                let url = match actions {
                    _ if !plan.truthy() => None,
                    Some(JsValue::Arr(list)) => {
                        let mut hit = None;
                        for a in list {
                            if matches!(a, JsValue::Null) {
                                return Err(PErr::Other(Fail::Internal(
                                    "TypeError: Cannot read properties of null (reading 'action')"
                                        .into(),
                                )));
                            }
                            if a.get("action").is_some_and(|x| x.is_str("AUTH")) {
                                hit = Some(a);
                                break;
                            }
                        }
                        let pick = hit.or_else(|| list.first().filter(|a| a.truthy()));
                        pick.and_then(|a| a.get("url")).cloned()
                    }
                    Some(a) if a.truthy() => {
                        return Err(PErr::Other(Fail::Internal(
                            "TypeError: plan.actions.find is not a function".into(),
                        )));
                    }
                    _ => None,
                };
                if !plan.truthy() || !truthy(plan.get("id")) || !truthy(url.as_ref()) {
                    return Err(perr("Xendit answered without a plan authorisation URL"));
                }
                Ok((
                    url.unwrap_or(JsValue::Null),
                    plan.get("id").cloned().unwrap_or(JsValue::Null),
                ))
            }
            Provider::Paddle {
                production,
                price_pro,
                price_plus,
                ..
            } => {
                let plus = tier.is_str("plus");
                let price_id = if plus { price_plus } else { price_pro };
                if price_id.is_empty() {
                    return Err(perr(if plus {
                        "PADDLE_PRICE_ID_PLUS is not set"
                    } else {
                        "PADDLE_PRICE_ID_PRO is not set"
                    }));
                }
                let auth = self.auth()?;
                let body = obj(vec![
                    (
                        "items",
                        Some(JsValue::Arr(vec![obj(vec![
                            ("price_id", Some(s(price_id))),
                            ("quantity", Some(JsValue::Num(1.0))),
                        ])])),
                    ),
                    ("collection_mode", Some(s("automatic"))),
                    ("custom_data", Some(meta)),
                ]);
                let r = call_json(
                    t,
                    format!("{}/transactions", Self::paddle_host(*production)),
                    "POST",
                    auth,
                    Some(body),
                )
                .await?;
                let data = r.get("data").filter(|d| d.truthy());
                if !truthy(g(data, "id")) {
                    return Err(perr("Paddle answered without a transaction"));
                }
                let co = g(data, "checkout");
                let url = if truthy(co) { g(co, "url") } else { None };
                if !truthy(url) {
                    return Err(perr(
                        "Paddle answered without a checkout URL: set a default payment link in the Paddle dashboard",
                    ));
                }
                Ok((
                    url.cloned().unwrap_or(JsValue::Null),
                    g(data, "id").cloned().unwrap_or(JsValue::Null),
                ))
            }
            Provider::Sandbox { .. } => Err(perr("sandbox has no checkout")),
        }
    }

    /// `cancel({ subscriptionId })` / `resume({ subscriptionId })`
    pub(crate) async fn set_cancel(
        &self,
        t: &dyn Transport,
        cancel: bool,
        sub_id: &str,
    ) -> Result<(), PErr> {
        let id = encode_uri_component(sub_id);
        match (self, cancel) {
            (Provider::Xendit { .. }, true) => {
                let auth = self.auth()?;
                call_json(
                    t,
                    format!("{XENDIT_HOST}/recurring/plans/{id}/deactivate"),
                    "POST",
                    auth,
                    Some(JsValue::Obj(vec![])),
                )
                .await?;
            }
            (Provider::Xendit { .. }, false) => return Err(perr("resume_not_supported")),
            (Provider::Paddle { production, .. }, true) => {
                let auth = self.auth()?;
                let body = obj(vec![("effective_from", Some(s("next_billing_period")))]);
                call_json(
                    t,
                    format!(
                        "{}/subscriptions/{id}/cancel",
                        Self::paddle_host(*production)
                    ),
                    "POST",
                    auth,
                    Some(body),
                )
                .await?;
            }
            (Provider::Paddle { production, .. }, false) => {
                let auth = self.auth()?;
                let body = obj(vec![("scheduled_change", Some(JsValue::Null))]);
                call_json(
                    t,
                    format!("{}/subscriptions/{id}", Self::paddle_host(*production)),
                    "PATCH",
                    auth,
                    Some(body),
                )
                .await?;
            }
            (Provider::Sandbox { .. }, _) => {}
        }
        Ok(())
    }
}

// ---- the webhook (handleWebhook)

/// `handleWebhook(db, provider, raw, signature)` -> (status, result).
pub(crate) async fn handle_webhook(
    app: &App,
    p: &Provider,
    raw: &str,
    signature: Option<&str>,
    now_ms: i64,
) -> Result<(u16, &'static str), Fail> {
    if !p.verify(raw, signature, now_ms) {
        return Ok((401, "bad signature"));
    }
    let Ok(e) = p.parse(raw) else {
        return Ok((400, "bad payload"));
    };
    if e.ignored.is_some() {
        return Ok((200, "ignored"));
    }
    if !truthy(e.id.as_ref())
        || !truthy(e.kind.as_ref())
        || !truthy(e.at.as_ref())
        || e.account == 0.0
        || e.account.is_nan()
    {
        return Ok((400, "bad payload"));
    }
    let name = p.name();
    app.db
        .tx(move |t| apply_event(t, &e, name, now_ms))
        .await
        .map_err(Fail::from)
}

fn apply_event(t: &Tx<'_>, e: &Event, name: &str, now_ms: i64) -> Result<(u16, &'static str), E> {
    let acct = SqlValue::number(e.account);
    t.lock_account(e.account as i64)?;
    let fresh = t.get(
        "INSERT INTO webhook_events (id, type, occurred_at, received_at) VALUES (?, ?, ?, ?) ON CONFLICT (id) DO NOTHING RETURNING id",
        &[bind(e.id.as_ref())?, bind(e.kind.as_ref())?, bind(e.at.as_ref())?, SqlValue::Text(migrate::iso_from_ms(now_ms))],
    )?;
    if fresh.is_none() {
        return Ok((200, "duplicate"));
    }
    if let Some(i) = &e.inv {
        t.run(
            "INSERT INTO invoices (id, account_id, amount_cents, currency, status, issued_at, pdf_url) VALUES (?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT (id) DO UPDATE SET status = excluded.status, pdf_url = coalesce(excluded.pdf_url, invoices.pdf_url)",
            &[bind(i.id.as_ref())?, acct.clone(), bind(i.cents.as_ref())?, bind(i.currency.as_ref())?, bind(i.status.as_ref())?, bind(i.issued.as_ref())?, bind(i.pdf.as_ref())?],
        )?;
        t.run(
            "UPDATE invoices SET provider = ? WHERE id = ?",
            &[SqlValue::Text(name.into()), bind(i.id.as_ref())?],
        )?;
    }
    let Some(sub) = &e.sub else {
        return Ok((200, "applied"));
    };
    let cur = t.get(
        "SELECT last_event_at, tier FROM subscriptions WHERE account_id = ?",
        std::slice::from_ref(&acct),
    )?;
    if let Some(c) = &cur
        && jsvalue::date_parse(&c.text("last_event_at"))
            > jsvalue::date_parse(&string(e.at.as_ref()))
    {
        return Ok((200, "stale"));
    }
    let stored = cur
        .as_ref()
        .filter(|c| c.truthy("tier"))
        .map(|c| JsValue::sql(c.get("tier").unwrap_or(&SqlValue::Null)));
    let tier = if truthy(sub.tier.as_ref()) {
        sub.tier.clone()
    } else {
        stored
    }
    .unwrap_or_else(|| s("pro"));
    t.run(
        "INSERT INTO subscriptions (account_id, provider, provider_sub_id, tier, status, renews_at, cancel_at_period_end, last_event_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (account_id) DO UPDATE SET provider_sub_id = excluded.provider_sub_id, tier = excluded.tier, status = excluded.status,
        renews_at = excluded.renews_at, cancel_at_period_end = excluded.cancel_at_period_end, last_event_at = excluded.last_event_at",
        &[
            acct.clone(),
            SqlValue::Text(name.into()),
            bind(sub.id.as_ref())?,
            bind(Some(&tier))?,
            bind(sub.status.as_ref())?,
            bind(sub.renews.as_ref())?,
            SqlValue::Integer(i64::from(sub.cancel)),
            bind(e.at.as_ref())?,
        ],
    )?;
    if truthy(sub.currency.as_ref()) {
        t.run(
            "UPDATE subscriptions SET currency = ? WHERE account_id = ?",
            &[bind(sub.currency.as_ref())?, acct.clone()],
        )?;
    }
    let canceled = sub.status.as_ref().is_some_and(|x| x.is_str("canceled"));
    let new_tier = if canceled {
        "free".to_string()
    } else {
        tier.string()
    };
    let had = t.get(
        "SELECT plan_tier FROM accounts WHERE id = ?",
        std::slice::from_ref(&acct),
    )?;
    if had.is_some_and(|h| h.text("plan_tier") != new_tier) {
        plans::apply_plan(
            t,
            e.account as i64,
            &format!("billing:{name}"),
            &new_tier,
            now_ms,
        )?;
    }
    Ok((200, "applied"))
}

// ---- the routes (billing/routes.mjs)

/// `member(user, org, owner)`: 404 for an outsider, 403 for a non-owner when the action changes billing.
async fn member(app: &App, user: &User, org: &str, owner: bool) -> Result<f64, Fail> {
    let (u, o) = (user.id.clone(), crate::auth::num(org));
    let role = app
        .db
        .call(move |t| crate::auth::Auth::role_in(t, &u, &o))
        .await?;
    match role.as_deref() {
        None => Err(http(404, "Not found.")),
        Some(r) if owner && r != "owner" => Err(http(403, "Only an owner can change billing.")),
        Some(_) => Ok(js::number_of_str(org)),
    }
}

/// `{ ...billingSummary(db, a), ...billingDetails(db, a) }`
async fn summary(app: &App, account: f64) -> Result<String, Fail> {
    app.db
        .call(move |t| {
            let a = [SqlValue::number(account)];
            let acc = t.get("SELECT plan_tier FROM accounts WHERE id = ?", &a)?;
            let sub = t.get("SELECT tier, status, renews_at, cancel_at_period_end FROM subscriptions WHERE account_id = ?", &a)?;
            let invoices = t.all("SELECT id, amount_cents, currency, status, issued_at, pdf_url FROM invoices WHERE account_id = ? ORDER BY issued_at DESC", &a)?;
            let det = t.get("SELECT provider, currency FROM subscriptions WHERE account_id = ?", &a)?;
            let inv = t.all("SELECT id, provider FROM invoices WHERE account_id = ?", &a)?;
            let subscription = match &sub {
                Some(r) => {
                    let mut o = match JsValue::row(r) {
                        JsValue::Obj(p) => p,
                        _ => vec![],
                    };
                    JsValue::set(&mut o, "cancel_at_period_end".into(), JsValue::Bool(r.truthy("cancel_at_period_end")));
                    JsValue::Obj(o)
                }
                None => JsValue::Null,
            };
            let mut providers: Obj = vec![];
            for r in &inv {
                let id = JsValue::sql(r.get("id").unwrap_or(&SqlValue::Null)).string();
                let p = if r.truthy("provider") { JsValue::sql(r.get("provider").unwrap_or(&SqlValue::Null)) } else { s("sandbox") };
                JsValue::set(&mut providers, id, p);
            }
            let col = |r: &Option<crate::db::Row>, k: &str| r.as_ref().map_or(JsValue::Null, |r| JsValue::sql(r.get(k).unwrap_or(&SqlValue::Null)));
            let currency = match &det {
                Some(r) if r.truthy("currency") => col(&det, "currency"),
                Some(_) => s("USD"),
                None => JsValue::Null,
            };
            let out = JsValue::Obj(vec![
                ("tier".into(), col(&acc, "plan_tier")),
                ("subscription".into(), subscription),
                ("invoices".into(), JsValue::Arr(invoices.iter().map(JsValue::row).collect())),
                ("provider".into(), col(&det, "provider")),
                ("currency".into(), currency),
                ("invoiceProviders".into(), JsValue::Obj(providers)),
            ]);
            Ok::<_, DbError>(out.stringify())
        })
        .await
        .map_err(plans::dbf)
}

fn quote(country: Option<&str>) -> String {
    let c = country.unwrap_or("");
    let provider = provider_name_for(c);
    let currency = currency_for(provider, c);
    let amount = price_for("pro", currency).unwrap_or(0);
    let norm = norm_country(c);
    JsValue::Obj(vec![
        (
            "country".into(),
            if norm.is_empty() {
                JsValue::Null
            } else {
                JsValue::Str(norm)
            },
        ),
        ("provider".into(), s(provider)),
        ("currency".into(), s(currency)),
        ("amountCents".into(), JsValue::Num((amount * 100) as f64)),
        ("draft".into(), JsValue::Bool(false)),
    ])
    .stringify()
}

/// The JS body (`req.rawBody` parsed with key order), `{}` when there was none.
fn js_body(ctx: &Ctx) -> Result<JsValue, Fail> {
    if ctx.raw_body.is_empty() {
        return Ok(JsValue::Obj(vec![]));
    }
    jsvalue::parse(&ctx.raw_body).map_err(|_| http(400, "Body must be JSON."))
}

fn prop<'a>(b: &'a JsValue, k: &str) -> Result<Option<&'a JsValue>, Fail> {
    b.prop(k).map_err(Fail::Internal)
}

/// `/^[^@\s]+@[^@\s]+$/`
fn billing_email(e: &str) -> bool {
    match e.split_once('@') {
        Some((a, b)) => {
            !a.is_empty() && !b.is_empty() && !b.contains('@') && !e.chars().any(js::is_space)
        }
        None => false,
    }
}

fn provider_error(what: &str, m: &str, status: u16, body: &JsValue) -> Fail {
    eprintln!("billing {what}: {m} {status} {}", body.stringify());
    plans::extra(
        502,
        "The payment provider did not answer. Try again.",
        vec![("code".into(), "\"provider_error\"".into())],
    )
}

async fn checkout(
    app: &App,
    t: &dyn Transport,
    user: &User,
    org: &str,
    ctx: &Ctx,
) -> Result<String, Fail> {
    let account = member(app, user, org, true).await?;
    let b = js_body(ctx)?;
    let email_v = prop(&b, "email")?;
    let email = if truthy(email_v) {
        string(email_v)
    } else {
        user.email.clone()
    };
    let email = js::trim(&email).to_string();
    if !billing_email(&email) {
        return Err(http(400, "A billing email is required."));
    }
    let terms = prop(&b, "termsVersion")?;
    if !truthy(terms) {
        return Err(plans::extra(
            400,
            "Accept the current terms first.",
            vec![("code".into(), "\"terms_not_accepted\"".into())],
        ));
    }
    let country = prop(&b, "country")?;
    let country = if truthy(country) {
        string(country)
    } else {
        String::new()
    };
    let tier = prop(&b, "tier")?
        .filter(|v| v.truthy())
        .cloned()
        .unwrap_or_else(|| s("pro"));
    let name = provider_name_for(&country);
    let currency = currency_for(name, &country);
    let Some(amount) = price_for(&tier.string(), currency) else {
        return Err(plans::extra(
            400,
            "That plan is not on sale.",
            vec![("code".into(), "\"not_buyable\"".into())],
        ));
    };
    let out = |mode: &str, url: JsValue, r: JsValue| {
        JsValue::Obj(vec![
            ("provider".into(), s(name)),
            ("mode".into(), s(mode)),
            ("currency".into(), s(currency)),
            ("amountCents".into(), JsValue::Num((amount * 100) as f64)),
            ("draft".into(), JsValue::Bool(false)),
            ("checkoutUrl".into(), url),
            ("providerRef".into(), r),
        ])
        .stringify()
    };
    if name == "sandbox" {
        if crate::routes::chat::sandbox_enabled() {
            let tier_s = tier.string();
            let url = crate::routes::chat::sandbox_plan_order(
                app,
                user,
                account as i64,
                &tier_s,
                amount * 100,
                currency,
            )
            .await?;
            return Ok(out("sandbox", s(&url), JsValue::Null));
        }
        return Ok(out("sandbox", JsValue::Null, JsValue::Null));
    }
    let p = Provider::build(name)?;
    let u = app.config.app_url.as_str();
    let ret = (!u.is_empty()).then(|| format!("{}/", u.strip_suffix('/').unwrap_or(u)));
    match p
        .checkout(
            t,
            account,
            &email,
            &tier,
            amount,
            ret.as_deref(),
            terms,
            migrate::now_ms(),
        )
        .await
    {
        Ok((url, r)) => Ok(out(p.mode(), url, r)),
        Err(PErr::Provider(m, status, body)) => Err(provider_error("checkout", &m, status, &body)),
        Err(PErr::Other(f)) => Err(f),
    }
}

async fn set_cancel(
    app: &App,
    t: &dyn Transport,
    user: &User,
    org: &str,
    cancel: bool,
) -> Result<String, Fail> {
    let account = member(app, user, org, true).await?;
    let a = vec![SqlValue::number(account)];
    let sub = app
        .db
        .get(
            "SELECT provider, provider_sub_id, status FROM subscriptions WHERE account_id = ?",
            a.clone(),
        )
        .await
        .map_err(plans::dbf)?;
    let Some(sub) =
        sub.filter(|r| !matches!(r.get("status"), Some(SqlValue::Text(x)) if x == "canceled"))
    else {
        return Err(http(404, "No subscription to change."));
    };
    let provider = sub.text("provider");
    if !matches!(sub.get("provider"), Some(SqlValue::Text(x)) if x == "sandbox") {
        let what = if cancel { "cancel:" } else { "resume:" };
        let r = if configured(&provider) {
            let p = Provider::build(&provider)?;
            let id = JsValue::sql(sub.get("provider_sub_id").unwrap_or(&SqlValue::Null)).string();
            p.set_cancel(t, cancel, &id).await
        } else {
            Err(perr("provider_unconfigured"))
        };
        match r {
            Ok(()) => {}
            Err(PErr::Provider(m, _, _)) if m == "resume_not_supported" => {
                return Err(plans::extra(
                    400,
                    "This plan cannot be resumed. Start a new checkout.",
                    vec![("code".into(), "\"resume_not_supported\"".into())],
                ));
            }
            Err(PErr::Provider(m, status, _)) => {
                eprintln!("billing {what} {m} {status}");
                return Err(plans::extra(
                    502,
                    "The payment provider did not answer. Try again.",
                    vec![("code".into(), "\"provider_error\"".into())],
                ));
            }
            Err(PErr::Other(f)) => return Err(f),
        }
    }
    app.db
        .run(
            "UPDATE subscriptions SET cancel_at_period_end = ? WHERE account_id = ?",
            vec![
                SqlValue::Integer(i64::from(cancel)),
                SqlValue::number(account),
            ],
        )
        .await
        .map_err(plans::dbf)?;
    summary(app, account).await
}

/// `isCreditCallback(raw)`: a chat credit-pack order on the Xendit callback URL.
fn is_credit_callback(raw: &str) -> bool {
    jsvalue::parse(raw)
        .ok()
        .filter(JsValue::truthy)
        .is_some_and(|j| {
            let x = j.get("external_id");
            truthy(x) && string(x).starts_with("solv-credits-")
        })
}

/// Applies a signed sandbox plan activation webhook (called by `routes/chat.rs` `apply_order`).
pub(crate) async fn apply_sandbox_plan_webhook(
    app: &App,
    secret: &str,
    raw: &str,
    now_ms: i64,
) -> Result<(u16, &'static str), Fail> {
    let p = Provider::Sandbox {
        secret: secret.to_string(),
    };
    let sig = hmac_hex(secret.as_bytes(), raw.as_bytes());
    handle_webhook(app, &p, raw, Some(&sig), now_ms).await
}

async fn webhook(app: &App, ctx: &Ctx, name: &str) -> Result<String, Fail> {
    if !configured(name) {
        return Err(http(404, "Not found."));
    }
    let raw = ctx.raw_body.as_str();
    if name == "xendit" && is_credit_callback(raw) {
        let sig = js::node_header(&ctx.headers, "x-callback-token");
        let (status, result) =
            crate::routes::chat::credit_callback(app, raw, sig.as_deref()).await?;
        let r = JsValue::Str(result.into()).stringify();
        if status != 200 {
            return Err(plans::extra(status, result, vec![("result".into(), r)]));
        }
        return Ok(format!("{{\"result\":{r}}}"));
    }
    let p = Provider::build(name)?;
    let sig = js::node_header(&ctx.headers, p.signature_header());
    let (status, result) = handle_webhook(app, &p, raw, sig.as_deref(), migrate::now_ms()).await?;
    let r = JsValue::Str(result.into()).stringify();
    if status != 200 {
        return Err(plans::extra(status, result, vec![("result".into(), r)]));
    }
    Ok(format!("{{\"result\":{r}}}"))
}

/// The billing routes; `m` holds the pattern's capture groups.
pub(crate) async fn answer(
    app: &App,
    port: crate::routes::Port,
    ctx: &Ctx,
    m: &[String],
) -> Result<Reply, Fail> {
    use crate::routes::Port;
    let g = |i: usize| m.get(i).map_or("", String::as_str);
    let user = || {
        ctx.user
            .as_ref()
            .ok_or_else(|| Fail::Internal("signed-in route without a user".into()))
    };
    let t = &Net;
    let body = match port {
        Port::BillingQuote => {
            member(app, user()?, g(1), false).await?;
            quote(
                ctx.query
                    .iter()
                    .find(|(k, _)| k == "country")
                    .map(|(_, v)| v.as_str()),
            )
        }
        Port::BillingGet => {
            let a = member(app, user()?, g(1), false).await?;
            summary(app, a).await?
        }
        Port::BillingCheckout => checkout(app, t, user()?, g(1), ctx).await?,
        Port::BillingCancel => set_cancel(app, t, user()?, g(1), true).await?,
        Port::BillingResume => set_cancel(app, t, user()?, g(1), false).await?,
        Port::BillingWebhook => webhook(app, ctx, g(1)).await?,
        _ => return Err(Fail::Internal("not a billing route".into())),
    };
    Ok(Reply {
        status: 200,
        body: Some(body),
        headers: vec![],
    })
}

#[cfg(test)]
#[allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::panic,
    clippy::indexing_slicing,
    reason = "test helpers fail the test"
)]
mod tests {
    use super::*;
    use std::sync::Mutex;

    /// A transport that records each call and answers from a queue (Node's tests pass the same kind of recorder).
    struct Rec(Mutex<Vec<Call>>, Mutex<Vec<(u16, JsValue)>>);

    impl Rec {
        fn new(answers: &[(u16, &str)]) -> Rec {
            Rec(
                Mutex::new(vec![]),
                Mutex::new(
                    answers
                        .iter()
                        .rev()
                        .map(|(s, j)| (*s, jsvalue::parse(j).unwrap()))
                        .collect(),
                ),
            )
        }
        fn calls(&self) -> Vec<(String, String, String, String)> {
            self.0
                .lock()
                .unwrap()
                .iter()
                .map(|c| {
                    (
                        c.method.to_string(),
                        c.url.clone(),
                        c.headers
                            .iter()
                            .map(|(k, v)| format!("{k}: {v}"))
                            .collect::<Vec<_>>()
                            .join(" | "),
                        c.body.clone().unwrap_or_default(),
                    )
                })
                .collect()
        }
    }

    impl Transport for Rec {
        fn call(&self, c: Call) -> Sent<'_> {
            self.0.lock().unwrap().push(c);
            let a = self.1.lock().unwrap().pop().unwrap();
            Box::pin(async move { Ok(a) })
        }
    }

    const NOW: i64 = 1_795_824_000_000;
    const XH: &str = "accept: application/json | content-type: application/json | authorization: Basic eG5kX2RldmVsb3BtZW50X2s6";
    const PH: &str = "accept: application/json | content-type: application/json | authorization: Bearer pk | paddle-version: 1";

    fn xendit(key: &str, invoice_flow: bool) -> Provider {
        Provider::Xendit {
            secret_key: key.into(),
            token: "t".into(),
            invoice_flow,
        }
    }

    // Expected wire requests: Node's xenditProvider / paddleProvider with a recording transport and now() = NOW
    // (server/billing/xendit.mjs, paddle.mjs; captured 2026-11-29).
    #[tokio::test]
    async fn xendit_recurring_checkout_like_node() {
        let t = Rec::new(&[
            (200, r#"{"id":"cust_1"}"#),
            (
                200,
                r#"{"id":"repl_1","actions":[{"action":"X","url":"u0"},{"action":"AUTH","url":"https://pay/auth"}]}"#,
            ),
        ]);
        let out = xendit("xnd_development_k", false)
            .checkout(
                &t,
                7.0,
                "a.b@c.test",
                &s("pro"),
                399_000,
                Some("http://app/"),
                Some(&s("v2")),
                NOW,
            )
            .await;
        let (url, r) = out.map_err(|e| format!("{e:?}")).unwrap();
        assert_eq!((url, r), (s("https://pay/auth"), s("repl_1")));
        let c = t.calls();
        assert_eq!(c[0], ("POST".into(), "https://api.xendit.co/customers".into(), XH.into(),
            r#"{"reference_id":"schedmate-acct-7-1795824000000-cust","type":"INDIVIDUAL","email":"a.b@c.test","individual_detail":{"given_names":"a.b"}}"#.into()));
        assert_eq!(c[1], ("POST".into(), "https://api.xendit.co/recurring/plans".into(), XH.into(),
            r#"{"reference_id":"schedmate-acct-7-1795824000000","customer_id":"cust_1","recurring_action":"PAYMENT","currency":"IDR","amount":399000,"schedule":{"reference_id":"schedmate-acct-7-1795824000000-sched","interval":"MONTH","interval_count":1},"immediate_action_type":"FULL_AMOUNT","failed_cycle_action":"STOP","description":"Solvarium pro, monthly","success_return_url":"http://app/?checkout=ok","failure_return_url":"http://app/?checkout=failed","metadata":{"account_id":"7","tier":"pro","terms_version":"v2"}}"#.into()));
    }

    #[tokio::test]
    async fn xendit_invoice_checkout_like_node() {
        let t = Rec::new(&[(200, r#"{"id":"inv_1","invoice_url":"https://pay/inv"}"#)]);
        let p = xendit("xnd_production_k", true);
        assert_eq!(p.mode(), "live");
        let (url, r) = p
            .checkout(
                &t,
                7.0,
                "a@c.test",
                &s("plus"),
                149_000,
                Some("http://app/?x=1"),
                None,
                NOW,
            )
            .await
            .map_err(|e| format!("{e:?}"))
            .unwrap();
        assert_eq!((url, r), (s("https://pay/inv"), s("inv_1")));
        assert_eq!(t.calls()[0], ("POST".into(), "https://api.xendit.co/v2/invoices".into(), XH.replace("eG5kX2RldmVsb3BtZW50X2s6", "eG5kX3Byb2R1Y3Rpb25fazo="),
            r#"{"external_id":"schedmate-acct-7-1795824000000","amount":149000,"currency":"IDR","payer_email":"a@c.test","description":"Solvarium plus, 1 month","success_redirect_url":"http://app/?x=1&checkout=ok","failure_redirect_url":"http://app/?x=1&checkout=failed","invoice_duration":86400,"metadata":{"account_id":"7","tier":"plus"}}"#.into()));
    }

    #[tokio::test]
    async fn paddle_checkout_cancel_resume_like_node() {
        let p = Provider::Paddle {
            api_key: "pk".into(),
            secret: "s".into(),
            production: false,
            price_pro: "pri_pro".into(),
            price_plus: String::new(),
        };
        assert_eq!(p.mode(), "test");
        let t = Rec::new(&[
            (
                200,
                r#"{"data":{"id":"txn_1","checkout":{"url":"https://pay/p"}}}"#,
            ),
            (200, "{}"),
            (200, "{}"),
        ]);
        let (url, r) = p
            .checkout(
                &t,
                7.0,
                "a@c.test",
                &s("pro"),
                29,
                None,
                Some(&JsValue::Num(3.0)),
                NOW,
            )
            .await
            .map_err(|e| format!("{e:?}"))
            .unwrap();
        assert_eq!((url, r), (s("https://pay/p"), s("txn_1")));
        p.set_cancel(&t, true, "sub 1/é")
            .await
            .map_err(|e| format!("{e:?}"))
            .unwrap();
        p.set_cancel(&t, false, "sub_1")
            .await
            .map_err(|e| format!("{e:?}"))
            .unwrap();
        let c = t.calls();
        assert_eq!(c[0], ("POST".into(), "https://sandbox-api.paddle.com/transactions".into(), PH.into(),
            r#"{"items":[{"price_id":"pri_pro","quantity":1}],"collection_mode":"automatic","custom_data":{"account_id":"7","tier":"pro","terms_version":"3"}}"#.into()));
        assert_eq!(
            c[1],
            (
                "POST".into(),
                "https://sandbox-api.paddle.com/subscriptions/sub%201%2F%C3%A9/cancel".into(),
                PH.into(),
                r#"{"effective_from":"next_billing_period"}"#.into()
            )
        );
        assert_eq!(
            c[2],
            (
                "PATCH".into(),
                "https://sandbox-api.paddle.com/subscriptions/sub_1".into(),
                PH.into(),
                r#"{"scheduled_change":null}"#.into()
            )
        );
        let none = Rec::new(&[]);
        let plus = p
            .checkout(&none, 7.0, "a@c.test", &s("plus"), 11, None, None, NOW)
            .await;
        assert!(
            matches!(plus, Err(PErr::Provider(m, 0, _)) if m == "PADDLE_PRICE_ID_PLUS is not set"),
            "refused before any call"
        );
        assert!(none.calls().is_empty());
    }

    #[tokio::test]
    async fn xendit_cancel_and_its_refusals_like_node() {
        let t = Rec::new(&[(200, "{}"), (404, r#"{"error_code":"NOT_FOUND"}"#)]);
        let p = xendit("xnd_development_k", false);
        p.set_cancel(&t, true, "repl_1")
            .await
            .map_err(|e| format!("{e:?}"))
            .unwrap();
        let e = p.set_cancel(&t, true, "repl_2").await;
        assert!(
            matches!(e, Err(PErr::Provider(m, 404, _)) if m == "POST /recurring/plans/repl_2/deactivate answered 404")
        );
        assert_eq!(
            t.calls()[0],
            (
                "POST".into(),
                "https://api.xendit.co/recurring/plans/repl_1/deactivate".into(),
                XH.into(),
                "{}".into()
            )
        );
        assert!(
            matches!(p.set_cancel(&t, false, "repl_1").await, Err(PErr::Provider(m, _, _)) if m == "resume_not_supported")
        );
    }

    #[test]
    fn signatures() {
        // RFC 4231 test case 2
        assert_eq!(
            hmac_hex(b"Jefe", b"what do ya want for nothing?"),
            "5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843"
        );
        let sb = Provider::Sandbox { secret: "k".into() };
        let raw = r#"{"event_id":"e"}"#;
        assert!(sb.verify(raw, Some(&hmac_hex(b"k", raw.as_bytes())), NOW));
        assert!(!sb.verify(
            raw,
            Some(&hmac_hex(b"k", raw.as_bytes()).to_uppercase()),
            NOW
        ));
        assert!(!sb.verify(raw, None, NOW));
        let pd = Provider::Paddle {
            api_key: String::new(),
            secret: "ps".into(),
            production: true,
            price_pro: String::new(),
            price_plus: String::new(),
        };
        let ts = NOW / 1000;
        let h = |t: i64| {
            format!(
                "ts={t};h1={}",
                hmac_hex(b"ps", format!("{t}:{raw}").as_bytes())
            )
        };
        assert!(pd.verify(raw, Some(&h(ts)), NOW));
        assert!(
            pd.verify(raw, Some(&h(ts - 300)), NOW),
            "300 s is still inside"
        );
        assert!(!pd.verify(raw, Some(&h(ts - 301)), NOW));
        assert!(
            !pd.verify(raw, Some(&h(ts).replace("ts=", "ts=+")), NOW),
            "ts must be digits"
        );
        assert!(!pd.verify(raw, Some(&format!("ts={ts}")), NOW), "no h1");
        let x = xendit("k", false);
        assert!(
            x.verify("", Some("t"), NOW)
                && !x.verify("", Some("T"), NOW)
                && !x.verify("", Some(""), NOW)
                && !x.verify("", None, NOW)
        );
    }

    #[test]
    fn dates_and_ids_like_js() {
        assert_eq!(
            add_month_iso(Some(&s("2026-01-31T10:00:00.000Z"))),
            Ok(s("2026-03-03T10:00:00.000Z")),
            "Feb 31 rolls into March"
        );
        assert_eq!(
            add_month_iso(Some(&JsValue::Null)),
            Ok(s("1970-02-01T00:00:00.000Z")),
            "new Date(null) is the epoch"
        );
        assert_eq!(
            add_month_iso(None),
            Err(()),
            "new Date(undefined) is invalid: toISOString throws"
        );
        assert_eq!(add_month_iso(Some(&s("someday"))), Err(()));
        assert_eq!(encode_uri_component("a b/é~*'()!"), "a%20b%2F%C3%A9~*'()!");
        assert_eq!(base64(b"xnd_development_k:"), "eG5kX2RldmVsb3BtZW50X2s6");
        let ev = |j: &str| jsvalue::parse(j).unwrap();
        assert_eq!(
            xendit_account(Some(&ev(
                r#"{"metadata":{"account_id":"12"},"external_id":"schedmate-acct-3-1"}"#
            ))),
            12.0
        );
        assert_eq!(
            xendit_account(Some(&ev(
                r#"{"metadata":{"account_id":"x"},"reference_id":"pre-schedmate-acct-34-1"}"#
            ))),
            34.0
        );
        assert_eq!(
            xendit_account(Some(&ev(r#"{"external_id":"schedmate-acct-"}"#))),
            0.0
        );
        assert_eq!(norm_country(" id "), "ID");
        assert_eq!(norm_country("USA"), "");
        assert!(
            billing_email("a@b")
                && !billing_email("a@b@c")
                && !billing_email("a b@c")
                && !billing_email("@b")
        );
    }
}
