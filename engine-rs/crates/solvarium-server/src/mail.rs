//! Port of `mailerFromEnv` from `server/mail.mjs`: unset (logs recipient and subject only, so a sign-in link never lands in a log),
//! `console` (recipient and subject, body never), `console-full` (the whole message; development and test servers only),
//! `console` (prints the whole message, development and the parity gate), `resend` and `postmark` (one JSON POST through
//! `callJson` of `server/billing/common.mjs` over fetch: [`crate::outbound`] with the fetch flavour, no total timeout, redirects
//! followed). A provider answer outside 2xx logs `mail: POST /emails answered <status> <body>` and fails the send (the route
//! answers 500, as Node's rethrow); a network failure fails it without the log line. Unknown names and missing keys are refused
//! at start with Node's sentences.

use crate::outbound::{self, Policy};
use std::io::Write;

/// `PROVIDERS.resend.url`
pub const RESEND_URL: &str = "https://api.resend.com/emails";
/// `PROVIDERS.postmark.url`
pub const POSTMARK_URL: &str = "https://api.postmarkapp.com/email";

/// A provider that sends over HTTPS.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Provider {
    /// resend.com
    Resend,
    /// postmarkapp.com
    Postmark,
}

/// The mailer the API sends sign-in codes, links, resets and invites with.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Mailer {
    /// `MAIL_PROVIDER` unset: nothing is sent.
    None,
    /// `MAIL_PROVIDER=console`: recipient and subject are printed, never the body (it carries sign-in codes and links);
    /// `MAIL_PROVIDER=console-full` (development and test servers only) prints the whole message.
    Console {
        /// print the body too (`console-full`)
        body: bool,
    },
    /// `MAIL_PROVIDER=resend|postmark` with `MAIL_API_KEY` and `MAIL_FROM`; `url` is the provider's (tests point it elsewhere).
    Http {
        /// which provider
        provider: Provider,
        /// `MAIL_API_KEY`
        key: String,
        /// `MAIL_FROM`
        from: String,
        /// the provider URL
        url: String,
    },
}

impl Mailer {
    /// `mailerFromEnv(env)`: the mailer, or the sentence the start fails with.
    pub fn from_env(
        provider: Option<&str>,
        api_key: Option<&str>,
        from: Option<&str>,
    ) -> Result<Mailer, String> {
        let name = crate::js::trim(provider.unwrap_or("")).to_lowercase();
        let (provider, url) = match name.as_str() {
            "" => return Ok(Mailer::None),
            "console" => return Ok(Mailer::Console { body: false }),
            "console-full" => return Ok(Mailer::Console { body: true }),
            "resend" => (Provider::Resend, RESEND_URL),
            "postmark" => (Provider::Postmark, POSTMARK_URL),
            _ => return Err(format!("unknown MAIL_PROVIDER {name}")),
        };
        let (key, from) = (api_key.unwrap_or(""), from.unwrap_or(""));
        if key.is_empty() || from.is_empty() {
            return Err(format!(
                "MAIL_PROVIDER={name} needs MAIL_API_KEY and MAIL_FROM"
            ));
        }
        Ok(Mailer::Http {
            provider,
            key: key.into(),
            from: from.into(),
            url: url.into(),
        })
    }

    /// The request `callJson` sends for a message: headers in order and the JSON body (`p.headers(key)`, `p.body(m, from)`).
    pub fn request(
        provider: Provider,
        key: &str,
        from: &str,
        to: &str,
        subject: &str,
        text: &str,
    ) -> (Vec<(String, String)>, String) {
        let s = |v: &str| serde_json::Value::String(v.to_string()).to_string();
        let mut headers = vec![
            ("accept".to_string(), "application/json".to_string()),
            ("content-type".to_string(), "application/json".to_string()),
        ];
        let body = match provider {
            Provider::Resend => {
                headers.push(("authorization".into(), format!("Bearer {key}")));
                crate::js::object_raw(vec![
                    ("from".into(), s(from)),
                    ("to".into(), format!("[{}]", s(to))),
                    ("subject".into(), s(subject)),
                    ("text".into(), s(text)),
                ])
            }
            Provider::Postmark => {
                headers.push(("x-postmark-server-token".into(), key.to_string()));
                crate::js::object_raw(vec![
                    ("From".into(), s(from)),
                    ("To".into(), s(to)),
                    ("Subject".into(), s(subject)),
                    ("TextBody".into(), s(text)),
                ])
            }
        };
        (headers, body)
    }

    /// `send({ to, subject, text })`: `Err` with the reason when the message could not be handed over.
    pub async fn send(&self, to: &str, subject: &str, text: &str) -> Result<(), String> {
        let line = match self {
            Mailer::None => {
                format!("mail not configured (MAIL_PROVIDER unset): not sent to {to}: {subject}")
            }
            Mailer::Console { body: true } => format!("mail to {to}\n{subject}\n{text}"),
            Mailer::Console { body: false } => {
                format!(
                    "mail to {to}\n{subject}\n(body not logged: it can carry a sign-in code or link)"
                )
            }
            Mailer::Http {
                provider,
                key,
                from,
                url,
            } => {
                let (headers, body) = Mailer::request(*provider, key, from, to, subject, text);
                let h: Vec<(&str, &str)> = headers
                    .iter()
                    .map(|(k, v)| (k.as_str(), v.as_str()))
                    .collect();
                let a = outbound::send("POST", url, &h, Some(body.into_bytes()), &Policy::fetch())
                    .await
                    .map_err(|e| e.to_string())?;
                if a.ok() {
                    return Ok(());
                }
                let path = url::Url::parse(url)
                    .map(|u| u.path().to_string())
                    .unwrap_or_default();
                let message = format!("POST {path} answered {}", a.status);
                let json = serde_json::from_str::<serde_json::Value>(&a.text())
                    .map_or_else(|_| "null".to_string(), |v| v.to_string());
                eprintln!("mail: {message} {json}");
                return Err(message);
            }
        };
        let mut out = std::io::stdout().lock();
        let _logged = writeln!(out, "{line}").and_then(|()| out.flush());
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn providers_like_mail_mjs() {
        assert_eq!(Mailer::from_env(None, None, None), Ok(Mailer::None));
        assert_eq!(
            Mailer::from_env(Some(" Console "), None, None),
            Ok(Mailer::Console { body: false })
        );
        assert_eq!(
            Mailer::from_env(Some("console-full"), None, None),
            Ok(Mailer::Console { body: true })
        );
        assert_eq!(
            Mailer::from_env(Some("smtp"), None, None),
            Err("unknown MAIL_PROVIDER smtp".into())
        );
        assert_eq!(
            Mailer::from_env(Some("resend"), Some("k"), None),
            Err("MAIL_PROVIDER=resend needs MAIL_API_KEY and MAIL_FROM".into())
        );
        let pm = Mailer::from_env(Some("POSTMARK"), Some("k"), Some("f@x.test")).unwrap();
        assert!(
            matches!(pm, Mailer::Http { provider: Provider::Postmark, ref url, .. } if url == POSTMARK_URL)
        );
    }
}
