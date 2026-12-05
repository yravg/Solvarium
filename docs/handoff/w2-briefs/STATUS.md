# Clausarium week port wave 2: landed (2026-12-05)

Continue prompt: repo claus-w2 worktree, branch claude/claus-week-port-w2 (ahead of origin by the commits below; not pushed). Read docs/handoff/clausarium-week-port.md. Wave 2 rows A-H are committed. Next is a Postgres run and a Docker build, then the known reds that are outside this port.

- `db217ea3a` clickable CLI menus, header deck collapse, phone cards and a read-only Gantt (rows A, D, G).
- `9a1315265` mentions and attachments, model choice per provider and local CLI, Do it page agent, F205 People & Access, F206 Skills (rows B, C, E, F, H). Second browser pass on http://localhost:34192: home-tab-ui 166/166, home-pane-ui 47/47, home-chat-ui 82/82, home-od-ui 88/88, cli-menu-ui 18/18, ws-deck-ui 52/0, phone-shell-ui 76/0, phone-cards-ui 30/0, cli-models-ui 69/69, skills-ui 82/82, people-access-ui pass, page-agent-ui pass, chat-mentions-ui 35/35, chat-billing-ui 63. Node suites for those five rows passed the same morning.
- Earlier on this branch: model-setup writes only from loopback; viewer CSP hash refreshed; accounts front door routes the hosted API prefixes.
- Not done: Postgres run, Docker build. `test-ws-c11-server` was already red before this port. The home-tab ribbon check and the cold-start double-send are covered by the 166/166 and 82/82 runs above.
