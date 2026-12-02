//! Port of `server/cli/routes.mjs` (HOD OD-Q2): the hosted API never runs a local CLI terminal or folder picker.
//! Answers 501 `{ error: "local_only", detail: "..." }` on GET/POST/PUT/DELETE `/api/(agents/cli.*|fs/(pick-folder|grants|list|read))`.

use crate::pipeline::{Fail, Reply};

const BODY: &str = r#"{"error":"local_only","detail":"The CLI Terminal and folder picker run in Solvarium Desktop or on this computer (start.bat), not on a hosted server."}"#;

/// Refuses the local-only CLI / folder-picker routes with HTTP 501 `local_only`.
pub(crate) fn answer() -> Result<Reply, Fail> {
    Err(Fail::Refused {
        status: 501,
        body: BODY.to_string(),
    })
}
