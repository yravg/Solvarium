//! Port of `mailerFromEnv` from `server/mail.mjs` for the providers that send nothing over the network: unset (logs recipient and
//! subject only, so a sign-in link never lands in a log) and `console` (prints the whole message, development and the parity gate),
//! both on stdout in Node's exact lines. `resend` / `postmark` (HTTPS calls) are refused at start until the outbound-client slice;
//! an unknown name and missing keys are refused with Node's sentences.

use std::io::Write;

/// The mailer the API sends sign-in codes, links, resets and invites with.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Mailer {
    /// `MAIL_PROVIDER` unset: nothing is sent.
    None,
    /// `MAIL_PROVIDER=console`: the message is printed.
    Console,
}

impl Mailer {
    /// `mailerFromEnv(env)`: the mailer, or the sentence the start fails with.
    pub fn from_env(
        provider: Option<&str>,
        api_key: Option<&str>,
        from: Option<&str>,
    ) -> Result<Mailer, String> {
        let name = crate::js::trim(provider.unwrap_or("")).to_lowercase();
        match name.as_str() {
            "" => Ok(Mailer::None),
            "console" => Ok(Mailer::Console),
            "resend" | "postmark" => {
                if api_key.unwrap_or("").is_empty() || from.unwrap_or("").is_empty() {
                    Err(format!(
                        "MAIL_PROVIDER={name} needs MAIL_API_KEY and MAIL_FROM"
                    ))
                } else {
                    Err(format!(
                        "MAIL_PROVIDER={name} is not ported to Rust yet (run the Node API, npm run api)"
                    ))
                }
            }
            _ => Err(format!("unknown MAIL_PROVIDER {name}")),
        }
    }

    /// `send({ to, subject, text })`.
    pub fn send(&self, to: &str, subject: &str, text: &str) {
        let line = match self {
            Mailer::None => {
                format!("mail not configured (MAIL_PROVIDER unset): not sent to {to}: {subject}")
            }
            Mailer::Console => format!("mail to {to}\n{subject}\n{text}"),
        };
        let mut out = std::io::stdout().lock();
        let _logged = writeln!(out, "{line}").and_then(|()| out.flush());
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
            Ok(Mailer::Console)
        );
        assert_eq!(
            Mailer::from_env(Some("smtp"), None, None),
            Err("unknown MAIL_PROVIDER smtp".into())
        );
        assert_eq!(
            Mailer::from_env(Some("resend"), Some("k"), None),
            Err("MAIL_PROVIDER=resend needs MAIL_API_KEY and MAIL_FROM".into())
        );
    }
}
