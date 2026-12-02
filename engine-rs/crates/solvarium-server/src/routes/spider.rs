//! Port of `server/spiderDispatch.mjs` and `server/spiderManager.mjs`:
//! - `POST /api/orgs/:org/spider/run`
//! - `GET /api/orgs/:org/spider/instances`
//! - `POST /api/orgs/:org/spider/instances`
//! - `POST /api/orgs/:org/spider/instances/:id/run`
//! - `POST /api/orgs/:org/spider/instances/:id/switch`
//! - `DELETE /api/orgs/:org/spider/instances/:id`
//!
//! Per-organisation instance management (`SpiderManager`) runs natively in Rust memory (16-instance cap, 8 MB project cap,
//! oldest non-current eviction, insertion-ordered listing, owner/editor write guards). Spider engine calculations dispatch to
//! `server/spiderDispatch.mjs` preserving exact JSON key order.

use crate::account::{E, R};
use crate::auth::{self, Auth, User};
use crate::config;
use crate::db::{SqlValue, Tx};
use crate::js;
use crate::jsvalue::{self, JsValue};
use crate::pipeline::{App, Ctx, Fail, Reply};
use serde_json::{Value, json};
use std::collections::HashMap;
use std::process::Stdio;
use std::sync::Mutex;
use tokio::io::AsyncWriteExt;
use tokio::process::Command;

const DEFAULT_MAX_INSTANCES: usize = 16;
const MAX_PROJECT_BYTES: usize = 8 * 1024 * 1024;
const HEAVY_OPS: &[&str] = &["rsc-drag", "optimise"];

/// The 6 Spider routes.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Op {
    /// POST /api/orgs/:org/spider/run
    Run,
    /// GET /api/orgs/:org/spider/instances
    List,
    /// POST /api/orgs/:org/spider/instances
    Create,
    /// POST /api/orgs/:org/spider/instances/:id/run
    InstanceRun,
    /// POST /api/orgs/:org/spider/instances/:id/switch
    Switch,
    /// DELETE /api/orgs/:org/spider/instances/:id
    Close,
}

#[derive(Debug, Clone)]
struct Instance {
    id: String,
    project: Value,
    options: Value,
    options_json: String,
    created_at: i64,
}

#[derive(Debug)]
struct OrgScope {
    instances: Vec<Instance>,
    cur: Option<String>,
    next_id: u64,
    max_instances: usize,
}

impl OrgScope {
    fn new(max_instances: usize) -> Self {
        Self {
            instances: vec![],
            cur: None,
            next_id: 1,
            max_instances,
        }
    }

    fn create(
        &mut self,
        project: Option<&Value>,
        options: Option<&Value>,
        now_ms: i64,
    ) -> Result<String, Fail> {
        let Some(proj) = project.filter(|v| v.is_object()) else {
            return Err(http(400, "project must be an object."));
        };
        let opts = match options {
            None => json!({}),
            Some(v) if v.is_object() => v.clone(),
            Some(_) => return Err(http(400, "options must be an object.")),
        };
        let proj_str = serde_json::to_string(proj).map_err(|e| Fail::Internal(e.to_string()))?;
        if js::utf16_len(&proj_str) > MAX_PROJECT_BYTES {
            return Err(http(413, "The project is too large."));
        }
        if self.instances.len() >= self.max_instances
            && let Some(pos) = self
                .instances
                .iter()
                .position(|i| self.cur.as_deref() != Some(i.id.as_str()))
        {
            self.instances.remove(pos);
        }
        let id = format!("spider-{:04}", self.next_id);
        self.next_id += 1;
        let options_json = serde_json::to_string(&opts).unwrap_or_else(|_| "{}".into());
        self.instances.push(Instance {
            id: id.clone(),
            project: proj.clone(),
            options: opts,
            options_json,
            created_at: now_ms,
        });
        self.cur = Some(id.clone());
        Ok(id)
    }

    fn current(&self) -> Option<&str> {
        let c = self.cur.as_deref()?;
        self.instances
            .iter()
            .find(|i| i.id == c)
            .map(|i| i.id.as_str())
    }

    fn switch(&mut self, id: &str) -> bool {
        if self.instances.iter().any(|i| i.id == id) {
            self.cur = Some(id.to_string());
            true
        } else {
            false
        }
    }

    fn close(&mut self, id: &str) -> bool {
        let Some(pos) = self.instances.iter().position(|i| i.id == id) else {
            return false;
        };
        self.instances.remove(pos);
        if self.cur.as_deref() == Some(id) {
            self.cur = self.instances.last().map(|i| i.id.clone());
        }
        true
    }

    fn list_json(&self) -> JsValue {
        JsValue::Arr(
            self.instances
                .iter()
                .map(|i| {
                    let opts = jsvalue::parse(&i.options_json).unwrap_or(JsValue::Obj(vec![]));
                    JsValue::Obj(vec![
                        ("id".into(), JsValue::Str(i.id.clone())),
                        ("options".into(), opts),
                        ("createdAt".into(), JsValue::Num(i.created_at as f64)),
                    ])
                })
                .collect(),
        )
    }

    fn get(&self, id: &str) -> Option<(Value, Value)> {
        self.instances
            .iter()
            .find(|i| i.id == id)
            .map(|i| (i.project.clone(), i.options.clone()))
    }
}

/// Per-org in-memory Spider instance manager held on [`App`].
#[derive(Debug, Default)]
pub struct SpiderManager {
    orgs: Mutex<HashMap<String, OrgScope>>,
}

impl SpiderManager {
    fn with_org<T>(&self, org: &str, f: impl FnOnce(&mut OrgScope) -> T) -> Result<T, Fail> {
        let mut guard = self
            .orgs
            .lock()
            .map_err(|_| Fail::Internal("spider manager lock poisoned".into()))?;
        let scope = guard
            .entry(org.to_string())
            .or_insert_with(|| OrgScope::new(DEFAULT_MAX_INSTANCES));
        Ok(f(scope))
    }
}

fn http(status: u16, msg: impl Into<String>) -> Fail {
    Fail::Http {
        status,
        message: msg.into(),
    }
}

fn ok(body: String) -> Reply {
    Reply {
        status: 200,
        body: Some(body),
        headers: vec![],
    }
}

fn role_check(t: &Tx<'_>, user: &User, org: &SqlValue) -> R<String> {
    Auth::role_in(t, &user.id, org)?.ok_or_else(|| E::Http(404, "Not found.".into()))
}

async fn dispatch_spider_node(job: &Value) -> Result<String, Fail> {
    let env = config::env_now();
    let root = config::find_root(&env).map_err(|e| Fail::Internal(e.to_string()))?;
    let node_bin = std::env::var("SCHEDMATE_NODE_BIN")
        .ok()
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "node".into());
    let script = r#"
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
const root = process.argv[1];
const { requestSpider } = await import(pathToFileURL(join(root, 'server', 'spiderDispatch.mjs')).href);
let raw = '';
for await (const c of process.stdin) raw += c;
const job = JSON.parse(raw);
const out = requestSpider(job);
process.stdout.write(JSON.stringify(out));
"#;
    let mut child = Command::new(&node_bin)
        .args(["--no-warnings", "--input-type=module", "-e", script])
        .arg(root.as_os_str())
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|e| Fail::Internal(format!("spider node helper: {e}")))?;

    let payload = serde_json::to_vec(job).map_err(|e| Fail::Internal(e.to_string()))?;
    if let Some(mut stdin) = child.stdin.take() {
        stdin
            .write_all(&payload)
            .await
            .map_err(|e| Fail::Internal(e.to_string()))?;
    }
    let output = child
        .wait_with_output()
        .await
        .map_err(|e| Fail::Internal(e.to_string()))?;
    if !output.status.success() {
        let err = String::from_utf8_lossy(&output.stderr);
        return Err(Fail::Internal(format!("spider helper failed: {err}")));
    }
    String::from_utf8(output.stdout).map_err(|e| Fail::Internal(e.to_string()))
}

/// Dispatch all 6 Spider routes.
pub(crate) async fn answer(app: &App, op: Op, ctx: &Ctx, m: &[String]) -> Result<Reply, Fail> {
    let g = |i: usize| m.get(i).cloned().unwrap_or_default();
    let user = ctx
        .user
        .clone()
        .ok_or_else(|| http(401, "Sign in first."))?;
    let org_s = g(1);
    let org = auth::num(&org_s);
    let role = app.db.call(move |t| role_check(t, &user, &org)).await?;

    match op {
        Op::Run => {
            if let Some(op_name) = ctx.body.get("op").and_then(Value::as_str)
                && HEAVY_OPS.contains(&op_name)
                && role != "owner"
                && role != "editor"
            {
                return Err(http(
                    403,
                    format!("Only an owner or editor runs {op_name}."),
                ));
            }
            let out = dispatch_spider_node(&ctx.body).await?;
            Ok(ok(out))
        }
        Op::List => {
            let body = app.spider.with_org(&org_s, |s| {
                JsValue::Obj(vec![
                    ("instances".into(), s.list_json()),
                    (
                        "current".into(),
                        s.current()
                            .map_or(JsValue::Null, |c| JsValue::Str(c.into())),
                    ),
                    ("allowMultiple".into(), JsValue::Bool(s.max_instances > 1)),
                ])
                .stringify()
            })?;
            Ok(ok(body))
        }
        Op::Create => {
            if role != "owner" && role != "editor" {
                return Err(http(
                    403,
                    "Only an owner or editor changes Spider instances.",
                ));
            }
            let now_ms = (app.clock)();
            let proj = ctx.body.get("project");
            let opts = ctx.body.get("options");
            let body = app.spider.with_org(&org_s, |s| -> Result<String, Fail> {
                let id = s.create(proj, opts, now_ms)?;
                let mut fields = vec![("id".into(), JsValue::Str(id))];
                if let Some(c) = s.current() {
                    fields.push(("current".into(), JsValue::Str(c.into())));
                }
                Ok(JsValue::Obj(fields).stringify())
            })??;
            Ok(ok(body))
        }
        Op::InstanceRun => {
            if role != "owner" && role != "editor" {
                return Err(http(
                    403,
                    "Only an owner or editor changes Spider instances.",
                ));
            }
            let id = g(2);
            let found = app.spider.with_org(&org_s, |s| s.get(&id))?;
            let Some((project, inst_opts)) = found else {
                let mut fields = vec![("ok".into(), JsValue::Bool(false))];
                if let Some(op_v) = ctx.body.get("op")
                    && let Ok(jv) = jsvalue::parse(&op_v.to_string())
                {
                    fields.push(("op".into(), jv));
                }
                fields.push((
                    "error".into(),
                    JsValue::Str(format!("Instance not found: {id}")),
                ));
                return Ok(ok(JsValue::Obj(fields).stringify()));
            };
            let mut merged_opts = inst_opts.as_object().cloned().unwrap_or_default();
            if let Some(req_opts) = ctx.body.get("options").and_then(Value::as_object) {
                for (k, v) in req_opts {
                    merged_opts.insert(k.clone(), v.clone());
                }
            }
            let source = project.get("spiderSource").cloned().unwrap_or(Value::Null);
            let mut job_map = serde_json::Map::new();
            if let Some(op_v) = ctx.body.get("op") {
                job_map.insert("op".into(), op_v.clone());
            }
            if !source.is_null() {
                job_map.insert("source".into(), source);
            }
            job_map.insert("project".into(), project);
            job_map.insert("options".into(), Value::Object(merged_opts));
            let out = dispatch_spider_node(&Value::Object(job_map)).await?;
            Ok(ok(out))
        }
        Op::Switch => {
            if role != "owner" && role != "editor" {
                return Err(http(
                    403,
                    "Only an owner or editor changes Spider instances.",
                ));
            }
            let id = g(2);
            let body = app.spider.with_org(&org_s, |s| {
                let switched = s.switch(&id);
                let mut fields = vec![("ok".into(), JsValue::Bool(switched))];
                if let Some(c) = s.current() {
                    fields.push(("current".into(), JsValue::Str(c.into())));
                }
                JsValue::Obj(fields).stringify()
            })?;
            Ok(ok(body))
        }
        Op::Close => {
            if role != "owner" && role != "editor" {
                return Err(http(
                    403,
                    "Only an owner or editor changes Spider instances.",
                ));
            }
            let id = g(2);
            let body = app.spider.with_org(&org_s, |s| {
                JsValue::Obj(vec![("ok".into(), JsValue::Bool(s.close(&id)))]).stringify()
            })?;
            Ok(ok(body))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn spider_manager_lifecycle_matches_js() {
        let mut s = OrgScope::new(2);
        assert_eq!(s.current(), None);
        let id1 = s.create(Some(&json!({"name": "A"})), None, 1000).unwrap();
        assert_eq!(id1, "spider-0001");
        assert_eq!(s.current(), Some("spider-0001"));
        let id2 = s
            .create(
                Some(&json!({"name": "B"})),
                Some(&json!({"unit": 1000})),
                2000,
            )
            .unwrap();
        assert_eq!(id2, "spider-0002");
        assert!(s.switch(&id1));
        assert_eq!(s.current(), Some("spider-0001"));
        // Creating a 3rd evicts oldest non-current (spider-0002)
        let id3 = s.create(Some(&json!({"name": "C"})), None, 3000).unwrap();
        assert_eq!(id3, "spider-0003");
        assert!(s.get("spider-0001").is_some());
        assert!(s.get("spider-0002").is_none());
        assert!(s.close("spider-0003"));
        assert_eq!(s.current(), Some("spider-0001"));
        assert!(!s.close("spider-9999"));
    }
}
