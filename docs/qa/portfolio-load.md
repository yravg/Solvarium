# Local portfolio record load, 23 December 2026

From app on Node 24 run `node scripts/test-portfolio-load.mjs`. Eight authenticated sessions (two owners and six editors) use loopback HTTP, an in-memory mailer and a fresh SQLite database in the Node reference server. Each performs 250 serial PUT/GET pairs concurrent with the seven others. The two tenants reuse IDs. Every session checks all 1,000 project names in its own list and is denied list, read and write access to the other tenant.

One local run: 2,000 pairs in 713 ms, median 2.30 ms, p95 7.13 ms per pair. Slowest of eight concurrent lists: 21.87 ms. Setup and list checks are outside pair timings. These are small synthetic metadata records, not schedule recalculation, same-row contention, Rust service capacity, a server portfolio KPI roll-up, or a production SLA.
