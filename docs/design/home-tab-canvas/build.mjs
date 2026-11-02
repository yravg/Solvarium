// Writes the Home tab canvas files into project/. Design source, not part of the app.
import { writeFileSync, statSync } from 'fs';
import { fileURLToPath } from 'url';
const HERE = new URL('.', import.meta.url);
const R = process.argv[2] || fileURLToPath(new URL('project', HERE));
const smKb = Math.round(statSync(new URL('../../../app/public/uploads/j12051_2.sm', HERE)).size / 1024);

const css = String.raw`/* Solvarium tokens, copied from app/src/styles.css :root. The Home page below uses these only. */
:root{--panel:#F8F8F8;--card:#F5F5F5;--card-2:#EDEDED;--track:#E5E5E5;--line:#EBEBEB;--line-2:#DEDEDE;--surface:#FFFFFF;--accent:#0A7473;--accent-2:#085F5E;--accent-soft:rgba(10,116,115,.10);--on-accent:#FFFFFF;--accent-ink:#0A7473;--text:#171717;--text-2:#404040;--muted:#636363;--dim:#6B6B6B;--ok-ink:#166534;--warn-ink:#854D0E;--bad-ink:#B91C1C;--ok:#16A34A;--warn:#CA8A04;--bad:#DC2626;--ok-soft:#ECF8F0;--ok-line:#BBE3C8;--warn-soft:#FDF6E3;--warn-line:#EFD9A0;--bad-soft:#FDECEC;--bad-line:#F5C2C2;--shadow-card:0 0 0 1px var(--line),0 2px 6px rgba(0,0,0,.04);--shadow-win:0 0 0 .5px rgba(0,0,0,.14),0 8px 24px -8px rgba(0,0,0,.18);--font-sans:'Inter','Segoe UI',system-ui,sans-serif;--font-code:ui-monospace,'Cascadia Mono',Menlo,Consolas,monospace;--radius-s:4px;--radius-m:6px;--radius-l:8px;--radius-xl:12px;--h-control:28px}
*{box-sizing:border-box}
button,textarea{font:inherit;color:inherit}
button{cursor:default}
.board{width:1640px;height:1360px;padding:44px 56px;background:var(--card);font-family:var(--font-sans);color:var(--text);font-size:13px;line-height:1.45;display:flex;flex-direction:column;gap:22px;overflow:hidden}
.hd{display:flex;align-items:flex-end;gap:24px}
.hdt{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}
.ey{font-size:11.5px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--accent-ink)}
.ttl{margin:0;font-size:32px;line-height:38px;font-weight:600;letter-spacing:-.6px}
.ext{margin:0;font-size:14px;color:var(--muted)}
.vw{display:inline-flex;gap:2px;padding:2px;border-radius:var(--radius-l);background:rgba(0,0,0,.05)}
.vw button{height:30px;padding:0 14px;border:0;border-radius:var(--radius-m);background:transparent;font-size:13px;font-weight:500;color:var(--muted)}
.vw button[aria-pressed=true]{background:var(--surface);color:var(--text);box-shadow:0 0 0 .5px rgba(0,0,0,.08),0 1px 1px rgba(0,0,0,.08)}
.win{width:1528px;height:960px;flex:none;background:var(--surface);box-shadow:var(--shadow-win);border-radius:var(--radius-s);overflow:hidden;position:relative}
.win img{display:block}
.v{width:100%;height:100%;display:flex;flex-direction:column}
.mid{flex:1;min-height:0;display:flex}
.mid .rail{flex:none}
.notes{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px;flex:1;min-height:0}
.note{background:var(--surface);border-radius:var(--radius-l);box-shadow:var(--shadow-card);padding:14px 16px;display:flex;flex-direction:column;gap:6px;font-size:13px;line-height:19px;overflow:hidden}
.note h2{margin:0;font-size:11px;line-height:16px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.note ul{margin:0;padding-left:16px;display:flex;flex-direction:column;gap:3px}
.note code{font-family:var(--font-code);font-size:12px}
.pg{flex:1;min-width:0;overflow:hidden;background:var(--surface);padding:40px 24px 0}
.col{max-width:880px;margin:0 auto;display:flex;flex-direction:column;gap:24px}
.hello{display:flex;flex-direction:column;gap:4px}
.hi{margin:0;font-size:24px;line-height:32px;font-weight:600;letter-spacing:-.3px}
.ctx{margin:0;font-size:13px;line-height:20px;color:var(--muted)}
.ctx b{font-weight:600;color:var(--text)}
.cmp{background:var(--surface);border-radius:var(--radius-xl);box-shadow:var(--shadow-card);display:flex;flex-direction:column}
.tx{display:block;width:100%;height:68px;border:0;outline:0;resize:none;background:transparent;padding:14px 16px 0;font-size:14px;line-height:21px}
.tx::placeholder{color:var(--muted)}
.cf{display:flex;align-items:center;gap:6px;padding:8px 10px 10px}
.ib,.ch,.bt,.bg{height:var(--h-control);border:0;border-radius:var(--radius-m);display:inline-flex;align-items:center;gap:6px;font-size:12.5px;font-weight:500;background:var(--surface);white-space:nowrap}
.ib{width:28px;justify-content:center;box-shadow:0 0 0 .5px rgba(0,0,0,.14),0 1px 1px rgba(0,0,0,.04)}
.ch{padding:0 8px;box-shadow:0 0 0 .5px rgba(0,0,0,.14),0 1px 1px rgba(0,0,0,.04);color:var(--text)}
.ch .cv{opacity:.55}
.ch.st{box-shadow:none;background:var(--card);color:var(--text-2)}
.ch .dot{width:6px;height:6px;border-radius:50%;background:var(--ok);flex:none}
.hint{margin-left:auto;margin-right:6px;font-size:11.5px;color:var(--muted)}
.bt{padding:0 12px;background:var(--accent);color:var(--on-accent);font-weight:600}
.bt:disabled{background:var(--track);color:var(--dim)}
.bg{padding:0 10px;box-shadow:0 0 0 .5px rgba(0,0,0,.14),0 1px 1px rgba(0,0,0,.04)}
.lnk{border:0;background:transparent;padding:0;font-size:12.5px;font-weight:500;color:var(--accent-ink);display:inline-flex;align-items:center;gap:4px}
.sec{display:flex;flex-direction:column;gap:8px}
.sh{display:flex;align-items:center;justify-content:space-between;height:20px}
.cap{font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.starts{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}
.sb{height:40px;border:0;border-radius:var(--radius-l);background:var(--surface);box-shadow:0 0 0 1px var(--line);display:flex;align-items:center;gap:10px;padding:0 12px;font-size:13px;font-weight:500;text-align:left;color:var(--text)}
.sb small{margin-left:auto;font-size:11.5px;font-weight:400;color:var(--muted)}
.sb[aria-disabled=true]{color:var(--dim);background:var(--panel)}
.sb[aria-disabled=true] img{opacity:.5}
.tb{width:100%;border-collapse:collapse;table-layout:fixed;font-size:13px}
.tb th{height:28px;padding:0 10px;text-align:left;font-size:11.5px;font-weight:500;color:var(--muted);border-bottom:1px solid var(--line-2)}
.tb td{height:34px;padding:0 10px;border-bottom:1px solid var(--line);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.tb .num{text-align:right;font-variant-numeric:tabular-nums}
.tb .nm{font-weight:500}
.tb .mu{color:var(--muted)}
.tag{display:inline-flex;align-items:center;height:18px;padding:0 6px;border-radius:var(--radius-s);background:var(--card-2);font-size:11px;font-weight:500;color:var(--text-2);margin-left:6px}
.cmp.drop{box-shadow:none;outline:2px dashed var(--accent);outline-offset:-2px;background:var(--accent-soft);height:168px;align-items:center;justify-content:center;gap:8px;text-align:center}
.dt{font-size:16px;line-height:22px;font-weight:600;color:var(--accent-2)}
.fmts{display:flex;gap:6px;flex-wrap:wrap;justify-content:center}
.fmts span{height:20px;padding:0 7px;border-radius:var(--radius-s);background:var(--surface);font-family:var(--font-code);font-size:11.5px;line-height:20px;color:var(--text-2)}
.ds{font-size:12.5px;color:var(--text-2)}
.fade{opacity:.4;display:flex;flex-direction:column;gap:24px}
.fb{padding:12px 16px;display:flex;flex-direction:column;gap:8px;border-bottom:1px solid var(--line)}
.fr{display:flex;align-items:center;gap:8px;font-size:13px}
.fr b{font-weight:600}
.fr .sz{color:var(--muted);font-size:12.5px}
.bdg{height:18px;padding:0 6px;border-radius:var(--radius-s);background:var(--text-2);color:var(--on-accent);font-size:11px;line-height:18px;font-weight:600}
.pr{height:4px;border-radius:2px;background:var(--track);overflow:hidden}
.pr i{display:block;height:4px;width:58%;background:var(--accent)}
.prc{font-size:12.5px;color:var(--muted)}
.kv{display:flex;gap:32px;margin:2px 0}
.kv div{display:flex;flex-direction:column}
.kv span{font-size:11.5px;color:var(--muted)}
.kv b{font-size:15px;line-height:22px;font-weight:600;font-variant-numeric:tabular-nums}
.fa{display:flex;align-items:center;gap:8px}
.fa p{margin:0;flex:1;font-size:12.5px;color:var(--muted)}
.er{margin:10px 10px 0;padding:12px 14px;border-radius:var(--radius-l);background:var(--bad-soft);box-shadow:inset 0 0 0 1px var(--bad-line);display:flex;gap:10px}
.er img{margin-top:2px;flex:none}
.erb{flex:1;min-width:0;display:flex;flex-direction:column;gap:6px}
.ert{font-size:13.5px;font-weight:600;color:var(--bad-ink)}
.erm{margin:0;font-size:13px;line-height:19px;color:var(--text)}
.ern{margin:0;font-size:12.5px;color:var(--text-2)}
.era{display:flex;gap:8px;margin-top:2px}
.q{align-self:flex-end;max-width:70%;padding:7px 12px;border-radius:var(--radius-l);background:var(--card-2);font-size:13.5px}
.an{display:flex;flex-direction:column;gap:8px;padding:0 2px}
.who{font-size:12px;font-weight:600;color:var(--accent-ink)}
.an p{margin:0;font-size:14px;line-height:22px}
.src{font-size:12px;color:var(--muted)}
.ana{display:flex;align-items:center;gap:8px}
.ana .sp{flex:1}
.pp{border-radius:var(--radius-l);box-shadow:0 0 0 1px var(--line-2);padding:12px 14px;display:flex;flex-direction:column;gap:6px}
.pl{align-self:flex-start;height:20px;padding:0 8px;border-radius:10px;background:var(--warn-soft);box-shadow:inset 0 0 0 1px var(--warn-line);color:var(--warn-ink);font-size:11.5px;font-weight:600;line-height:20px}
.pt{font-size:14px;font-weight:600}
.em{border-radius:var(--radius-l);box-shadow:0 0 0 1px var(--line);padding:18px 16px;display:flex;align-items:center;gap:16px}
.em div{flex:1;display:flex;flex-direction:column;gap:2px}
.em b{font-size:13.5px;font-weight:600}
.em span{font-size:12.5px;color:var(--muted)}
.nrw{display:flex;gap:40px;align-items:flex-start;flex:1;min-height:0}
.win.s{width:1024px;height:768px;flex:none}
.side{flex:1;min-width:0;display:flex;flex-direction:column;gap:16px}
.side .note{flex:none}
.win.s .pg{padding:24px 20px 0}
.win.s .col{gap:16px}
.win.s .starts{grid-template-columns:repeat(2,minmax(0,1fr))}
.cg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}
.ca{border:0;padding:0;border-radius:var(--radius-l);background:var(--surface);box-shadow:0 0 0 1px var(--line);overflow:hidden;display:flex;flex-direction:column;text-align:left}
.ca img{width:100%;height:112px;object-fit:cover;object-position:left top;border-bottom:1px solid var(--line)}
.cb{padding:8px 12px 10px;display:flex;flex-direction:column;gap:2px;min-width:0}
.cb b{font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cb span{font-size:12px;color:var(--muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ca.nw{align-items:center;justify-content:center;gap:6px;box-shadow:none;outline:1px dashed var(--line-2);outline-offset:-1px;font-size:13px;font-weight:500;color:var(--text-2);min-height:168px}
.sg{display:inline-flex;gap:2px;padding:2px;border-radius:var(--radius-m);background:rgba(0,0,0,.05)}
.sg button{height:20px;padding:0 8px;border:0;border-radius:var(--radius-s);background:transparent;font-size:11.5px;font-weight:500;color:var(--muted)}
.sg button[aria-pressed=true]{background:var(--surface);color:var(--text);box-shadow:0 0 0 .5px rgba(0,0,0,.08),0 1px 1px rgba(0,0,0,.08)}
.sr{display:flex;align-items:center;gap:12px}
.dzw{border-radius:var(--radius-xl)}
.dzw img{display:block}
.dzw.on{outline:2px dashed var(--accent);outline-offset:2px;background:var(--accent-soft)}
.dzw.on img{mix-blend-mode:multiply}
.gb{width:1640px;background:var(--card);font-family:var(--font-sans);color:var(--text);padding:44px 56px;display:flex;flex-direction:column;gap:22px;overflow:hidden;font-size:13px;line-height:1.45}
.gg{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:20px}
.gi{margin:0;background:var(--surface);border-radius:var(--radius-l);box-shadow:var(--shadow-card);overflow:hidden;display:flex;flex-direction:column}
.gf{height:340px;display:flex;align-items:center;justify-content:center;padding:10px;border-bottom:1px solid var(--line)}
.gf img{max-width:100%;max-height:320px;object-fit:contain;display:block}
.gc{padding:10px 14px 12px;display:flex;flex-direction:column;gap:3px;height:86px}
.gt{display:flex;align-items:center;gap:8px;font-size:14px;font-weight:600}
.gs{margin-left:auto;height:20px;padding:0 8px;border-radius:10px;font-size:11.5px;line-height:20px;font-weight:600;white-space:nowrap}
.gs.R{background:var(--ok-soft);color:var(--ok-ink);box-shadow:inset 0 0 0 1px var(--ok-line)}
.gs.N{background:var(--warn-soft);color:var(--warn-ink);box-shadow:inset 0 0 0 1px var(--warn-line)}
.gw{font-size:12.5px;line-height:18px;color:var(--text-2)}
.as{flex:1;min-width:0;overflow:hidden;background:var(--surface);display:flex;flex-direction:column}
.at{display:flex;gap:18px;padding:0 16px;height:36px;align-items:stretch;border-bottom:1px solid var(--line);flex:none}
.at span{display:flex;align-items:center;font-size:13px;font-weight:500;color:var(--muted);border-bottom:2px solid transparent}
.at span.on{color:var(--text);font-weight:600;border-bottom-color:var(--accent)}
.ab{flex:1;min-height:0;padding:16px;display:grid;gap:16px;background:var(--panel)}
.ab figure{margin:0;background:var(--surface);border-radius:var(--radius-l);box-shadow:var(--shadow-card);overflow:hidden;display:flex;flex-direction:column;gap:14px;align-items:center;justify-content:flex-start;padding:16px;min-width:0;min-height:0}
.ab img{max-width:100%;height:auto;display:block}
.cvr{width:1640px;height:760px;background:var(--card);font-family:var(--font-sans);color:var(--text);padding:72px 80px;display:flex;flex-direction:column;gap:32px;overflow:hidden}
.cvr h1{margin:0;font-size:56px;line-height:64px;font-weight:600;letter-spacing:-1.2px}
.lead{margin:0;max-width:1040px;font-size:19px;line-height:29px;color:var(--text-2)}
.two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:24px}
.blk{background:var(--surface);border-radius:var(--radius-l);box-shadow:var(--shadow-card);padding:20px 24px;display:flex;flex-direction:column;gap:8px;font-size:14.5px;line-height:22px}
.blk h2{margin:0;font-size:12px;line-height:16px;font-weight:600;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.blk ul{margin:0;padding-left:20px;display:flex;flex-direction:column;gap:4px}
.idx{width:100%;border-collapse:collapse;background:var(--surface);box-shadow:var(--shadow-card);border-radius:var(--radius-l);overflow:hidden;font-size:14px}
.idx th{height:36px;padding:0 16px;text-align:left;font-size:12px;font-weight:500;color:var(--muted);border-bottom:1px solid var(--line-2)}
.idx td{padding:11px 16px;border-bottom:1px solid var(--line);line-height:21px;vertical-align:top}
.idx a{color:var(--accent-ink);font-weight:600;text-decoration:none}
.gf{position:relative}
.smp{position:absolute;top:10px;left:10px;height:20px;padding:0 8px;border-radius:10px;background:var(--surface);box-shadow:inset 0 0 0 1px var(--line-2);font-size:11.5px;line-height:20px;font-weight:600;color:var(--text-2)}
.board.tall{height:1480px}
.hd2{display:flex;flex-direction:column;gap:14px}
.hd2 .vw{align-self:flex-start;flex-wrap:wrap}
.mid{overflow:hidden}
.mb{flex:none;background:var(--surface);border-bottom:1px solid var(--line-2)}
.mbt{display:flex;align-items:stretch;height:32px;padding:0 10px;gap:2px;border-bottom:1px solid var(--line)}
.mbt button{border:0;background:transparent;padding:0 10px;font-size:12.5px;font-weight:500;color:var(--text-2);border-bottom:2px solid transparent;display:inline-flex;align-items:center;gap:4px}
.mbt button[aria-selected=true]{color:var(--text);font-weight:600;border-bottom-color:var(--accent)}
.mbt .tg{gap:6px;margin:3px 8px 3px 0;padding:0 8px;border-radius:var(--radius-m);color:var(--text);border-bottom:0}
.mbt .tg[aria-expanded=true]{background:var(--accent-soft);color:var(--accent-ink)}
.mbp{display:flex;align-items:stretch;height:92px;padding:6px 10px 0}
.grp{display:flex;flex-direction:column;padding:0 12px;border-right:1px solid var(--line)}
.gi3{flex:1;display:grid;grid-auto-flow:column;grid-template-rows:repeat(3,22px);column-gap:14px;row-gap:2px;align-content:start;justify-items:start}
.mi{height:22px;border:0;background:transparent;padding:0 4px;border-radius:var(--radius-s);display:inline-flex;align-items:center;gap:6px;font-size:12.5px;color:var(--text);white-space:nowrap}
.mi img{width:14px;height:14px}
.mi kbd{font-family:var(--font-code);font-size:10.5px;color:var(--muted);margin-left:2px}
.mi[aria-disabled=true]{color:var(--dim)}
.mi[aria-disabled=true] img{opacity:.45}
.mi small{font-size:10.5px;color:var(--muted)}
.gl{height:18px;font-size:10.5px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);text-align:center;white-space:nowrap}
.pk{height:26px;border:0;display:inline-flex;align-items:center;gap:8px;padding:0 8px;border-radius:var(--radius-m);box-shadow:0 0 0 .5px rgba(0,0,0,.14),0 1px 1px rgba(0,0,0,.04);background:var(--surface);font-size:12.5px;font-weight:500;white-space:nowrap}
.pk .cv{opacity:.55}
.pk[aria-disabled=true]{color:var(--dim);background:var(--panel)}
.mbd{flex:1;min-width:200px;max-width:320px;margin:0;padding:2px 14px;display:flex;flex-direction:column;align-items:flex-start;gap:6px;font-size:12px;line-height:17px;color:var(--text-2)}
.mbd b{font-weight:600;color:var(--text)}
.sm{flex:none;width:248px;background:var(--panel);border-right:1px solid var(--line-2);display:flex;flex-direction:column;padding:10px 8px 0;gap:2px;overflow:hidden}
.smn{height:30px;flex:none;border:0;border-radius:var(--radius-m);background:var(--accent-soft);color:var(--accent-ink);display:flex;align-items:center;gap:8px;padding:0 10px;font-size:13px;font-weight:600}
.smc{display:flex;align-items:center;gap:4px;height:26px;flex:none;padding:8px 6px 0;font-size:10.5px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.smc img{width:12px;height:12px;opacity:.6}
.smr{height:28px;flex:none;border:0;background:transparent;border-radius:var(--radius-m);display:flex;align-items:center;gap:8px;padding:0 10px;font-size:13px;color:var(--text);text-align:left}
.smr span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.smr i{font-style:normal;font-family:var(--font-code);font-size:11px;color:var(--muted)}
.smr.va{color:var(--accent-ink);font-weight:500;gap:4px}
.sm .nst{margin:4px 4px 0;display:block;flex:none}
.smf{margin-top:auto;height:48px;flex:none;border-top:1px solid var(--line-2);display:flex;align-items:center;gap:8px;padding:0 4px}
.av{width:24px;height:24px;border-radius:50%;background:var(--accent);color:var(--on-accent);font-size:12px;font-weight:600;display:flex;align-items:center;justify-content:center;flex:none}
.smf .wn{flex:1;min-width:0;font-size:12.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.pcs{display:flex;gap:12px;align-items:flex-start}
.pcs img{display:block;border-radius:var(--radius-l);box-shadow:0 0 0 1px var(--line)}
.f1024{display:flex;gap:28px;align-items:flex-start;padding:24px;background:var(--card);height:100%}
.f1024 .win.s{box-shadow:var(--shadow-win)}
.f1024 .side{gap:12px}
.cmap{height:100%;overflow:hidden;padding:18px 20px;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));grid-template-rows:repeat(2,minmax(0,1fr));gap:14px;background:var(--panel)}
.cmb{background:var(--surface);border-radius:var(--radius-l);box-shadow:var(--shadow-card);padding:10px 12px;display:flex;flex-direction:column;gap:1px;font-size:12px;line-height:17px;overflow:hidden}
.cmb h3{margin:0 0 2px;font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.cmb div{display:flex;gap:6px}
.cmb div span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cmb code{font-family:var(--font-code);font-size:11px;color:var(--accent-ink);white-space:nowrap}
.cmb code.fl{color:var(--warn-ink)}
.cmb .gh{font-size:10.5px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--muted);margin-top:5px}
.cmb p{margin:0 0 6px;font-size:12px;line-height:17px;color:var(--text-2)}
`;
writeFileSync(R + '/home.css', css);

const page = (title, body, logic, w, h) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${title}</title>
<script src="./support.js"></script>
<link rel="stylesheet" href="home.css">
</head>
<body>
<x-dc>
<helmet>
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&amp;display=swap" rel="stylesheet">
<style>
body{margin:0}
</style>
</helmet>
${body}
</x-dc>
<script type="text/x-dc" data-dc-script data-props='{"$preview":{"width":${w},"height":${h}}}'>
class Component extends DCLogic {
${logic}
}
</script>
</body>
</html>
`;

const ic = (n, cls = '') => `<img src="img/ic-${n}.svg" width="16" height="16" alt=""${cls ? ` class="${cls}"` : ''}>`;
const hello = (none, line) => `<div class="hello"><h1 class="hi">${line || 'Good afternoon, Enrico'}</h1><p class="ctx">${none ? 'No schedule open' : '<b>Riverside Depot — new build</b> · 30 activities · data date 15-Jul-24'}</p></div>`;
const foot = ({ none, ready } = {}) => `<div class="cf"><button type="button" class="ib" aria-label="Attach a schedule file">${ic('clip')}</button><button type="button" class="ch" aria-haspopup="listbox">${ic('folder')}${none ? 'No schedule' : 'Riverside Depot — new build'}${ic('chev', 'cv')}</button><button type="button" class="ch st" title="Open Models"><i class="dot"></i>Skedy · Sonnet</button><span class="hint">Enter sends · Shift+Enter new line</span><button type="button" class="bt"${ready ? '' : ' disabled'}>Send</button></div>`;
const PH = 'Ask Skedy about this schedule, or drop a schedule file here';
const PH0 = 'Drop a schedule file here, or describe the project to build';
const composer = ({ none, above = '' } = {}) => `<div class="cmp">${above}<textarea class="tx" aria-label="Message Skedy" placeholder="${none ? PH0 : PH}"></textarea>${foot({ none })}</div>`;
const sb = (i, t, dis) => `<button type="button" class="sb"${dis ? ' aria-disabled="true" title="Needs a schedule"' : ''}>${ic(i)}${t}${dis ? '<small>Needs a schedule</small>' : ''}</button>`;
const starts = (none) => `<section class="sec" aria-label="Start from"><div class="sh"><span class="cap">Start from</span><button type="button" class="lnk">More in Assist ${ic('arrow')}</button></div><div class="starts">${sb('import', 'Import a schedule')}${sb('plus', 'New project')}${sb('build', 'Build with Skedy')}${sb('health', 'Schedule health', none)}${sb('crit', 'Critical path', none)}${sb('list', 'Schedule summary', none)}</div></section>`;
const row = (n, c, a, d, e) => `<tr><td class="nm">${n}</td><td class="mu">${c}</td><td class="num">${a}</td><td class="mu">${d}</td><td class="mu">${e}</td></tr>`;
const card = (t, n, m) => `<button type="button" class="ca"><img src="img/${t}.png" alt=""><span class="cb"><b>${n}</b><span>${m}</span></span></button>`;
const CARDS = [
  card('t-0', 'Riverside Depot — new build', 'DEMO-RIV · 30 activities · Today'),
  card('t-1', 'Demo and benchmark: 1km road #5', 'SP-ROAD-5 · 17 activities · Demo'),
  card('t-2', 'PSPLIB j301_1', 'DEMO-J30 · 30 activities · Demo'),
  card('t-3', 'PSPLIB j120', 'DEMO-J120 · 120 activities · Demo'),
  card('t-4', 'Manufacturing sample', 'Built-in · Demo'),
  `<button type="button" class="ca nw">${ic('plus')}New from a template</button>`,
];
const recent = (n = 6) => `<section class="sec" aria-label="Recent schedules"><div class="sh"><span class="cap">Recent schedules</span><span class="sr"><span class="sg" role="group" aria-label="View"><button type="button" aria-pressed="true">Cards</button><button type="button" aria-pressed="false">Table</button></span><button type="button" class="lnk">Go to Plan ${ic('arrow')}</button></span></div><div class="cg">${CARDS.slice(0, n).join('')}</div></section>`;
const dz = (f, h, on) => `<div class="dzw${on ? ' on' : ''}"><img src="img/${f}.png" width="880" height="${h}" alt="Dropzone, template B1"></div>`;
const chrome = (inner, { top = 'c-L-top', rail = 'c-L-rail', st = 'c-L-status', w = 1528, h = 856 } = {}) => `<div class="v"><img src="img/${top}.png" width="${w}" height="80" alt="Title row and tab row, Home selected"><div class="mid"><img class="rail" src="img/${rail}.png" width="25" height="${h}" alt="Icon rail"><main class="pg"><div class="col">${inner}</div></main></div><img src="img/${st}.png" width="${w}" height="24" alt="Status bar"></div>`;
const shot = (f, alt) => `<div class="v"><img src="img/${f}.png" width="1528" height="960" alt="${alt}"></div>`;
const noteCards = (ns) => ns.map(([h, it]) => `<div class="note"><h2>${h}</h2><ul>${it.map(x => `<li>${x}</li>`).join('')}</ul></div>`).join('');
const header = (code, name, ext, views) => `<div class="hd"><div class="hdt"><span class="ey">${code}</span><h1 class="ttl">${name}</h1><p class="ext">${ext}</p></div><div class="vw" role="group" aria-label="Compare">${views.map(v => `<button type="button" aria-pressed="{{is_${v.id}}}" onClick="{{go_${v.id}}}">${v.label}</button>`).join('')}</div></div>`;
const logicOf = (views, start) => `state = { v: '${start}' };
renderVals() {
const v = this.state.v;
return { ${views.map(x => `is_${x.id}: v === '${x.id}', go_${x.id}: () => this.setState({ v: '${x.id}' })`).join(', ')} };
}`;
const swaps = (views) => views.map(v => `<sc-if value="{{is_${v.id}}}" hint-placeholder-val="{{ ${v.first ? 'true' : 'false'} }}">${v.html}</sc-if>`).join('\n');

const boards = [];
function board(file, code, name, ext, views, notes, start) {
  const s = start || views.find(v => v.id !== 'before').id;
  views.forEach(v => { v.first = v.id === s; });
  const body = `<div class="board">${header(code, name, ext, views)}<div class="win">
${swaps(views)}
</div><div class="notes">${noteCards(notes)}</div></div>`;
  writeFileSync(`${R}/${file}.dc.html`, page(`${code} ${name}`, body, logicOf(views, s), 1640, 1360));
  boards.push({ file: file + '.dc.html', title: `${code} · ${name}`, code, name, ext });
}

board('HM01-home-empty', 'HM01', 'Home: schedule open, nothing asked yet', 'The first page of a visit: one question or one file.', [
  { id: 'before', label: 'Before', html: shot('b-projects', 'Today: the app opens on Projects') },
  { id: 'after', label: 'Afternoon', html: chrome(`${hello()}${composer()}${dz('dz-idle', 198)}${starts()}${recent(3)}`) },
  { id: 'night', label: 'Night', html: chrome(`${hello(false, 'Still up, Enrico? The critical path can wait until morning.')}${composer()}${dz('dz-idle', 198)}${starts()}${recent(3)}`) },
], [
  ['PRD rows', ['HOM-001 first tab, HOM-002 page without ribbon and panes', 'HOM-003 the app opens here (Q1)', 'HOM-010 five composer controls only', 'HOM-006 greeting with name, HOM-030 six starts', 'HOM-031 recent cards with thumbnails, Table switch', 'HOM-027 Dropzone B1 under the composer']],
  ['Behaviour', ['Enter sends, Shift+Enter makes a new line', 'Schedule chip opens a recent project', 'Status chip is read-only and opens Models', 'Cards open the schedule; Go to Plan opens Plan']],
  ['Reuses', ['<code>onAgentSend</code>, same chat session as Assist', '<code>presets.js</code>: dcma, critical, summary', 'Projects store rows, <code>Table</code>, <code>.btn</code>, <code>.cap</code>', 'Before is the live app on the demo']],
]);

board('HM02-dragging', 'HM02', 'Dragging a schedule over Home', 'The Dropzone lights up. The page stays readable.', [
  { id: 'before', label: 'Before', html: shot('b-drag', 'Today: the global drop overlay') },
  { id: 'after', label: 'After', html: chrome(`${hello()}${composer()}${dz('dz-idle', 198, true)}<div class="fade">${starts()}${recent(3)}</div>`) },
], [
  ['PRD rows', ['HOM-020 Dropzone replaces the overlay on Home only', 'HOM-021 every existing format, <code>.sprj</code> added to Attach', 'HOM-025 several files: first one, plus a visible note', 'HOM-073 no animation with reduced motion']],
  ['Behaviour', ['Target shows while <code>dropOver</code> is set', 'Drop anywhere on the page counts', 'Other tabs keep the overlay', 'Attach is the keyboard path']],
  ['Reuses', ['<code>onDragOver</code>, <code>onDrop</code> in <code>state/io.js</code>', '<code>importFile(file, { preview: true })</code>', 'Fixes the overlay string in <code>App.jsx</code> that has no translation, on Home only']],
]);

const fileHead = `<div class="fr">${ic('file')}<b>j12051_2.sm</b><span class="sz">${smKb} KB</span></div>`;
board('HM03-importing', 'HM03', 'Importing: reading, then a check before it opens', 'No modal. The check sits in the composer, and nothing opens until Import.', [
  { id: 'before', label: 'Before', html: shot('b-import', 'Today: the import preview dialog') },
  { id: 'reading', label: 'Reading', html: chrome(`${hello()}${composer()}${dz('dz-busy', 435)}${starts()}`) },
  { id: 'checked', label: 'Checked', html: chrome(`${hello()}${composer({ above: `<div class="fb" aria-live="polite"><div class="fr"><span class="bdg">PSPLIB .sm</span><b>j12051_2.sm</b></div><div class="kv"><div><span>Activities</span><b>122</b></div><div><span>Links</span><b>257</b></div><div><span>Data date</span><b>—</b></div><div><span>Warnings</span><b>None</b></div></div><div class="fa"><p>The open project stays as it is until you press Import.</p><button type="button" class="bg">Cancel</button><button type="button" class="bt">Import</button></div></div>` })}${dz('dz-idle', 198)}${starts()}${recent(3)}`) },
], [
  ['PRD rows', ['HOM-022 name, size and progress line within 100 ms', 'HOM-023 check inside the composer, Cancel and Import', 'HOM-024 sheet picker, Spider login, XER project picker and mapper keep working', 'HOM-071 progress is announced']],
  ['Behaviour', ['Typing stays open while the file is read', 'Cancel leaves the project byte for byte', 'Import opens the file as <code>previewConfirm</code> does', 'Numbers are the live preview of this demo file']],
  ['Reuses', ['<code>state.importPreview</code>, <code>previewConfirm</code>, <code>readSchedule</code>', '<code>uploadGuard</code> 50 MB check', 'Same sentence as the dialog of today']],
], 'checked');

const errBlock = (t, m) => `<div class="er" role="alert">${ic('err')}<div class="erb"><span class="ert">${t}</span><p class="erm">${m}</p><p class="ern">Your open project was not changed.</p><div class="era"><button type="button" class="bg">Try another file</button><button type="button" class="bg">Retry</button><button type="button" class="bg">Copy details</button></div></div></div>`;
board('HM04-import-failed', 'HM04', 'Import failed', 'The reason stays beside the composer until dismissed.', [
  { id: 'before', label: 'Before', html: shot('b-fail', 'Today: a toast at the bottom and small red text in the ribbon') },
  { id: 'rows', label: 'Dropzone rows', html: chrome(`${hello()}${composer()}${dz('dz-end', 419)}${starts()}`) },
  { id: 'wrong', label: 'Damaged file', html: chrome(`${hello()}${composer({ above: errBlock('broken.xer was not opened', 'This file is named .xer but its content is not a .xer schedule (it may be renamed or damaged). It was not opened.') })}${starts()}${recent(3)}`) },
  { id: 'mpp', label: '.mpp file', html: chrome(`${hello()}${composer({ above: errBlock('plan.mpp was not opened', 'This is a binary MS Project (.mpp) file, which Solvarium cannot read. In MS Project use File &gt; Save As &gt; XML Format (.xml) and import that file.') })}${starts()}${recent(3)}`) },
], [
  ['PRD rows', ['HOM-060 panel stays, <code>role="alert"</code>, no toast on Home', 'HOM-061 too large, <code>.mpp</code>, empty, unsupported, damaged XML, no activities', 'HOM-062 failed Skedy turn keeps the typed text']],
  ['Behaviour', ['Text is the guard message, unchanged', 'Try another file opens the picker', 'Retry reads the same file again', 'Copy details copies the message and file name']],
  ['Reuses', ['<code>guardUpload</code>, <code>precheck</code>, <code>ImportError</code>', 'Messages from <code>import.*</code> and <code>parity.import_*</code>', 'Replaces the note that shows in the ribbon today, on Home only']],
], 'wrong');

const answerText = `<div class="q">Show critical path</div><div class="an"><span class="who">Skedy</span><p>15 critical activities (CPM zero float). Project duration 93wd, finish 20-Nov-24.</p><p>Critical: A1 Notice to proceed, A2 Mobilise &amp; site setup, A3 Site clearing, A4 Bulk excavation — zone A, A7 Piling — zone A, A9 Pile caps &amp; beams A, A12 Ground slab A, A14 Steel frame A, A16 Roof structure, A17 Roof covering, A23 Internal partitions, A24 Plastering &amp; linings (+3 more)</p><span class="src">Riverside Depot — new build · data date 15-Jul-24</span><div class="ana"><button type="button" class="bg">Open in Assist</button><button type="button" class="bg">Show on Gantt</button><span class="sp"></span><button type="button" class="lnk">New question</button></div></div>`;
const proposal = `<div class="q">Delay Groundworks by 10 days</div><div class="an"><span class="who">Skedy</span><div class="pp"><span class="pl">Proposal · not applied</span><span class="pt">Delay Groundworks by 10 days</span><span class="src">12 edits are ready. Nothing has changed yet.</span><div class="ana"><button type="button" class="bt">Accept</button><button type="button" class="bg">Reject</button><button type="button" class="bg">Review in Assist</button><span class="sp"></span><button type="button" class="lnk">New question</button></div></div></div>`;
board('HM05-answer-shown', 'HM05', 'Answer shown, with Assist one click away', 'Home keeps the latest exchange. Assist is the lab with the detail; both share one knowledge.', [
  { id: 'before', label: 'Before', html: shot('b-assist', 'Today: the same answer on the Assist page') },
  { id: 'answer', label: 'Answer', html: chrome(`${hello()}${answerText}${composer()}${recent(3)}`) },
  { id: 'prop', label: 'Proposal', html: chrome(`${hello()}${proposal}${composer()}${recent(3)}`) },
], [
  ['PRD rows', ['HOM-050 latest exchange, 12 lines, then Read in Assist', 'HOM-051 source line', 'HOM-052 same thread, same message', 'HOM-053 Accept and Reject on Home, same path as Assist', 'HOM-055 same Accept rule for Level and optimize']],
  ['Behaviour', ['Start from folds away and returns with New question', 'Replies come from the same parser and tools as Assist', 'Answer and proposal text are live app output on the demo']],
  ['Reuses', ['<code>Markdown</code>, <code>MatchRows</code>, proposal data from Assist', '<code>normalizeArgs</code> then <code>resolveEditIntent</code>', 'Before shows what Open in Assist lands on']],
], 'answer');

board('HM06-no-project', 'HM06', 'No project open', 'First run or no schedule: the page asks for a file and says what needs one.', [
  { id: 'before', label: 'Before', html: shot('b-projects', 'Today: the Projects page, with the sample loaded') },
  { id: 'after', label: 'After', html: chrome(`${hello(true)}${composer({ none: true })}${dz('dz-idle', 198)}${starts(true)}<section class="sec" aria-label="Recent schedules"><div class="sh"><span class="cap">Recent schedules</span></div><div class="em"><div><b>No schedules yet</b><span>Drop a file above, or look around with a demo project.</span></div><button type="button" class="bg">Open a demo</button></div></section>`, { st: 'c-L-status0' }) },
], [
  ['PRD rows', ['HOM-040 defined by <code>projActive()</code>, not the sample (Q3)', 'HOM-041 reasons on disabled starts', 'HOM-042 a question starts no edit', 'HOM-043 empty state with a demo']],
  ['Behaviour', ['Text with no schedule replies: Open or drop a schedule first.', 'Import, New project and Build with Skedy work', 'Reasons are text, not colour alone']],
  ['Reuses', ['<code>EmptyState</code>, <code>DEMO_CHOICES</code>', '<code>ScheduleBuilder</code> for Build with Skedy', 'Status bar shows No schedule, patched into the capture for this mock']],
]);

{
  const nb = (s, tb, st) => chrome(s, { top: tb, st, rail: 'c-S-rail', w: 1024, h: 664 });
  // Indonesian Recent in the Table view of HOM-031: Edited is the first column to drop at 1024 px (HOM-080). The link is Go to Plan, as in English.
  const idRecent = `<section class="sec"><div class="sh"><span class="cap">Jadwal terbaru</span><span class="sr"><span class="sg" role="group" aria-label="Tampilan"><button type="button" aria-pressed="false">Kartu</button><button type="button" aria-pressed="true">Tabel</button></span><button type="button" class="lnk">Ke Plan ${ic('arrow')}</button></span></div><table class="tb"><thead><tr><th>Nama</th><th style="width:110px">Kode</th><th style="width:84px;text-align:right">Aktivitas</th><th style="width:110px">Tanggal data</th></tr></thead><tbody><tr><td class="nm">Riverside Depot — new build</td><td class="mu">DEMO-RIV</td><td class="num">30</td><td class="mu">15-Jul-24</td></tr><tr><td class="nm">Demo and benchmark: 1km road #5<span class="tag">Demo</span></td><td class="mu">SP-ROAD-5</td><td class="num">17</td><td class="mu">—</td></tr></tbody></table></section>`;
  // HOM-080: no Dropzone at 1024 px, so the composer takes the drop highlight
  const dropBox = `<div class="cmp drop" role="region" aria-label="Drop a schedule file"><span class="dt">Drop to import into Solvarium</span><div class="fmts"><span>.xer</span><span>.xml</span><span>.p6xml</span><span>.json</span><span>.sprj</span><span>.xlsx</span><span>.xlsm</span><span>.csv</span><span>.sm</span></div><span class="ds">The open project stays as it is until you press Import.</span></div>`;
  const en = nb(`${hello()}${composer()}${starts()}${recent(3)}`, 'c-S-top', 'c-S-status');
  const drop = nb(`${hello()}${dropBox}<div class="fade">${starts()}${recent(3)}</div>`, 'c-S-top', 'c-S-status');
  const idStart = (i, t) => `<button type="button" class="sb">${ic(i)}${t}</button>`;
  const id = nb(`<div class="hello"><h1 class="hi">Selamat siang, Enrico</h1><p class="ctx"><b>Riverside Depot — new build</b> · 30 aktivitas · tanggal data 15-Jul-24</p></div><div class="cmp"><textarea class="tx" aria-label="Pesan untuk Skedy" placeholder="Tanyakan kepada Skedy tentang jadwal ini, atau letakkan berkas jadwal di sini"></textarea><div class="cf"><button type="button" class="ib" aria-label="Lampirkan berkas jadwal">${ic('clip')}</button><button type="button" class="ch">${ic('folder')}Riverside Depot — new build${ic('chev', 'cv')}</button><button type="button" class="ch st"><i class="dot"></i>Skedy · Sonnet</button><span class="hint">Enter kirim</span><button type="button" class="bt" disabled>Kirim</button></div></div><section class="sec"><div class="sh"><span class="cap">Mulai dari</span><button type="button" class="lnk">Lainnya di Asisten ${ic('arrow')}</button></div><div class="starts">${idStart('import', 'Impor jadwal')}${idStart('plus', 'Proyek baru')}${idStart('build', 'Bangun bersama Skedy')}${idStart('health', 'Kesehatan jadwal')}${idStart('crit', 'Lintasan kritis')}${idStart('list', 'Ringkasan jadwal')}</div></section>${idRecent}`, 'c-Si-top', 'c-Si-status');
  const views = [{ id: 'en', label: 'English', html: en, first: true }, { id: 'drop', label: 'Drop', html: drop }, { id: 'id', label: 'Indonesian', html: id }];
  const body = `<div class="board">${header('HM07', 'At 1024 px, with long strings', 'The smallest supported window, by keyboard, with long strings.', views)}<div class="nrw"><div class="win s">
${swaps(views)}
</div><div class="side">${noteCards([
    ['PRD rows', ['HOM-080 no sideways scroll, starts go to 2 columns, Edited drops first', 'HOM-080 no Dropzone here: the composer takes the drop highlight (Drop)', 'HOM-081 keys <code>ws.home.*</code> in every language', 'HOM-082 Indonesian and Arabic right-to-left hold']],
    ['Keyboard order', ['Composer, Attach, schedule chip, status chip, Send', 'Starts, left to right', 'Recent rows, Enter opens', 'Esc closes the schedule list']],
    ['Note', ['Tab row folds into More, Home stays first', 'Indonesian text here is a draft for layout, not reviewed copy', 'Indonesian shows Recent as Table; its link is Go to Plan, as in English', 'The real page scrolls below the fold; the mock clips']],
  ])}</div></div></div>`;
  writeFileSync(`${R}/HM07-1024-long-strings.dc.html`, page('HM07 At 1024 px', body, logicOf(views, 'en'), 1640, 1360));
  boards.push({ file: 'HM07-1024-long-strings.dc.html', title: 'HM07 · At 1024 px, with long strings', code: 'HM07', name: 'At 1024 px, with long strings', ext: 'Smallest window, keyboard order, long strings.' });
}

const fig = (fs) => `<figure>${[fs].flat().map(f => `<img src="img/${f}.png" alt="${f}, template B1">`).join('')}</figure>`;
const tabs = (on) => '<div class="at">' + ['Thread', 'Review', 'Team', 'Runs', 'Knowledge'].map(t => `<span${t === on ? ' class="on"' : ''}>${t}</span>`).join('') + '</div>';
const assist = (on, cols, figs) => `<div class="v"><img src="img/a-top.png" width="1528" height="214" alt="Title row, tab row and ribbon, Assist selected"><div class="mid"><img class="rail" src="img/a-rail.png" width="25" height="722" alt="Icon rail"><div class="as">${tabs(on)}<div class="ab" style="grid-template-columns: ${cols}">${figs.map(fig).join('')}</div></div></div><img src="img/c-L-status.png" width="1528" height="24" alt="Status bar"></div>`;
board('HM08-assist-lab', 'HM08', 'Assist as the lab: five screens of real B1 components', 'The agent page keeps everything it has and gains Review, Team, Runs and Knowledge.', [
  { id: 'before', label: 'Before', html: shot('b-assist', 'Today: the Assist page') },
  { id: 'th', label: 'Thread', html: assist('Thread', '1.3fr 1fr 1fr', [['ai-answer', 'chat-composer'], ['thinking-state', 'tool-call-card'], ['model-picker', 'thinking-loader']]) },
  { id: 'rv', label: 'Review', html: assist('Review', '2fr 1fr', ['review-center', ['approval-card', 'agent-ledger', 'decision-inbox']]) },
  { id: 'tm', label: 'Team', html: assist('Team', '1fr 1fr', ['agent-tree', 'agent-cursors']) },
  { id: 'rn', label: 'Runs', html: assist('Runs', '1fr 1fr', ['trace-waterfall', ['plan-vs-actual', 'fan-out-grid']]) },
  { id: 'kn', label: 'Knowledge', html: assist('Knowledge', '1fr 1fr 1fr', ['memory-panel', ['context-map', 'kpi-chart'], 'autonomy-dial']) },
], [
  ['PRD rows', ['HOM-110 five sub-screens, nothing removed', 'HOM-111 real B1 source, vendored, lazy', 'HOM-112 catalogue sample text never ships', 'HOM-113 run log foundation', 'HOM-114 run log pieces show a labelled Sample data until a logged run']],
  ['Read this', ['Component pictures are real B1 renders from the catalogue', 'They still hold catalogue sample text; that text never ships', 'The app shows real data, the labelled sample of HOM-114, or an EmptyState', 'Boards HM09 to HM14 say what fills each one']],
  ['Shared with Home', ['Same chat session, memory and lessons', 'Accept in either place writes the same decision', 'An improvement learned in one shows in the other']],
], 'rv');

const LAB = { R: 'Real data today', N: 'Needs run log' };
// HOM-114: a run log piece shows a labelled sample until a logged run replaces it; comment and usage pieces keep their EmptyState
const NOSAMPLE = new Set(['comment-thread', 'comments-panel', 'usage-meter']);
function group(file, code, name, ext, items) {
  const rows = Math.ceil(items.length / 3), h = 170 + rows * 446 + 44;
  const body = `<div class="gb"><div class="hdt"><span class="ey">${code}</span><h1 class="ttl">${name}</h1><p class="ext">${ext}</p></div><div class="gg">${items.map(([sl, t, st, w]) => `<figure class="gi"><div class="gf">${st === 'N' && !NOSAMPLE.has(sl) ? '<span class="smp">Sample data</span>' : ''}<img src="img/${sl}.png" alt="${t}, template B1"></div><figcaption class="gc"><span class="gt">${t}<span class="gs ${st}">${LAB[st]}</span></span><span class="gw">${w}</span></figcaption></figure>`).join('')}</div></div>`;
  writeFileSync(`${R}/${file}.dc.html`, page(`${code} ${name}`, body, 'renderVals() { return {}; }', 1640, h));
  boards.push({ file: file + '.dc.html', title: `${code} · ${name}`, code, name, ext, h, group: true });
}
group('HM09-home-pieces', 'HM09', 'Home pieces', 'Real B1 components on Home.', [
  ['dropzone', 'Dropzone', 'R', 'Home. onUpload calls importFile; accept and maxSize from uploadGuard.'],
  ['project-card', 'Project Card', 'R', 'Recent schedules, from the Projects store.'],
  ['segmented-control', 'Segmented Control', 'R', 'Cards or Table on Recent schedules.'],
  ['toaster', 'Toaster', 'R', 'Import finished and background jobs, from wsJobs. A failed import shows the HOM-060 panel, not a toast.'],
  ['smart-recommendation', 'Smart Recommendation', 'R', 'Under the composer when a schedule is open (HM15). One next step from agent/insights.js.'],
  ['setup-guide', 'Setup Guide', 'R', 'First run, under the composer (HM15): import, save, ask, connect a model.'],
  ['progress-tracker', 'Progress Tracker', 'R', 'First run progress beside the setup guide (HM15).'],
  ['tips-panel', 'Tips Panel', 'R', 'Tips from task presets when no schedule is open (HM15).'],
  ['notification-stack', 'Notification Stack', 'R', 'Alerts F76 and What is new, in the side menu (HM15).'],
]);
group('HM10-thread', 'HM10', 'Assist · Thread', 'The conversation, with what Skedy does shown as it happens.', [
  ['chat-composer', 'Chat Composer', 'R', 'Home and Assist composer.'],
  ['ai-answer', 'AI Answer', 'R', 'Replies with sources, from agentChat and sources.js.'],
  ['cited-answer', 'Cited Answer', 'R', 'Knowledge answers, passages from kbChat.'],
  ['thinking-state', 'Thinking State', 'R', 'Processing steps from steps.js.'],
  ['thinking-loader', 'Thinking Loader', 'R', 'Short wait on Home.'],
  ['tool-call-card', 'Tool Call Card', 'R', 'The tool of each turn, named by agentChat.'],
  ['message-actions', 'Message Actions', 'R', 'Copy, Fork, Thumbs on each reply.'],
  ['model-picker', 'Model Picker', 'R', 'Provider and model, from models.js.'],
  ['prompt-library', 'Prompt Library', 'R', 'Task presets with {wbs} and {act} variables.'],
  ['command-menu', 'Command Menu', 'R', 'Ctrl+K, from cmdRegistry.'],
]);
group('HM11-review', 'HM11', 'Assist · Review', 'Every change waits here, then leaves a record.', [
  ['review-center', 'Review Center', 'R', 'Pending proposals, by risk.'],
  ['approval-card', 'Approval Card', 'R', 'One proposal on Home and in the thread.'],
  ['inline-diff', 'Inline Diff', 'R', 'Before and after of each edit.'],
  ['change-summary', 'Change Summary', 'R', 'Impact on finish, float and cost.'],
  ['decision-inbox', 'Decision Inbox', 'R', 'Proposals that need the planner.'],
  ['agent-ledger', 'Agent Ledger', 'R', 'Audit log and version history, with undo.'],
  ['permission-request', 'Permission Request', 'R', 'T2 and T3 tools, from tiers.js toolGate.'],
  ['decision-tree', 'Decision Tree', 'N', 'Scenario options with consequences.'],
  ['comment-thread', 'Comment Thread', 'N', 'Needs a comment store.'],
  ['comments-panel', 'Comments Panel', 'N', 'Needs a comment store.'],
]);
group('HM12-team', 'HM12', 'Assist · Team', 'The twelve specialists working together. No multi-agent run exists today, so each shows a labelled sample (HOM-114).', [
  ['agent-cursors', 'Agent Cursors', 'N', 'Specialists on a report draft or the Gantt, as named pointers.'],
  ['agent-tree', 'Agent Tree', 'N', 'Skedy and who it started. Roster from roster.js.'],
  ['agent-graph', 'Agent Graph', 'N', 'Specialists and the tools of tiers.js.'],
  ['agent-handoff', 'Agent Handoff', 'N', 'What context passed between specialists.'],
  ['agent-lanes', 'Agent Lanes', 'N', 'One lane per specialist. Fits a Gantt audience.'],
  ['delegate-board', 'Delegate Board', 'N', 'Drag a task onto a specialist.'],
  ['conflict-radar', 'Conflict Radar', 'N', 'Two specialists editing the same activities.'],
]);
group('HM13-runs', 'HM13', 'Assist · Runs', 'What ran, how long it took, where it went wrong. Run log pieces show a labelled sample until a logged run (HOM-114).', [
  ['agent-monitor', 'Agent Monitor', 'R', 'One optimize or routine run.'],
  ['agent-inbox', 'Agent Inbox', 'R', 'Routines and background jobs from wsJobs.'],
  ['agent-findings', 'Agent Findings', 'R', 'DCMA checks and Fuse findings as they run.'],
  ['fan-out-grid', 'Fan-out Grid', 'N', 'Monte Carlo or optimizer restarts as cells.'],
  ['parallel-attempts', 'Parallel Attempts', 'N', 'Optimizer strategies racing.'],
  ['trace-waterfall', 'Trace Waterfall', 'N', 'Model and tool calls with honest timing.'],
  ['plan-vs-actual', 'Plan vs Actual', 'N', 'Steps against the plan of a run.'],
  ['agent-plan', 'Agent Plan', 'N', 'Review steps before a Plan mode run.'],
  ['agent-steering', 'Agent Steering', 'N', 'Queue a note while it runs.'],
  ['agent-queue', 'Agent Queue', 'N', 'Routine backlog.'],
  ['fallback-chain', 'Fallback Chain', 'N', 'Model, then rules.'],
]);
group('HM14-knowledge', 'HM14', 'Assist · Knowledge', 'What Skedy knows, what it may do, what it costs. Shared with Home.', [
  ['memory-panel', 'Memory Panel', 'R', 'agent/memory and lessons, with forget and undo.'],
  ['context-map', 'Context Map', 'R', 'Parts of buildGrounding, sized.'],
  ['context-window', 'Context Window', 'R', 'Same data as cells.'],
  ['autonomy-dial', 'Autonomy Dial', 'R', 'Apply mode from autoApply, tiers locked.'],
  ['integration-picker', 'Integration Picker', 'R', 'Providers, from models.js.'],
  ['integration-settings', 'Integration Settings', 'R', 'One provider card.'],
  ['experiment-card', 'Experiment Card', 'R', 'Accuracy benchmark, rules against model.'],
  ['kpi-chart', 'KPI Chart', 'R', 'Benchmark score over time.'],
  ['compact-breakdown', 'Compact Breakdown', 'R', 'Replies by intent.'],
  ['breakdown-chart', 'Breakdown Chart', 'R', 'Feedback by template.'],
  ['filter-menu', 'Filter Menu', 'R', 'History and Review filters.'],
  ['combobox', 'Combobox', 'R', 'Schedule chip and scope pick.'],
  ['date-range-picker', 'Date Range Picker', 'R', 'History range.'],
  ['usage-meter', 'Usage Meter', 'N', 'Tokens and cost, once counted.'],
]);
// ---------- HM15: the Home menu bar and side menu (HOM-007 to HOM-009), and the five HM09 pieces placed ----------
// Every item names its command in app/src/workspace/logic/commands.js (buildCommands: built-ins, open:<feature>, tab:<key>, view:<key>, proj:<id>).
// Item: [icon, label, command, key, needs a schedule, flag]. icon 'pick' = recent schedule list, 'seg' = Cards or Table. flag = not a palette command today.
const MENU = [
  ['file', 'File', 'Start, open, bring in and send out a schedule.', [
    ['New', [['plus', 'New project', 'act:new-project', '', 0, 'menuBar.js action'], ['folder', 'Project folders', 'open:F181']]],
    ['Open', [['folder', 'Open from storage', 'open-storage', 'Ctrl+O'], ['file', 'Open a file', 'open-file', 'Ctrl+Shift+O'], ['list', 'Windows and layouts', 'open:U02', 'Shift+F5']]],
    ['Open a recent schedule', [['pick', 'Riverside Depot — new build', 'proj:<id>']]],
    ['Import', [['import', 'Import wizard', 'open:F16'], ['import-t', 'Import from text', 'import-text', 'F4', 1]]],
    ['Save and export', [['file', 'Save version', 'save-version', 'Ctrl+S', 1], ['arrow', 'Export', 'open:F12'], ['file', 'Print preview', 'print-preview', 'Ctrl+P']]],
    ['Close', [['err', 'Close project', 'close-project', '', 1]]],
  ]],
  ['conn', 'Connections', 'Bring schedules in from other tools and send them back.', [
    ['Primavera P6', [['import', 'Import XER or XML', 'open:F16'], ['arrow', 'Export XER', 'open:F12']]],
    ['MS Project', [['import', 'Import XML', 'open:F16'], ['arrow', 'Export XML', 'open:F12']]],
    ['Spider Project', [['list', 'Spider tables', 'open:F13'], ['build', 'Run a script', 'open:F100']]],
    ['Excel', [['file', 'Link a workbook', 'open:F147'], ['import-t', 'Excel sync', 'open:F114'], ['list', 'GridCraft', 'open:F182']]],
    ['Models and agents', [['ok', 'Models', 'tab:models'], ['build', 'Agents and MCP', 'open:F173']]],
  ]],
  ['skedy', 'Skedy', 'Ask Skedy, run a check, and see what it knows.', [
    ['Ask', [['build', 'Open Assist', 'tab:agent'], ['list', 'Agent team', 'open:F183']]],
    ['Checks', [['health', 'Schedule health', 'open:F85', '', 1], ['crit', 'Critical path', 'critical-path', '', 1]]],
    ['Knowledge', [['list', 'Knowledge base', 'open:F87'], ['build', 'Skills and routines', 'open:F86']]],
    ['Model', [['ok', 'Models', 'tab:models']]],
  ]],
  ['view', 'View', 'Choose how Home lists schedules and how the app looks.', [
    ['Recent schedules', [['seg', 'Cards or Table', 'Home state, HOM-031', '', 0, 'Home state']]],
    ['Look', [['health', 'Themes and contrast', 'open:F56'], ['list', 'Workplace colours', 'open:F40']]],
    ['Language', [['', 'English', 'lang-en', 'Alt+Shift+E'], ['', 'Indonesian', 'lang-id', 'Alt+Shift+I'], ['list', 'Language and date order', 'open:F50']]],
    ['Panels', [['list', 'Status bar', 'view:panel:status'], ['ok', 'Focus mode', 'focus-mode', 'Ctrl+Alt+F'], ['list', 'Workspace presets', 'open:U09']]],
  ]],
  ['help', 'Help', 'Find a command, learn a key, or take a tour.', [
    ['Find', [['list', 'Command palette', 'palette', 'Ctrl+K'], ['list', 'Keyboard shortcuts', 'hotkeys'], ['list', 'Shortcut overlay', 'shortcut-overlay', '?']]],
    ['Learn', [['file', 'Help', 'help', 'F1'], ['build', 'Tutorials', 'open:F42'], ['arrow', 'Updates tour', 'updates-tour']]],
    ['About', [['plus', 'What is new', 'whats-new'], ['ok', 'About Solvarium', 'open:F29'], ['file', 'Licence', 'open:F97']]],
  ]],
  ['quick', 'Quick access', 'The commands used most, one click away. Quick favourites stay on the title row.', [
    ['Go', [['arrow', 'Back', 'back', 'Alt+Left'], ['arrow', 'Forward', 'forward', 'Alt+Right'], ['folder', 'Projects', 'main-window', 'F11']]],
    ['Do', [['file', 'Save version', 'save-version', 'Ctrl+S', 1], ['file', 'Open a file', 'open-file', 'Ctrl+Shift+O'], ['file', 'Print preview', 'print-preview', 'Ctrl+P']]],
    ['Find', [['list', 'Command palette', 'palette', 'Ctrl+K'], ['list', 'Find', 'find', 'Ctrl+F', 1]]],
    ['Favourites', [['plus', 'Edit favourites', 'open:U06']]],
  ]],
];
const mItem = ([i, t, , k, n], none, fresh) => i === 'pick'
  ? `<button type="button" class="pk" aria-haspopup="listbox"${fresh ? ' aria-disabled="true"' : ''}>${ic('folder')}${fresh ? 'No schedules yet' : t}${ic('chev', 'cv')}</button>`
  : i === 'seg' ? `<span class="sg" role="group" aria-label="Recent schedules"><button type="button" aria-pressed="true">Cards</button><button type="button" aria-pressed="false">Table</button></span>`
  : `<button type="button" class="mi"${n && none ? ' aria-disabled="true" title="Needs a schedule"' : ''}>${i ? ic(i) : ''}${t}${k ? `<kbd>${k}</kbd>` : ''}</button>`;
const menuBar = (on, { none = false, side = false, narrow = false, fresh = false } = {}) => { // none: items that need a schedule are greyed, the reason is the first line of the tab sentence (HOM-041)
  const m = MENU.find(x => x[0] === on), shown = narrow ? MENU.slice(0, 4) : MENU;
  const groups = narrow ? m[3].slice(0, 3) : m[3], folded = narrow ? m[3].slice(3) : [];
  const tabsRow = `<div class="mbt" role="tablist" aria-label="Home menu"><button type="button" class="tg" aria-expanded="${side}" aria-controls="home-side" aria-label="Side menu">${ic('list')}${narrow ? '' : 'Side menu'}</button>${shown.map(x => `<button type="button" role="tab" aria-selected="${x[0] === on}">${x[1]}</button>`).join('')}${narrow ? `<button type="button" aria-haspopup="menu">More ${ic('chev', 'cv')}</button>` : ''}</div>`;
  const grp = ([gl, items]) => `<div class="grp"><div class="gi3">${items.map(it => mItem(it, none, fresh)).join('')}</div><span class="gl">${gl}</span></div>`;
  const more = narrow ? `<div class="grp"><div class="gi3">${folded.map(([gl]) => `<button type="button" class="mi" aria-haspopup="menu">${gl}${ic('chev', 'cv')}</button>`).join('')}<button type="button" class="mi">About this tab</button></div><span class="gl">More</span></div>` : '';
  return `<div class="mb">${tabsRow}<div class="mbp" role="tabpanel" aria-label="${m[1]}">${groups.map(grp).join('')}${more}${narrow ? '' : `<p class="mbd">${none ? '<b>Greyed items need an open schedule.</b>' : ''}${m[2]}<button type="button" class="lnk">More about this tab ${ic('arrow')}</button></p>`}</div></div>`;
};
const smRow = (i, t, n) => `<button type="button" class="smr">${ic(i)}<span>${t}</span>${n != null ? `<i>${n}</i>` : ''}</button>`;
const sideMenu = () => `<nav class="sm" id="home-side" aria-label="Home side menu"><button type="button" class="smn">${ic('plus')}New chat</button>`
  + `<div class="smc">${ic('chev')}Schedules</div>${smRow('folder', 'Riverside Depot — new build', 30)}${smRow('folder', 'Demo and benchmark: 1km road #5', 17)}${smRow('folder', 'PSPLIB j301_1', 30)}${smRow('folder', 'PSPLIB j120', 120)}<button type="button" class="smr va">View all ${ic('arrow')}</button>`
  + `<div class="smc">${ic('chev')}Places</div>${smRow('folder', 'Projects')}${smRow('build', 'Assist')}${smRow('ok', 'Models')}`
  + `<div class="smc">${ic('chev')}Add-ins</div>${smRow('list', 'GridCraft spreadsheet')}${smRow('file', 'Solvarium for Excel')}${smRow('plus', 'Store')}`
  + `<div class="smc">${ic('chev')}Alerts and what is new</div><img class="nst" src="img/notification-stack.png" width="224" height="119" alt="Notification Stack, template B1">`
  + `<div class="smf"><span class="av">E</span><span class="wn">Local workspace</span><span class="sg" role="group" aria-label="Language"><button type="button" aria-pressed="true">EN</button><button type="button" aria-pressed="false">ID</button></span><button type="button" class="bg">Theme</button></div></nav>`;
const homeV = (inner, { tab = 'file', none = false, side = false, fresh = false, st = 'c-L-status' } = {}) => `<div class="v"><img src="img/c-L-top.png" width="1528" height="80" alt="Title row and tab row, Home selected">${menuBar(tab, { none, side, fresh })}<div class="mid"><img class="rail" src="img/c-L-rail.png" width="25" height="856" alt="Icon rail">${side ? sideMenu() : ''}<main class="pg"><div class="col">${inner}</div></main></div><img src="img/${st}.png" width="1528" height="24" alt="Status bar"></div>`;
const smartRec = `<section class="sec" aria-label="Skedy suggests"><div class="sh"><span class="cap">Skedy suggests</span></div><div class="pcs"><img src="img/smart-recommendation.png" width="454" height="161" alt="Smart Recommendation, template B1"></div></section>`;
const getStarted = `<section class="sec" aria-label="Get started"><div class="sh"><span class="cap">Get started</span></div><div class="pcs"><img src="img/setup-guide.png" width="245" height="230" alt="Setup Guide, template B1"><img src="img/progress-tracker.png" width="338" height="230" alt="Progress Tracker, template B1"></div></section>`;
const tipsSec = `<section class="sec" aria-label="Tips"><div class="sh"><span class="cap">Tips</span></div><div class="pcs"><img src="img/tips-panel.png" width="486" height="290" alt="Tips Panel, template B1"></div></section>`;
const openPage = `${hello()}${composer()}${smartRec}${starts()}${recent(3)}`;
{
  const n1024 = `<div class="f1024"><div class="win s"><div class="v"><img src="img/c-S-top.png" width="1024" height="80" alt="Title row and tab row, Home selected">${menuBar('file', { narrow: true })}<div class="mid"><img class="rail" src="img/c-S-rail.png" width="25" height="664" alt="Icon rail"><main class="pg"><div class="col">${hello()}${composer()}${starts()}${recent(3)}</div></main></div><img src="img/c-S-status.png" width="1024" height="24" alt="Status bar"></div></div><div class="side">${noteCards([
    ['At 1024 px', ['Help and Quick access fold into More; File stays first', 'Groups past the third fold into More by name', 'The tab sentence moves to About this tab', 'The side menu starts closed', 'No sideways scroll, no item lost (HOM-009)']],
    ['Keyboard', ['Tab reaches Side menu, then the tab list', 'Left and Right move between tabs, Enter opens', 'Down enters the groups of the open tab', 'Esc closes the side menu, focus returns to its toggle']],
  ])}</div></div>`;
  const cmb = (title, groups) => `<div class="cmb"><h3>${title}</h3>${groups.map(([gl, items]) => `<span class="gh">${gl}</span>${items.map(([, t, c, , n, f]) => `<div><span>${t}${n ? ' · needs a schedule' : ''}</span><code${f ? ' class="fl"' : ''}>${String(c).replace('<id>', '&lt;id&gt;')}</code></div>`).join('')}`).join('')}</div>`;
  const sideMap = [
    ['Top', [['', 'New chat', 'Assist new chat', '', 0, 1]]],
    ['Schedules', [['', 'A recent schedule', 'proj:<id>'], ['', 'View all', 'tab:projects']]],
    ['Places', [['', 'Projects', 'tab:projects'], ['', 'Assist', 'tab:agent'], ['', 'Models', 'tab:models'], ['', 'Templates', 'left out', '', 0, 1]]],
    ['Add-ins', [['', 'GridCraft spreadsheet', 'open:F182'], ['', 'Solvarium for Excel', 'open:F144'], ['', 'Store', 'open:F171']]],
    ['Alerts', [['', 'Alerts', 'open:F76'], ['', 'What is new', 'whats-new']]],
    ['Footer', [['', 'Language', 'lang-en, lang-id'], ['', 'Theme', 'open:F56']]],
  ];
  const map = `<div class="cmap">${MENU.map(m => cmb(m[1], m[3])).join('')}${cmb('Side menu', sideMap)}<div class="cmb"><h3>For the owner</h3><p>Green: a command in <code>commands.js</code> today. Amber: not a palette command yet.</p><p>HOM-007 names <code>cmdRegistry</code>. That file is the Spider script registry; the UI command list is <code>commands.js</code> (F28). This board reads HOM-007 as <code>commands.js</code>.</p><p>New project is a menu bar action (<code>menuBar.js</code>), and New chat lives in Assist. Step 2 adds both to the palette, or they are left out.</p><p>Templates has no command, so it is left out of Places.</p><p>Cards or Table is Home's own switch (HOM-031).</p></div></div>`;
  const views = [
    { id: 'before', label: 'Before', html: shot('b-projects', 'Today: no Home menu; the app opens on Projects with the ribbon') },
    { id: 'file', label: 'File', html: homeV(openPage, { tab: 'file' }) },
    { id: 'conn', label: 'Connections', html: homeV(openPage, { tab: 'conn' }) },
    { id: 'skedy', label: 'Skedy', html: homeV(openPage, { tab: 'skedy' }) },
    { id: 'view', label: 'View', html: homeV(openPage, { tab: 'view' }) },
    { id: 'help', label: 'Help', html: homeV(openPage, { tab: 'help' }) },
    { id: 'quick', label: 'Quick access', html: homeV(openPage, { tab: 'quick' }) },
    { id: 'side', label: 'Side menu', html: homeV(`${hello()}${composer()}${starts()}${recent(3)}`, { side: true }) },
    { id: 'first', label: 'First run', html: homeV(`${hello(true)}${composer({ none: true })}${getStarted}${starts(true)}`, { none: true, fresh: true, st: 'c-L-status0' }) },
    { id: 'none', label: 'Nothing open', html: homeV(`${hello(true)}${composer({ none: true })}${starts(true)}${tipsSec}`, { none: true, st: 'c-L-status0' }) },
    { id: 'narrow', label: '1024 px', html: n1024 },
    { id: 'map', label: 'Command map', html: map },
  ];
  views.forEach(v => { v.first = v.id === 'file'; });
  const body = `<div class="board tall"><div class="hd2"><div class="hdt"><span class="ey">HM15</span><h1 class="ttl">Home menu bar and side menu</h1><p class="ext">Detailed like the Milestone ribbon, with Solvarium's own commands. The owner confirms the tabs and items here.</p></div><div class="vw" role="group" aria-label="Compare">${views.map(v => `<button type="button" aria-pressed="{{is_${v.id}}}" onClick="{{go_${v.id}}}">${v.label}</button>`).join('')}</div></div><div class="win">
${swaps(views)}
</div><div class="notes">${noteCards([
    ['PRD rows', ['HOM-007 menu bar in the ribbon place: six tabs, labelled groups, one sentence per tab', 'HOM-008 side menu in the left panel: New chat, Schedules, Places, Add-ins, footer', 'HOM-009 tokens, keyboard, 1024 px, every string in <code>ws.home.*</code>', 'HOM-041 an item that needs a schedule is greyed with the reason (Nothing open)']],
    ['Five HM09 pieces placed', ['Smart Recommendation: under the composer when a schedule is open', 'Setup Guide and Progress Tracker: first run, under the composer', 'Tips Panel: under the starts when no schedule is open', 'Notification Stack: Alerts and what is new, in the side menu', 'Owner: Alerts is a group added to HOM-008. Confirm or move it']],
    ['Read this', ['Structure and detail follow milestone.yraveragehub.io; look and commands are ours', 'Every item names its command: see Command map', 'Recent rows and counts come from the Projects store', 'Piece pictures are B1 catalogue renders with sample text', 'The page scrolls below the fold; the mock clips']],
  ])}</div></div>`;
  writeFileSync(`${R}/HM15-menu-bar.dc.html`, page('HM15 Home menu bar and side menu', body, logicOf(views, 'file'), 1640, 1480));
  boards.push({ file: 'HM15-menu-bar.dc.html', title: 'HM15 · Home menu bar and side menu', code: 'HM15', name: 'Home menu bar and side menu', ext: 'Six menu tabs, the side menu, 1024 px, and the five HM09 pieces placed.', h: 1480, own: true });
}

writeFileSync(R + '/Main.dc.html', page('Solvarium Home tab', `<div class="cvr"><div style="display: flex; flex-direction: column; gap: 12px"><span class="ey">Solvarium · canvas version 4 · draft for owner review · 2 Nov 2026</span><h1>Home tab</h1><p class="lead">A dedicated first tab: drop a schedule or ask Skedy one question, in a simpler form than Assist. Same structure as the Milestone home, drawn with Solvarium tokens on the real app chrome.</p></div>
<div class="two"><div class="blk"><h2>Stays simple</h2><ul><li>Heading, composer, six starts, recent schedules</li><li>No ribbon, no panes, no modes, no model pickers</li><li>Accept works here too; Assist stays the lab for detail</li></ul></div><div class="blk"><h2>Reuses</h2><ul><li>The importers and the import check of today</li><li>The same Skedy, parser, chat session and presets</li><li>B1 pieces: Table, Section, EmptyState, .btn, .tag</li></ul></div><div class="blk"><h2>How to read a board</h2><ul><li>Before is the live app, captured 2 Nov 2026 on the demo</li><li>After uses real title row, rail and status bar captures</li><li>Each board lists its PRD rows: <span style="font-family: var(--font-code); font-size: 13px">docs/requirements/home-tab.prd.md</span></li></ul></div><div class="blk"><h2>Owner decided, 2 Nov</h2><ul><li>App opens on Home, Home is the first screen</li><li>Recent as cards with thumbnails, table as a switch</li><li>Greeting by time of day with name, funny at night</li><li>Accept on both; Assist is the lab; one shared knowledge</li><li>Most uiux B1 components go on Assist as a showcase</li></ul></div></div></div>`, 'renderVals() { return {}; }', 1640, 760));

const IH = 300 + boards.length * 52; // the Index grows with the boards, so no row is clipped
writeFileSync(R + '/Index.dc.html', page('Index of boards', `<div class="cvr" style="height: ${IH}px"><div style="display: flex; flex-direction: column; gap: 8px"><span class="ey">Index</span><h1>Every state and its board</h1></div><table class="idx"><thead><tr><th style="width:110px">Board</th><th style="width:560px">State</th><th>What it shows</th></tr></thead><tbody>${boards.map(b => `<tr><td><a href="${b.file}">${b.code}</a></td><td>${b.name}</td><td>${b.ext}</td></tr>`).join('')}</tbody></table></div>`, 'renderVals() { return {}; }', 1640, IH));

const W = 1640, H = 1360, gx = 80;
const b = { 'Main.dc.html': { x: 0, y: 300, w: W, h: 760, title: 'Cover: Solvarium Home tab' }, 'Index.dc.html': { x: W + gx, y: 300, w: W, h: IH, title: 'Index: every state and its board' } };
boards.filter(x => !x.group && !x.own).forEach((x, i) => { const c = i < 4 ? i : i - 4, y = i < 4 ? 2020 : 3900; b[x.file] = { x: c * (W + gx), y, w: W, h: H, title: x.title, is_interactive: true }; });
boards.filter(x => x.group).forEach((x, i) => { b[x.file] = { x: (i % 3) * (W + gx), y: i < 3 ? 5640 : 8200, w: W, h: x.h, title: x.title }; });
boards.filter(x => x.own).forEach((x) => { b[x.file] = { x: 2 * (W + gx), y: 300, w: W, h: x.h, title: x.title, is_interactive: true }; });
writeFileSync(R + '/canvas.json', JSON.stringify({ v: 3, createdOnFiles: { v: 1, at: new Date().toISOString() }, title: 'Solvarium Home tab', launch: { view: 'canvas' }, pages: [], boards: b, order: Object.keys(b),
  notes: { 'n-start': { x: 0, y: 0, text: 'Home tab: start here', kind: 'title1', maxW: 3360 }, 'n-menu': { x: 2 * (W + gx), y: 0, text: 'Version 4: Home menu bar and side menu', kind: 'title1', maxW: W }, 'n-drop': { x: 0, y: 1720, text: 'Open, drop, import, fail', kind: 'title1', maxW: 6800 }, 'n-ans': { x: 0, y: 3600, text: 'Answer, no project, smallest window, Assist lab', kind: 'title1', maxW: 6800 }, 'n-uix': { x: 0, y: 5340, text: 'uiux B1 components, what fills each one', kind: 'title1', maxW: 5080 } }, designSystems: [] }));
console.log(Object.keys(b).length);
