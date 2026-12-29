//! Rust port of the Solvarium Node API (`server/`), RS-SVC.2 slice 0: the request pipeline of `server/index.mjs`, the SQLite layer of
//! `server/db/` with the shared migration files, the rate limits and headers of `server/hardening.mjs`, the CSRF guard of
//! `server/guard.mjs`, the tenant host of `server/tenantHost.mjs`, and two routes (GET /health, GET /api/auth/config). Every other
//! route of the Node table answers 501 `Not ported to Rust yet.` until its slice lands (plan: docs/roadmap/rust-server.md).
//! The Node modules stay the reference: `app/scripts/test-server-rs.mjs` runs both servers side by side and compares the answers.

pub mod account;
pub mod audit;
pub mod auth;
pub mod billing;
pub mod bridge;
mod bridge_native;
pub mod bridge_oauth;
pub mod challenge;
pub mod collab;
pub mod community;
pub mod config;
pub mod connectors;
pub mod crypto;
pub mod db;
pub mod desktop_update;
pub mod egress;
pub mod feedback;
pub mod google;
pub mod guard;
pub mod handlers;
pub mod hardening;
pub mod inbound;
pub mod js;
pub mod jsvalue;
pub mod licence;
pub mod local_planner;
pub mod mail;
pub mod migrate;
pub mod ops;
pub mod outbound;
pub mod people;
pub mod pipeline;
pub mod plans;
pub mod publicapi;
pub mod releases;
pub mod routes;
pub mod session;
pub mod shared_access;
pub mod solver_plugins;
pub mod sso;
pub mod static_serve;
pub mod tenant;
pub mod triggers;
pub mod usage;
pub mod zip;
