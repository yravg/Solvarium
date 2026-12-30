//! The route table of the Node API, by hand from `server/index.mjs` and the route modules it spreads (`createApp(...).routes`, in
//! that order, because the first route whose method and pattern match answers). Each row: method, the JS pattern source (compiled
//! with JS meaning by [`crate::hardening::js_regex`]), signed in (the fourth element in index.mjs), and the Rust handler when the
//! route is ported. A route Node has and Rust does not answers 501 `Not ported to Rust yet.` after the whole pipeline ran
//! (rate limit, 404 / 405, tenant host, CSRF, per-e-mail limit, 401, body), so the parity gate shows the gap.
//! Drift: `node scripts/test-server-rs.mjs` (from app/) compares this table with Node's `handler.routes` row by row and fails on
//! any difference; a route added to index.mjs gets its row here in the same commit (`None` until ported).

use crate::hardening::js_regex;
use regex::bytes::Regex;

pub mod ai;
pub mod attach;
pub mod chat;
pub mod clientlink;
pub mod engine;
pub mod extensions;
pub mod folders;
pub mod linksnap;
pub mod localonly;
pub mod mcp;
pub mod pageagent;
pub mod pdf;
pub mod plugins;
pub mod publicstore;
pub mod records;
pub mod reviewlinks;
pub mod scripts;
pub mod share;
pub mod skills;
pub mod slv_workspace;
pub mod spider;
pub mod tenanthost;
pub mod transport;

/// The routes answered in Rust.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Port {
    /// GET /health -> `{ ok, version, commit }`
    Health,
    /// GET /api/auth/config -> `{ google, mail }`
    AuthConfig,
    /// POST /api/auth/link -> `{ sent }`, mails a link and a code
    AuthLink,
    /// POST /api/auth/signin (link token) -> session
    AuthSignin,
    /// POST /api/auth/code (6-digit code) -> session
    AuthCode,
    /// GET /api/auth/google/start -> `{ url }` and the state cookie
    GoogleStart,
    /// GET /api/auth/google/callback -> 302
    GoogleCallback,
    /// POST /api/auth/password/reset -> `{ sent }`
    PasswordReset,
    /// POST /api/auth/password/set -> session
    PasswordSet,
    /// POST /api/auth/signup -> session
    Signup,
    /// POST /api/auth/login -> session
    Login,
    /// POST /api/auth/signout -> `{ signedOut }`
    Signout,
    /// GET /api/auth/me -> `{ user, orgs, planPreview }`
    Me,
    /// GET /api/auth/gate -> `{ ok }` and x-solv-admin
    Gate,
    /// POST /api/orgs -> `{ name, id, role }`
    OrgCreate,
    /// GET /api/orgs/:id/members
    Members,
    /// GET /api/orgs/:id/invites
    Invites,
    /// POST /api/orgs/:id/invites
    Invite,
    /// POST /api/orgs/:id/invites/resend
    InviteResend,
    /// PUT /api/orgs/:id/members/:user
    SetRole,
    /// POST /api/orgs/:id/members/:user/deactivate
    Deactivate,
    /// POST /api/orgs/:id/members/:user/reactivate
    Reactivate,
    /// POST /api/invites/accept
    InviteAccept,
    /// POST /api/orgs/:id/signoff -> `{ ok, id, role }`
    Signoff,
    /// GET /api/orgs/:id/export -> the data export ZIP (slice 3, account.rs)
    Export,
    /// DELETE /api/orgs/:id/members/:user -> `{ deleted }`
    DeleteUser,
    /// POST /api/orgs/:id/usage -> `{ recorded }` (usage.rs)
    UsageReport,
    /// GET /ops -> the operations page (usage.rs page, ops.rs html_reply)
    OpsPage,
    /// GET /api/ops/usage -> the usage summary
    OpsUsage,
    /// GET /api/ops/usage.csv
    OpsCsv,
    /// GET /api/orgs/:id/audit -> `{ rows, total }` (audit.rs)
    AuditList,
    /// POST /api/orgs/:id/audit -> `{ id, added }` / `{ added, skipped }`
    AuditAdd,
    /// POST /api/ops/orgs/:id/read (slice 5, operator.mjs)
    OpsRead,
    /// GET /api/orgs/:id/projects/:pid/support
    SupportGet,
    /// PUT /api/orgs/:id/projects/:pid/support
    SupportSet,
    /// GET /api/licence/status (licence.mjs)
    LicenceStatus,
    /// POST /api/licence/check
    LicenceCheck,
    /// GET /v1/apps/release_info (releases.mjs)
    ReleaseInfo,
    /// GET /api/ops/security (index.mjs, hardening.mjs posture)
    OpsSecurity,
    /// GET /api/orgs/:id/comments (slice 7, collab.rs)
    Comments,
    /// POST /api/orgs/:id/comments
    CommentAdd,
    /// DELETE /api/orgs/:id/comments/:cid
    CommentRemove,
    /// GET /api/orgs/:id/feed
    Feed,
    /// GET /api/orgs/:id/access-requests
    AccessRequests,
    /// POST /api/orgs/:id/access-requests
    AccessRequest,
    /// POST /api/orgs/:id/access-requests/:rid/(approve|refuse)
    AccessDecide,
    /// GET /api/orgs/:id/presence
    Presence,
    /// POST /api/orgs/:id/presence
    Heartbeat,
    /// GET /api/orgs/:id/stream (server-sent events)
    Stream,
    /// GET /api/challenge (challenge.rs)
    ChallengeList,
    /// GET /api/challenge/:id/board
    ChallengeBoard,
    /// POST /api/challenge/:id/entries
    ChallengeSubmit,
    /// GET /api/community/me (community.rs)
    CmMe,
    /// GET /api/community/channels
    CmChannels,
    /// GET /api/community/posts
    CmPosts,
    /// POST /api/community/posts
    CmPostAdd,
    /// GET /api/community/posts/:id
    CmPost,
    /// POST /api/community/posts/:id
    CmPostEdit,
    /// POST /api/community/posts/:id/comments
    CmComment,
    /// POST /api/community/posts/:id/react
    CmReact,
    /// POST /api/community/posts/:id/accept
    CmAccept,
    /// PUT /api/community/posts/:id/status
    CmStatus,
    /// GET /api/community/subscriptions
    CmSubs,
    /// POST /api/community/subscriptions
    CmSubscribe,
    /// DELETE /api/community/subscriptions
    CmUnsubscribe,
    /// POST /api/community/reports
    CmReport,
    /// GET /api/community/notifications
    CmNotes,
    /// POST /api/community/notifications/read
    CmNotesRead,
    /// GET /api/community/mod/reports
    CmModReports,
    /// POST /api/community/posts/:id/mod
    CmModPost,
    /// POST /api/community/comments/:id/mod
    CmModComment,
    /// POST /api/community/reports/:id/resolve
    CmResolve,
    /// GET /api/community/audit
    CmAudit,
    /// POST /api/community/sync
    CmSync,
    /// POST /api/community/release-notes/sync
    CmReleaseNotesSync,
    /// GET /api/community/test-it
    CmTestIt,
    /// PUT /api/community/test-it
    CmTestItSet,
    /// records and project access (`server/records.mjs`, slice 2)
    Records(records::Op),
    /// GET /api/orgs/:id/sso (slice 6, sso.rs)
    SsoGet,
    /// PUT /api/orgs/:id/sso
    SsoSet,
    /// POST /api/orgs/:id/sso/test
    SsoTest,
    /// DELETE /api/orgs/:id/sso
    SsoRemove,
    /// GET /api/auth/sso/start
    SsoStart,
    /// POST /api/auth/sso/callback
    SsoCallback,
    /// POST /api/alerts/inbound (inbound.rs)
    InboundMail,
    /// GET /api/orgs/:id/alerts/inbox
    InboundInbox,
    /// POST /api/orgs/:id/alerts/inbox/take
    InboundTake,
    /// GET /api/orgs/:id/connectors (connectors.rs)
    ConnectorList,
    /// PUT /api/orgs/:id/connectors/:name
    ConnectorSave,
    /// DELETE /api/orgs/:id/connectors/:name
    ConnectorRemove,
    /// GET /api/orgs/:org/extensions/:key/runs (slice 11, connectors.rs)
    ExtRuns,
    /// POST /api/orgs/:org/extensions/:key/runs/:command (slice 11, connectors.rs)
    ExtRunNow,
    /// POST /api/triggers/extensions (slice 11, connectors.rs)
    TriggerExtensions,
    /// POST /api/triggers/:kind (triggers.rs)
    TriggerFire,
    /// GET /api/orgs/:id/triggers
    TriggerList,
    /// POST /api/orgs/:id/triggers/take
    TriggerTake,
    /// GET /api/v1/orgs/:id/schedules (publicapi.rs)
    V1Schedules,
    /// GET /api/v1/orgs/:id/schedules/:version
    V1Schedule,
    /// GET /api/v1/orgs/:id/schedules/:version/alerts
    V1Alerts,
    /// GET /api/v1/orgs/:id/change-sets
    V1ChangeSets,
    /// GET /api/v1/orgs/:id/reports
    V1Reports,
    /// GET /api/orgs/:id/webhooks
    HookList,
    /// POST /api/orgs/:id/webhooks
    HookAdd,
    /// DELETE /api/orgs/:id/webhooks/:id
    HookDelete,
    /// project folders (`server/folders.mjs`, slice 2)
    Folders(folders::Op),
    /// POST /api/orgs/:org/reports/share (`server/share.mjs`, slice 8)
    Share,
    /// POST /api/orgs/:org/reports/pdf (`server/pdf.mjs`, slice 10)
    ReportsPdf,
    /// hosted scripts, tokens and OpenAPI (`server/scripts.mjs`, slice 11)
    Scripts(scripts::Op),
    /// POST /api/orgs/:org/mcp (`server/mcp.mjs`, slice 12)
    Mcp,
    /// POST /api/orgs/:org/engine/run (`server/engine.mjs`, slice 12)
    EngineRun,
    /// Spider dispatch and instances (`server/spiderDispatch.mjs`, `server/spiderManager.mjs`, slice 12)
    Spider(spider::Op),
    /// FTP / SFTP transport connectors (`server/transport.mjs`, slice 12)
    Transport(transport::Op),
    /// Local-only CLI and folder-picker guard (`server/cli/routes.mjs`, slice 12)
    LocalOnly,
    /// client review links (`server/clientLink.mjs`, slice 8)
    ClientLink(clientlink::Op),
    ReviewLink(reviewlinks::Op),
    /// the org extension store, policy and kill list (`server/extensions.mjs`, slice 8)
    Ext(extensions::Op),
    /// the public extension store (`server/publicStore.mjs`, slice 8)
    Store(publicstore::Op),
    /// the workspace address (`server/tenantHost.mjs`, slice 8)
    Tenant(tenanthost::Op),
    /// the feedback inbox (`server/feedback.mjs`, F204)
    Feedback(crate::feedback::Op),
    /// own skills and skill-list settings (`server/skills.mjs`, F206)
    Skills(skills::Op),
    /// People & Access (`server/peopleAccess.mjs`, F205)
    People(crate::people::Op),
    /// shared People & Access route shapes (`server/sharedAccess.mjs`, EXT-009)
    SharedAccess(crate::shared_access::Op),
    /// GET /api/ai/shell/me (slice 9, chat.rs)
    ChatMe,
    /// PUT /api/ai/shell/me
    ChatMePut,
    /// GET /api/ai/shell/models
    ChatModels,
    /// POST /api/ai/shell/turn
    ChatTurn,
    /// GET /api/ai/shell/wallet
    ChatWallet,
    /// POST /api/ai/shell/topup
    ChatTopup,
    /// GET /api/ai/shell/topup/:orderId
    ChatTopupStatus,
    /// GET /api/ai/shell/usage
    ChatUsage,
    /// GET /api/ai/shell/usage/runs
    ChatUsageRuns,
    /// GET /api/ai/shell/usage.csv
    ChatUsageCsv,
    /// GET /api/ai/shell/sandbox-pay/:orderId (dev only, SOLV_PAY_SANDBOX=1)
    ChatSandboxPayGet,
    /// POST /api/ai/shell/sandbox-pay/:orderId (dev only, SOLV_PAY_SANDBOX=1)
    ChatSandboxPayPost,
    /// GET /api/ai/setup (slice 9, ai.rs)
    AiSetupGet,
    /// PUT /api/ai/setup
    AiSetupPut,
    /// POST /api/ai/setup/test
    AiSetupTest,
    /// POST /api/recreate/link (slice 9, linksnap.rs)
    RecreateLink,
    /// GET /api/ai/usage
    AiUsage,
    /// POST /api/ai/chat
    AiChat,
    /// POST /api/page-agent/step (pageagent.rs)
    PageAgentStep,
    /// GET /api/orgs/:id/plan (plans.mjs)
    PlanGet,
    /// POST /api/orgs/:id/plan/import
    PlanImport,
    /// POST /api/orgs/:id/plan/(archive|unarchive)
    PlanToggle,
    /// POST /api/orgs/:id/plan/preview
    PlanPreview,
    /// GET /api/admin/plans
    AdminPlans,
    /// PUT /api/admin/plans/:tier
    AdminPlanSet,
    /// GET /api/orgs/:id/billing/quote (billing/routes.mjs)
    BillingQuote,
    /// GET /api/orgs/:id/billing
    BillingGet,
    /// POST /api/orgs/:id/billing/checkout
    BillingCheckout,
    /// POST /api/orgs/:id/billing/cancel
    BillingCancel,
    /// POST /api/orgs/:id/billing/resume
    BillingResume,
    /// POST /api/webhooks/billing/(sandbox|xendit|paddle)
    BillingWebhook,
    /// Shared workspace dictionaries & EPS routes (Wave C)
    SlvWorkspace(slv_workspace::Op),
    /// Wave A AI Hub routes (discover-local, provider test/disconnect, permissions, memory, doctor)
    AiHub(ai::HubOp),
    /// Wave A External MCP Agent Configurator routes (F173)
    McpClients(mcp::ClientOp),
    /// Wave A Chat execution, ask-only guard & Rust CPM dry-run diff routes
    HubChat(chat::HubChatOp),
}

/// method, pattern source, signed in, Rust handler
#[rustfmt::skip]
pub const NODE_ROUTES: [(&str, &str, bool, Option<Port>); 233] = [
    ("GET", r#"^\/health$"#, false, Some(Port::Health)),
    ("POST", r#"^\/api\/auth\/link$"#, false, Some(Port::AuthLink)),
    ("POST", r#"^\/api\/auth\/signin$"#, false, Some(Port::AuthSignin)),
    ("POST", r#"^\/api\/auth\/code$"#, false, Some(Port::AuthCode)),
    ("GET", r#"^\/api\/auth\/config$"#, false, Some(Port::AuthConfig)),
    ("GET", r#"^\/api\/auth\/google\/start$"#, false, Some(Port::GoogleStart)),
    ("GET", r#"^\/api\/auth\/google\/callback$"#, false, Some(Port::GoogleCallback)),
    ("POST", r#"^\/api\/auth\/password\/reset$"#, false, Some(Port::PasswordReset)),
    ("POST", r#"^\/api\/auth\/password\/set$"#, false, Some(Port::PasswordSet)),
    ("POST", r#"^\/api\/auth\/signup$"#, false, Some(Port::Signup)),
    ("POST", r#"^\/api\/auth\/login$"#, false, Some(Port::Login)),
    ("POST", r#"^\/api\/auth\/signout$"#, false, Some(Port::Signout)),
    ("GET", r#"^\/api\/auth\/me$"#, true, Some(Port::Me)),
    ("GET", r#"^\/api\/auth\/gate$"#, true, Some(Port::Gate)),
    ("POST", r#"^\/api\/orgs$"#, true, Some(Port::OrgCreate)),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/members$"#, true, Some(Port::Members)),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/invites$"#, true, Some(Port::Invites)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/invites$"#, true, Some(Port::Invite)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/invites\/resend$"#, true, Some(Port::InviteResend)),
    ("PUT", r#"^\/api\/orgs\/([\w-]+)\/members\/([\w-]+)$"#, true, Some(Port::SetRole)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/members\/([\w-]+)\/deactivate$"#, true, Some(Port::Deactivate)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/members\/([\w-]+)\/reactivate$"#, true, Some(Port::Reactivate)),
    ("POST", r#"^\/api\/invites\/accept$"#, true, Some(Port::InviteAccept)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/signoff$"#, true, Some(Port::Signoff)),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/records\/([a-z]+)$"#, true, Some(Port::Records(records::Op::List))),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/records\/([a-z]+)\/([\w.:-]+)$"#, true, Some(Port::Records(records::Op::Get))),
    ("PUT", r#"^\/api\/orgs\/([\w-]+)\/records\/([a-z]+)\/([\w.:-]+)$"#, true, Some(Port::Records(records::Op::Put))),
    ("DELETE", r#"^\/api\/orgs\/([\w-]+)\/records\/([a-z]+)\/([\w.:-]+)$"#, true, Some(Port::Records(records::Op::Delete))),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/projects\/([\w-]+)\/access$"#, true, Some(Port::Records(records::Op::Access))),
    ("PUT", r#"^\/api\/orgs\/([\w-]+)\/projects\/([\w-]+)\/access\/([\w-]+)$"#, true, Some(Port::Records(records::Op::Grant))),
    ("DELETE", r#"^\/api\/orgs\/([\w-]+)\/projects\/([\w-]+)\/access\/([\w-]+)$"#, true, Some(Port::Records(records::Op::Revoke))),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/project-folders$"#, true, Some(Port::Folders(folders::Op::List))),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/project-folders$"#, true, Some(Port::Folders(folders::Op::Create))),
    ("PATCH", r#"^\/api\/orgs\/([\w-]+)\/project-folders\/([\w-]+)$"#, true, Some(Port::Folders(folders::Op::Rename))),
    ("DELETE", r#"^\/api\/orgs\/([\w-]+)\/project-folders\/([\w-]+)$"#, true, Some(Port::Folders(folders::Op::Delete))),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/project-folders\/([\w-]+)\/share$"#, true, Some(Port::Folders(folders::Op::Share))),
    ("PUT", r#"^\/api\/orgs\/([\w-]+)\/projects\/([\w-]+)\/folder$"#, true, Some(Port::Folders(folders::Op::Move))),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/export$"#, true, Some(Port::Export)),
    ("DELETE", r#"^\/api\/orgs\/([\w-]+)\/members\/([\w-]+)$"#, true, Some(Port::DeleteUser)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/usage$"#, true, Some(Port::UsageReport)),
    ("GET", r#"^\/ops$"#, true, Some(Port::OpsPage)),
    ("GET", r#"^\/api\/ops\/usage$"#, true, Some(Port::OpsUsage)),
    ("GET", r#"^\/api\/ops\/usage\.csv$"#, true, Some(Port::OpsCsv)),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/plan$"#, true, Some(Port::PlanGet)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/plan\/import$"#, true, Some(Port::PlanImport)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/plan\/(archive|unarchive)$"#, true, Some(Port::PlanToggle)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/plan\/preview$"#, true, Some(Port::PlanPreview)),
    ("GET", r#"^\/api\/admin\/plans$"#, true, Some(Port::AdminPlans)),
    ("PUT", r#"^\/api\/admin\/plans\/([\w-]+)$"#, true, Some(Port::AdminPlanSet)),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/billing\/quote$"#, true, Some(Port::BillingQuote)),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/billing$"#, true, Some(Port::BillingGet)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/billing\/checkout$"#, true, Some(Port::BillingCheckout)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/billing\/cancel$"#, true, Some(Port::BillingCancel)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/billing\/resume$"#, true, Some(Port::BillingResume)),
    ("POST", r#"^\/api\/webhooks\/billing\/(sandbox|xendit|paddle)$"#, false, Some(Port::BillingWebhook)),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/audit$"#, true, Some(Port::AuditList)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/audit$"#, true, Some(Port::AuditAdd)),
    ("POST", r#"^\/api\/ops\/orgs\/([\w-]+)\/read$"#, true, Some(Port::OpsRead)),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/projects\/([\w-]+)\/support$"#, true, Some(Port::SupportGet)),
    ("PUT", r#"^\/api\/orgs\/([\w-]+)\/projects\/([\w-]+)\/support$"#, true, Some(Port::SupportSet)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/reports\/pdf$"#, true, Some(Port::ReportsPdf)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/scripts\/run$"#, false, Some(Port::Scripts(scripts::Op::Run))),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/workflows\/([\w.:-]+)\/run$"#, false, Some(Port::Scripts(scripts::Op::WorkflowRun))),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/tokens$"#, true, Some(Port::Scripts(scripts::Op::TokensList))),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/tokens$"#, true, Some(Port::Scripts(scripts::Op::TokensCreate))),
    ("DELETE", r#"^\/api\/orgs\/([\w-]+)\/tokens\/([\w-]+)$"#, true, Some(Port::Scripts(scripts::Op::TokensRevoke))),
    ("GET", r#"^\/api\/openapi\.json$"#, false, Some(Port::Scripts(scripts::Op::OpenApi))),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/mcp$"#, false, Some(Port::Mcp)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/engine\/run$"#, true, Some(Port::EngineRun)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/spider\/run$"#, true, Some(Port::Spider(spider::Op::Run))),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/spider\/instances$"#, true, Some(Port::Spider(spider::Op::List))),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/spider\/instances$"#, true, Some(Port::Spider(spider::Op::Create))),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/spider\/instances\/([\w-]+)\/run$"#, true, Some(Port::Spider(spider::Op::InstanceRun))),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/spider\/instances\/([\w-]+)\/switch$"#, true, Some(Port::Spider(spider::Op::Switch))),
    ("DELETE", r#"^\/api\/orgs\/([\w-]+)\/spider\/instances\/([\w-]+)$"#, true, Some(Port::Spider(spider::Op::Close))),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/transport\/status$"#, true, Some(Port::Transport(transport::Op::Status))),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/transport\/ftp$"#, true, Some(Port::Transport(transport::Op::Ftp))),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/transport\/sftp$"#, true, Some(Port::Transport(transport::Op::Sftp))),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/sso$"#, true, Some(Port::SsoGet)),
    ("PUT", r#"^\/api\/orgs\/([\w-]+)\/sso$"#, true, Some(Port::SsoSet)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/sso\/test$"#, true, Some(Port::SsoTest)),
    ("DELETE", r#"^\/api\/orgs\/([\w-]+)\/sso$"#, true, Some(Port::SsoRemove)),
    ("GET", r#"^\/api\/auth\/sso\/start$"#, false, Some(Port::SsoStart)),
    ("POST", r#"^\/api\/auth\/sso\/callback$"#, false, Some(Port::SsoCallback)),
    ("POST", r#"^\/api\/alerts\/inbound$"#, false, Some(Port::InboundMail)),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/alerts\/inbox$"#, true, Some(Port::InboundInbox)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/alerts\/inbox\/take$"#, true, Some(Port::InboundTake)),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/connectors$"#, true, Some(Port::ConnectorList)),
    ("PUT", r#"^\/api\/orgs\/([\w-]+)\/connectors\/([a-z0-9-]{1,40})$"#, true, Some(Port::ConnectorSave)),
    ("DELETE", r#"^\/api\/orgs\/([\w-]+)\/connectors\/([a-z0-9-]{1,40})$"#, true, Some(Port::ConnectorRemove)),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/extensions\/([a-z0-9-]+\.[a-z0-9.-]+)\/runs$"#, true, Some(Port::ExtRuns)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/extensions\/([a-z0-9-]+\.[a-z0-9.-]+)\/runs\/([a-z][a-z0-9_-]{0,39})$"#, true, Some(Port::ExtRunNow)),
    ("POST", r#"^\/api\/triggers\/extensions$"#, false, Some(Port::TriggerExtensions)),
    ("POST", r#"^\/api\/triggers\/([\w-]+)$"#, false, Some(Port::TriggerFire)),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/triggers$"#, true, Some(Port::TriggerList)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/triggers\/take$"#, true, Some(Port::TriggerTake)),
    ("GET", r#"^\/api\/licence\/status$"#, false, Some(Port::LicenceStatus)),
    ("POST", r#"^\/api\/licence\/check$"#, false, Some(Port::LicenceCheck)),
    ("GET", r#"^\/api\/(agents\/cli(\/.*)?|fs\/(pick-folder|grants|list|read))$"#, false, Some(Port::LocalOnly)),
    ("POST", r#"^\/api\/(agents\/cli(\/.*)?|fs\/(pick-folder|grants|list|read))$"#, false, Some(Port::LocalOnly)),
    ("PUT", r#"^\/api\/(agents\/cli(\/.*)?|fs\/(pick-folder|grants|list|read))$"#, false, Some(Port::LocalOnly)),
    ("DELETE", r#"^\/api\/(agents\/cli(\/.*)?|fs\/(pick-folder|grants|list|read))$"#, false, Some(Port::LocalOnly)),
    ("GET", r#"^\/v1\/apps\/release_info$"#, false, Some(Port::ReleaseInfo)),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/extensions$"#, true, Some(Port::Ext(extensions::Op::List))),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/extensions\/policy$"#, true, Some(Port::Ext(extensions::Op::Policy))),
    ("PUT", r#"^\/api\/orgs\/([\w-]+)\/extensions\/policy$"#, true, Some(Port::Ext(extensions::Op::SetPolicy))),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/extensions\/updates$"#, true, Some(Port::Ext(extensions::Op::Updates))),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/extensions\/([a-z0-9-]+\.[a-z0-9.-]+)\/versions$"#, true, Some(Port::Ext(extensions::Op::Versions))),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/extensions\/([a-z0-9-]+\.[a-z0-9.-]+)\/versions$"#, true, Some(Port::Ext(extensions::Op::CreateVersion))),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/extensions\/([a-z0-9-]+\.[a-z0-9.-]+)\/versions\/([\w.-]+)$"#, true, Some(Port::Ext(extensions::Op::Version))),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/extensions\/([a-z0-9-]+\.[a-z0-9.-]+)\/deploy$"#, true, Some(Port::Ext(extensions::Op::Deploy))),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/extensions\/([a-z0-9-]+\.[a-z0-9.-]+)\/rollback$"#, true, Some(Port::Ext(extensions::Op::Rollback))),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/extensions\/([a-z0-9-]+\.[a-z0-9.-]+)\/fork$"#, true, Some(Port::Ext(extensions::Op::Fork))),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/extensions\/([a-z0-9-]+\.[a-z0-9.-]+)\/restore$"#, true, Some(Port::Ext(extensions::Op::Restore))),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/extensions\/([a-z0-9-]+\.[a-z0-9.-]+)\/export$"#, true, Some(Port::Ext(extensions::Op::Export))),
    ("DELETE", r#"^\/api\/orgs\/([\w-]+)\/extensions\/([a-z0-9-]+\.[a-z0-9.-]+)$"#, true, Some(Port::Ext(extensions::Op::Remove))),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/extensions\/([a-z0-9-]+\.[a-z0-9.-]+)\/storage\/([\w.:-]{1,80})$"#, true, Some(Port::Ext(extensions::Op::GetData))),
    ("PUT", r#"^\/api\/orgs\/([\w-]+)\/extensions\/([a-z0-9-]+\.[a-z0-9.-]+)\/storage\/([\w.:-]{1,80})$"#, true, Some(Port::Ext(extensions::Op::PutData))),
    ("GET", r#"^\/api\/extensions\/kill-list$"#, true, Some(Port::Ext(extensions::Op::KillList))),
    ("POST", r#"^\/api\/extensions\/kill-list$"#, true, Some(Port::Ext(extensions::Op::Kill))),
    ("DELETE", r#"^\/api\/extensions\/kill-list\/([a-z0-9-]+\.[a-z0-9.-]+)$"#, true, Some(Port::Ext(extensions::Op::Unkill))),
    ("GET", r#"^\/api\/store\/me$"#, true, Some(Port::Store(publicstore::Op::Me))),
    ("PUT", r#"^\/api\/store\/me$"#, true, Some(Port::Store(publicstore::Op::SaveAuthor))),
    ("PUT", r#"^\/api\/store\/authors\/([a-z0-9-]+)\/verified$"#, true, Some(Port::Store(publicstore::Op::Verify))),
    ("POST", r#"^\/api\/store\/submissions$"#, true, Some(Port::Store(publicstore::Op::Submit))),
    ("GET", r#"^\/api\/store\/submissions$"#, true, Some(Port::Store(publicstore::Op::Mine))),
    ("GET", r#"^\/api\/store\/review$"#, true, Some(Port::Store(publicstore::Op::Queue))),
    ("POST", r#"^\/api\/store\/submissions\/(\d+)\/review$"#, true, Some(Port::Store(publicstore::Op::Review))),
    ("GET", r#"^\/api\/store\/listings$"#, true, Some(Port::Store(publicstore::Op::Listings))),
    ("GET", r#"^\/api\/store\/listings\/([a-z0-9-]+\.[a-z0-9.-]+)$"#, true, Some(Port::Store(publicstore::Op::Listing))),
    ("GET", r#"^\/api\/store\/listings\/([a-z0-9-]+\.[a-z0-9.-]+)\/versions\/([\w.-]+)$"#, true, Some(Port::Store(publicstore::Op::Version))),
    ("POST", r#"^\/api\/store\/listings\/([a-z0-9-]+\.[a-z0-9.-]+)\/ratings$"#, true, Some(Port::Store(publicstore::Op::Rate))),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/store\/install$"#, true, Some(Port::Store(publicstore::Op::Install))),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/store\/updates$"#, true, Some(Port::Store(publicstore::Op::Updates))),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/reports\/share$"#, true, Some(Port::Share)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/client-link$"#, true, Some(Port::ClientLink(clientlink::Op::Create))),
    ("DELETE", r#"^\/api\/orgs\/([\w-]+)\/client-link\/([A-Za-z0-9]+)$"#, true, Some(Port::ClientLink(clientlink::Op::Revoke))),
    ("GET", r#"^\/api\/client-link\/([A-Za-z0-9]+)\/comments$"#, false, Some(Port::ClientLink(clientlink::Op::List))),
    ("POST", r#"^\/api\/client-link\/([A-Za-z0-9]+)\/comments$"#, false, Some(Port::ClientLink(clientlink::Op::Comment))),
    ("GET", r#"^\/r\/([A-Za-z0-9]+)$"#, false, Some(Port::ClientLink(clientlink::Op::Page))),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/review-links$"#, true, Some(Port::ReviewLink(reviewlinks::Op::Create))),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/review-links$"#, true, Some(Port::ReviewLink(reviewlinks::Op::List))),
    ("DELETE", r#"^\/api\/orgs\/([\w-]+)\/review-links\/([\w-]+)$"#, true, Some(Port::ReviewLink(reviewlinks::Op::Revoke))),
    ("GET", r#"^\/api\/review-links\/([a-f0-9]{64})$"#, false, Some(Port::ReviewLink(reviewlinks::Op::Read))),
    ("GET", r#"^\/api\/ops\/security$"#, true, Some(Port::OpsSecurity)),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/comments$"#, true, Some(Port::Comments)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/comments$"#, true, Some(Port::CommentAdd)),
    ("DELETE", r#"^\/api\/orgs\/([\w-]+)\/comments\/(\d+)$"#, true, Some(Port::CommentRemove)),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/feed$"#, true, Some(Port::Feed)),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/access-requests$"#, true, Some(Port::AccessRequests)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/access-requests$"#, true, Some(Port::AccessRequest)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/access-requests\/(\d+)\/(approve|refuse)$"#, true, Some(Port::AccessDecide)),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/presence$"#, true, Some(Port::Presence)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/presence$"#, true, Some(Port::Heartbeat)),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/stream$"#, true, Some(Port::Stream)),
    ("GET", r#"^\/api\/challenge$"#, true, Some(Port::ChallengeList)),
    ("GET", r#"^\/api\/challenge\/([a-z0-9]{1,20})\/board$"#, true, Some(Port::ChallengeBoard)),
    ("POST", r#"^\/api\/challenge\/([a-z0-9]{1,20})\/entries$"#, true, Some(Port::ChallengeSubmit)),
    ("GET", r#"^\/api\/feedback\/export$"#, true, Some(Port::Feedback(crate::feedback::Op::Export))),
    ("GET", r#"^\/api\/feedback$"#, true, Some(Port::Feedback(crate::feedback::Op::List))),
    ("POST", r#"^\/api\/feedback$"#, true, Some(Port::Feedback(crate::feedback::Op::Send))),
    ("PATCH", r#"^\/api\/feedback\/(FB-[0-9a-f]{12})$"#, true, Some(Port::Feedback(crate::feedback::Op::Status))),
    ("GET", r#"^\/api\/skills$"#, true, Some(Port::Skills(skills::Op::Get))),
    ("PUT", r#"^\/api\/skills$"#, true, Some(Port::Skills(skills::Op::PutPrefs))),
    ("POST", r#"^\/api\/skills\/own$"#, true, Some(Port::Skills(skills::Op::Create))),
    ("PUT", r#"^\/api\/skills\/own\/([a-z0-9][a-z0-9-]{0,59})$"#, true, Some(Port::Skills(skills::Op::Update))),
    ("DELETE", r#"^\/api\/skills\/own\/([a-z0-9][a-z0-9-]{0,59})$"#, true, Some(Port::Skills(skills::Op::Remove))),
    ("GET", r#"^\/api\/community\/me$"#, true, Some(Port::CmMe)),
    ("GET", r#"^\/api\/community\/channels$"#, true, Some(Port::CmChannels)),
    ("GET", r#"^\/api\/community\/posts$"#, true, Some(Port::CmPosts)),
    ("POST", r#"^\/api\/community\/posts$"#, true, Some(Port::CmPostAdd)),
    ("GET", r#"^\/api\/community\/posts\/(\d+)$"#, true, Some(Port::CmPost)),
    ("POST", r#"^\/api\/community\/posts\/(\d+)$"#, true, Some(Port::CmPostEdit)),
    ("POST", r#"^\/api\/community\/posts\/(\d+)\/comments$"#, true, Some(Port::CmComment)),
    ("POST", r#"^\/api\/community\/posts\/(\d+)\/react$"#, true, Some(Port::CmReact)),
    ("POST", r#"^\/api\/community\/posts\/(\d+)\/accept$"#, true, Some(Port::CmAccept)),
    ("PUT", r#"^\/api\/community\/posts\/(\d+)\/status$"#, true, Some(Port::CmStatus)),
    ("GET", r#"^\/api\/community\/subscriptions$"#, true, Some(Port::CmSubs)),
    ("POST", r#"^\/api\/community\/subscriptions$"#, true, Some(Port::CmSubscribe)),
    ("DELETE", r#"^\/api\/community\/subscriptions$"#, true, Some(Port::CmUnsubscribe)),
    ("POST", r#"^\/api\/community\/reports$"#, true, Some(Port::CmReport)),
    ("GET", r#"^\/api\/community\/notifications$"#, true, Some(Port::CmNotes)),
    ("POST", r#"^\/api\/community\/notifications\/read$"#, true, Some(Port::CmNotesRead)),
    ("GET", r#"^\/api\/community\/mod\/reports$"#, true, Some(Port::CmModReports)),
    ("POST", r#"^\/api\/community\/posts\/(\d+)\/mod$"#, true, Some(Port::CmModPost)),
    ("POST", r#"^\/api\/community\/comments\/(\d+)\/mod$"#, true, Some(Port::CmModComment)),
    ("POST", r#"^\/api\/community\/reports\/(\d+)\/resolve$"#, true, Some(Port::CmResolve)),
    ("GET", r#"^\/api\/community\/audit$"#, true, Some(Port::CmAudit)),
    ("POST", r#"^\/api\/community\/sync$"#, true, Some(Port::CmSync)),
    ("POST", r#"^\/api\/community\/release-notes\/sync$"#, true, Some(Port::CmReleaseNotesSync)),
    ("GET", r#"^\/api\/community\/test-it$"#, true, Some(Port::CmTestIt)),
    ("PUT", r#"^\/api\/community\/test-it$"#, true, Some(Port::CmTestItSet)),
    ("GET", r#"^\/api\/tenant$"#, false, Some(Port::Tenant(tenanthost::Op::Info))),
    ("PUT", r#"^\/api\/orgs\/([\w-]+)\/subdomain$"#, true, Some(Port::Tenant(tenanthost::Op::Set))),
    ("GET", r#"^\/api\/v1\/orgs\/([\w-]+)\/schedules$"#, false, Some(Port::V1Schedules)),
    ("GET", r#"^\/api\/v1\/orgs\/([\w-]+)\/schedules\/([\w.:-]+)$"#, false, Some(Port::V1Schedule)),
    ("GET", r#"^\/api\/v1\/orgs\/([\w-]+)\/schedules\/([\w.:-]+)\/alerts$"#, false, Some(Port::V1Alerts)),
    ("GET", r#"^\/api\/v1\/orgs\/([\w-]+)\/change-sets$"#, false, Some(Port::V1ChangeSets)),
    ("GET", r#"^\/api\/v1\/orgs\/([\w-]+)\/reports$"#, false, Some(Port::V1Reports)),
    ("GET", r#"^\/api\/orgs\/([\w-]+)\/webhooks$"#, true, Some(Port::HookList)),
    ("POST", r#"^\/api\/orgs\/([\w-]+)\/webhooks$"#, true, Some(Port::HookAdd)),
    ("DELETE", r#"^\/api\/orgs\/([\w-]+)\/webhooks\/(\d+)$"#, true, Some(Port::HookDelete)),
    ("GET", r#"^\/api\/ai\/shell\/me$"#, true, Some(Port::ChatMe)),
    ("PUT", r#"^\/api\/ai\/shell\/me$"#, true, Some(Port::ChatMePut)),
    ("GET", r#"^\/api\/ai\/shell\/models$"#, true, Some(Port::ChatModels)),
    ("POST", r#"^\/api\/ai\/shell\/turn$"#, true, Some(Port::ChatTurn)),
    ("GET", r#"^\/api\/ai\/shell\/wallet$"#, true, Some(Port::ChatWallet)),
    ("POST", r#"^\/api\/ai\/shell\/topup$"#, true, Some(Port::ChatTopup)),
    ("GET", r#"^\/api\/ai\/shell\/topup\/([\w-]+)$"#, true, Some(Port::ChatTopupStatus)),
    ("GET", r#"^\/api\/ai\/shell\/usage$"#, true, Some(Port::ChatUsage)),
    ("GET", r#"^\/api\/ai\/shell\/usage\/runs$"#, true, Some(Port::ChatUsageRuns)),
    ("GET", r#"^\/api\/ai\/shell\/usage\.csv$"#, true, Some(Port::ChatUsageCsv)),
    ("GET", r#"^\/api\/ai\/setup$"#, true, Some(Port::AiSetupGet)),
    ("PUT", r#"^\/api\/ai\/setup$"#, true, Some(Port::AiSetupPut)),
    ("POST", r#"^\/api\/ai\/setup\/test$"#, true, Some(Port::AiSetupTest)),
    ("POST", r#"^\/api\/recreate\/link$"#, true, Some(Port::RecreateLink)),
    ("GET", r#"^\/api\/ai\/usage$"#, true, Some(Port::AiUsage)),
    ("POST", r#"^\/api\/ai\/chat$"#, true, Some(Port::AiChat)),
    ("POST", r#"^\/api\/page-agent\/step$"#, true, Some(Port::PageAgentStep)),
    ("GET", r#"^\/api\/admin\/people$"#, true, Some(Port::People(crate::people::Op::People))),
    ("POST", r#"^\/api\/admin\/people$"#, true, Some(Port::People(crate::people::Op::Add))),
    ("PUT", r#"^\/api\/admin\/people\/([\w-]{1,80})\/password$"#, true, Some(Port::People(crate::people::Op::Password))),
    ("PUT", r#"^\/api\/admin\/people\/([\w-]{1,80})\/ai$"#, true, Some(Port::People(crate::people::Op::SetAi))),
    ("DELETE", r#"^\/api\/admin\/people\/([\w-]{1,80})$"#, true, Some(Port::People(crate::people::Op::Remove))),
    ("GET", r#"^\/api\/admin\/access-log\/export$"#, true, Some(Port::People(crate::people::Op::Export))),
    ("GET", r#"^\/api\/admin\/access-log$"#, true, Some(Port::People(crate::people::Op::Log))),
    ("GET", r#"^\/api\/admin\/users$"#, true, Some(Port::SharedAccess(crate::shared_access::Op::List))),
    ("POST", r#"^\/api\/admin\/users$"#, true, Some(Port::SharedAccess(crate::shared_access::Op::Add))),
    ("POST", r#"^\/api\/admin\/users\/([\w-]{1,80})\/reset$"#, true, Some(Port::SharedAccess(crate::shared_access::Op::Reset))),
    ("PATCH", r#"^\/api\/admin\/users\/([\w-]{1,80})$"#, true, Some(Port::SharedAccess(crate::shared_access::Op::Change))),
    ("DELETE", r#"^\/api\/admin\/users\/([\w-]{1,80})$"#, true, Some(Port::SharedAccess(crate::shared_access::Op::Remove))),
    ("GET", r#"^\/api\/admin\/log$"#, true, Some(Port::SharedAccess(crate::shared_access::Op::Log))),
    ("GET", r#"^\/api\/admin\/parts$"#, true, Some(Port::SharedAccess(crate::shared_access::Op::Parts))),
];

/// One compiled route.
#[derive(Debug)]
pub struct Route {
    /// HTTP method, upper case.
    pub method: &'static str,
    /// The JS pattern source.
    pub pattern: &'static str,
    re: Regex,
    /// The route needs a signed-in user (401 `Sign in first.` without one).
    pub signed_in: bool,
    /// The Rust handler, `None` while the route answers 501.
    pub port: Option<Port>,
}

impl Route {
    /// True when the pattern matches the path (`re.exec(path)`).
    pub fn matches(&self, path: &str) -> bool {
        self.re.is_match(path.as_bytes())
    }
    /// `m`: the whole match and the capture groups (`''` for a group that did not take part).
    pub fn captures(&self, path: &str) -> Vec<String> {
        self.re
            .captures(path.as_bytes())
            .map_or_else(Vec::new, |c| {
                c.iter()
                    .map(|g| {
                        g.map_or_else(String::new, |g| {
                            String::from_utf8_lossy(g.as_bytes()).into_owned()
                        })
                    })
                    .collect()
            })
    }
}

/// Compiles [`NODE_ROUTES`]; an error names a pattern the regex engine refuses.
pub fn compile() -> Result<Vec<Route>, regex::Error> {
    NODE_ROUTES
        .iter()
        .map(|&(method, pattern, signed_in, port)| {
            Ok(Route {
                method,
                pattern,
                re: js_regex(pattern)?,
                signed_in,
                port,
            })
        })
        .collect()
}

/// Dev-only sandbox payment routes mounted when `SOLV_PAY_SANDBOX=1` and `NODE_ENV != production`.
pub(crate) fn sandbox_routes() -> Result<Vec<Route>, regex::Error> {
    let rows = [
        (
            "GET",
            r#"^\/api\/ai\/shell\/sandbox-pay\/([\w-]+)$"#,
            true,
            Some(Port::ChatSandboxPayGet),
        ),
        (
            "POST",
            r#"^\/api\/ai\/shell\/sandbox-pay\/([\w-]+)$"#,
            true,
            Some(Port::ChatSandboxPayPost),
        ),
    ];
    rows.iter()
        .map(|&(method, pattern, signed_in, port)| {
            Ok(Route {
                method,
                pattern,
                re: js_regex(pattern)?,
                signed_in,
                port,
            })
        })
        .collect()
}

pub(crate) fn slv_workspace_routes() -> Result<Vec<Route>, regex::Error> {
    use slv_workspace::Op;
    let rows = [
        (
            "GET",
            r#"^\/api\/orgs\/([\w-]+)\/shared-dicts$"#,
            true,
            Some(Port::SlvWorkspace(Op::SharedDictsGet)),
        ),
        (
            "PUT",
            r#"^\/api\/orgs\/([\w-]+)\/shared-dicts$"#,
            true,
            Some(Port::SlvWorkspace(Op::SharedDictsPut)),
        ),
        (
            "POST",
            r#"^\/api\/orgs\/([\w-]+)\/shared-dicts\/migrate$"#,
            true,
            Some(Port::SlvWorkspace(Op::SharedDictsMigrate)),
        ),
        (
            "POST",
            r#"^\/api\/orgs\/([\w-]+)\/shared-dicts\/delete-check$"#,
            true,
            Some(Port::SlvWorkspace(Op::SharedDictsDeleteCheck)),
        ),
        (
            "GET",
            r#"^\/api\/orgs\/([\w-]+)\/eps$"#,
            true,
            Some(Port::SlvWorkspace(Op::EpsGet)),
        ),
        (
            "PUT",
            r#"^\/api\/orgs\/([\w-]+)\/eps$"#,
            true,
            Some(Port::SlvWorkspace(Op::EpsPut)),
        ),
    ];
    rows.iter()
        .map(|&(method, pattern, signed_in, port)| {
            Ok(Route {
                method,
                pattern,
                re: js_regex(pattern)?,
                signed_in,
                port,
            })
        })
        .collect()
}

pub(crate) fn agent_hub_routes() -> Result<Vec<Route>, regex::Error> {
    use ai::HubOp;
    use chat::HubChatOp;
    use mcp::ClientOp;
    use skills::Op as SkillOp;
    let rows = [
        (
            "POST",
            r#"^\/api\/ai\/providers\/discover-local$"#,
            true,
            Some(Port::AiHub(HubOp::DiscoverLocal)),
        ),
        (
            "POST",
            r#"^\/api\/ai\/providers\/([a-z0-9][a-z0-9-]{0,40})\/test$"#,
            true,
            Some(Port::AiHub(HubOp::ProviderTest)),
        ),
        (
            "POST",
            r#"^\/api\/ai\/providers\/([a-z0-9][a-z0-9-]{0,40})\/disconnect$"#,
            true,
            Some(Port::AiHub(HubOp::ProviderDisconnect)),
        ),
        (
            "GET",
            r#"^\/api\/ai\/permissions$"#,
            true,
            Some(Port::AiHub(HubOp::PermissionsGet)),
        ),
        (
            "PUT",
            r#"^\/api\/ai\/permissions$"#,
            true,
            Some(Port::AiHub(HubOp::PermissionsPut)),
        ),
        (
            "GET",
            r#"^\/api\/ai\/memory$"#,
            true,
            Some(Port::AiHub(HubOp::MemoryGet)),
        ),
        (
            "PUT",
            r#"^\/api\/ai\/memory$"#,
            true,
            Some(Port::AiHub(HubOp::MemoryPut)),
        ),
        (
            "POST",
            r#"^\/api\/ai\/memory\/rebuild$"#,
            true,
            Some(Port::AiHub(HubOp::MemoryRebuild)),
        ),
        (
            "GET",
            r#"^\/api\/ai\/doctor$"#,
            true,
            Some(Port::AiHub(HubOp::Doctor)),
        ),
        (
            "POST",
            r#"^\/api\/ai\/doctor\/run$"#,
            true,
            Some(Port::AiHub(HubOp::Doctor)),
        ),
        (
            "GET",
            r#"^\/api\/mcp\/clients$"#,
            true,
            Some(Port::McpClients(ClientOp::List)),
        ),
        (
            "POST",
            r#"^\/api\/mcp\/clients\/([a-z0-9][a-z0-9-]{0,40})\/connect$"#,
            true,
            Some(Port::McpClients(ClientOp::Connect)),
        ),
        (
            "POST",
            r#"^\/api\/mcp\/clients\/([a-z0-9][a-z0-9-]{0,40})\/disconnect$"#,
            true,
            Some(Port::McpClients(ClientOp::Disconnect)),
        ),
        (
            "POST",
            r#"^\/api\/mcp\/clients\/([a-z0-9][a-z0-9-]{0,40})\/test$"#,
            true,
            Some(Port::McpClients(ClientOp::Test)),
        ),
        (
            "GET",
            r#"^\/api\/skills\/playbooks$"#,
            true,
            Some(Port::Skills(SkillOp::PlaybooksGet)),
        ),
        (
            "POST",
            r#"^\/api\/skills\/playbooks$"#,
            true,
            Some(Port::Skills(SkillOp::PlaybookCreate)),
        ),
        (
            "PUT",
            r#"^\/api\/skills\/playbooks\/([a-z0-9][a-z0-9-]{0,59})$"#,
            true,
            Some(Port::Skills(SkillOp::PlaybookUpdate)),
        ),
        (
            "DELETE",
            r#"^\/api\/skills\/playbooks\/([a-z0-9][a-z0-9-]{0,59})$"#,
            true,
            Some(Port::Skills(SkillOp::PlaybookDelete)),
        ),
        (
            "POST",
            r#"^\/api\/chat\/execute$"#,
            true,
            Some(Port::HubChat(HubChatOp::Execute)),
        ),
        (
            "POST",
            r#"^\/api\/chat\/dry-run$"#,
            true,
            Some(Port::HubChat(HubChatOp::DryRun)),
        ),
        (
            "POST",
            r#"^\/api\/chat\/apply-diff$"#,
            true,
            Some(Port::HubChat(HubChatOp::ApplyDiff)),
        ),
    ];
    rows.iter()
        .map(|&(method, pattern, signed_in, port)| {
            Ok(Route {
                method,
                pattern,
                re: js_regex(pattern)?,
                signed_in,
                port,
            })
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_pattern_compiles_and_all_233_are_ported() {
        let r = compile().unwrap();
        assert_eq!(r.len(), 233);
        assert_eq!(r.iter().filter(|x| x.port.is_some()).count(), 233);
        let set_role = r.iter().find(|x| x.port == Some(Port::SetRole)).unwrap();
        assert_eq!(
            set_role.captures("/api/orgs/7/members/u-1"),
            vec!["/api/orgs/7/members/u-1", "7", "u-1"]
        );
        let first = |m: &str, p: &str| {
            r.iter()
                .find(|x| x.method == m && x.matches(p))
                .map(|x| x.pattern)
        };
        assert_eq!(first("GET", "/health"), Some(r"^\/health$"));
        assert_eq!(first("GET", "/health/"), None);
        assert_eq!(
            first("GET", "/api/orgs/a-1/members"),
            Some(r"^\/api\/orgs\/([\w-]+)\/members$")
        );
        assert_eq!(
            first("GET", "/api/orgs/\u{e9}/members"),
            None,
            "JS \\w is ASCII"
        );
        assert_eq!(
            first("GET", "/api/feedback/export"),
            Some(r"^\/api\/feedback\/export$")
        );
        assert_eq!(
            first("PATCH", "/api/feedback/FB-0123456789ab"),
            Some(r"^\/api\/feedback\/(FB-[0-9a-f]{12})$")
        );
        assert_eq!(first("PATCH", "/api/feedback/FB-0123"), None);
    }
}
