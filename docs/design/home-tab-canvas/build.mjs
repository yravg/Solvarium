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
  ['PRD rows', ['HOM-040 no active Projects version and no loaded schedule with activities (start plan counts as open)', 'HOM-041 reasons on disabled starts', 'HOM-042 a question starts no edit', 'HOM-043 empty state with a demo']],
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
const menuBar = (on, { none = false, side = false, narrow = false, fresh = false, menu = MENU } = {}) => { // none: items that need a schedule are greyed, the reason is the first line of the tab sentence (HOM-041)
  const m = menu.find(x => x[0] === on), shown = narrow ? menu.slice(0, 4) : menu;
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

// ---------- Version 5: Home as hub (docs/requirements/home-hub.prd.md). HM16 work pane, HM17 Session rail, HM18 SolvaMods ----------
// Pane bodies are captures of the live windows at pane width (demo Riverside Depot, 2 Nov 2026); their own title row is cut, the pane tab replaces it.
const css5 = String.raw`
.wp{flex:none;display:flex;flex-direction:column;background:var(--surface);border-left:1px solid var(--line-2);min-height:0;overflow:hidden}
.wpt{flex:none;height:34px;display:flex;align-items:stretch;gap:0;padding:0 4px 0 0;background:var(--panel);border-bottom:1px solid var(--line-2)}
.wtb{border:0;background:transparent;display:inline-flex;align-items:center;gap:6px;padding:0 6px 0 12px;max-width:190px;font-size:12.5px;font-weight:500;color:var(--muted);border-right:1px solid var(--line);border-bottom:2px solid transparent}
.wtb span:first-child{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wtb[aria-selected=true]{background:var(--surface);color:var(--text);font-weight:600;border-bottom-color:var(--accent)}
.wtb .wx{width:18px;height:18px;border-radius:var(--radius-s);display:inline-flex;align-items:center;justify-content:center;font-size:14px;color:var(--muted)}
.wtb.terr span:first-child{color:var(--bad-ink)}
.wsp{flex:1}
.ib2{width:28px;height:28px;align-self:center;border:0;border-radius:var(--radius-m);background:transparent;display:inline-flex;align-items:center;justify-content:center;flex:none}
.ib2.on{background:var(--accent-soft)}
.ib2 img{width:14px;height:14px}
.wpb{flex:1;min-height:0;overflow:hidden;position:relative;background:var(--surface)}
.wpc{display:block;margin-top:-36px}
.wpc.dim{opacity:.35}
.wpe{padding:24px 20px;display:flex;flex-direction:column;gap:12px}
.wpe .em{background:var(--surface)}
.wpn{position:absolute;left:16px;right:16px;top:16px;z-index:2;padding:12px 14px;border-radius:var(--radius-l);background:var(--warn-soft);box-shadow:inset 0 0 0 1px var(--warn-line);display:flex;flex-direction:column;gap:8px;font-size:13px;line-height:19px}
.wpn b{color:var(--warn-ink)}
.wpn div{display:flex;gap:8px}
.chip{align-self:flex-start;height:28px;border:0;border-radius:14px;padding:0 12px;background:var(--accent-soft);color:var(--accent-ink);font-size:12.5px;font-weight:600;display:inline-flex;align-items:center;gap:6px}
.chip.on{outline:2px solid var(--accent);outline-offset:1px}
.wnl{padding:12px 16px;display:flex;flex-direction:column;gap:10px}
.wnh{display:flex;align-items:center;gap:8px;font-size:13px}
.wnh b{font-size:15px;font-weight:600}
.wni{border-radius:var(--radius-l);box-shadow:0 0 0 1px var(--line);padding:10px 12px;display:flex;flex-direction:column;gap:4px}
.wni div{display:flex;align-items:center;gap:8px}
.wni b{font-size:13.5px;font-weight:600;flex:1;min-width:0}
.wni p{margin:0;font-size:12.5px;line-height:18px;color:var(--text-2)}
.nb{height:18px;padding:0 6px;border-radius:var(--radius-s);background:var(--ok-soft);color:var(--ok-ink);font-size:11px;line-height:18px;font-weight:600;flex:none}
.nb.im{background:var(--accent-soft);color:var(--accent-ink)}
.sr{flex:none;width:300px;background:var(--panel);border-left:1px solid var(--line-2);display:flex;flex-direction:column;overflow:hidden;position:relative}
.sr.c{width:40px;align-items:center;padding-top:6px}
.srh{flex:none;height:40px;display:flex;align-items:center;gap:4px;padding:0 6px;border-bottom:1px solid var(--line-2)}
.ssw{flex:1;min-width:0;height:28px;border:0;border-radius:var(--radius-m);background:transparent;display:flex;align-items:center;gap:6px;padding:0 6px;font-size:13px;text-align:left}
.ssw b{flex:1;min-width:0;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.ssw[aria-expanded=true]{background:var(--surface);box-shadow:0 0 0 1px var(--line-2)}
.srb{flex:1;min-height:0;overflow:hidden;display:flex;flex-direction:column}
.ssb{border:0;background:transparent;padding:0;display:inline-flex;align-items:center;gap:4px;font-size:12.5px;font-weight:600}
.ssh img.shut{transform:rotate(-90deg)}
.ss{padding:8px 12px;border-bottom:1px solid var(--line);display:flex;flex-direction:column;gap:6px}
.ssh{margin:0;display:flex;align-items:center;gap:4px;font-size:12.5px;font-weight:600;color:var(--text)}
.ssh img{width:12px;height:12px;opacity:.6}
.ssh .ssn{margin-left:auto;font-size:12px;font-weight:500;color:var(--muted)}
.sl{display:flex;align-items:center;gap:8px;font-size:12.5px;line-height:18px;min-width:0}
.sl img{width:14px;height:14px;flex:none}
.sl span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sl small{font-size:11.5px;color:var(--muted);white-space:nowrap}
.sl.mu{color:var(--muted)}
.sl.mu span{white-space:normal}
.srb>*,.ss>*{min-width:0}
.cbar{height:8px;border-radius:4px;background:var(--track);display:flex;overflow:hidden}
.cbar i{display:block;height:8px}
.k1{background:var(--accent-2)}.k2{background:var(--accent)}.k3{background:var(--warn)}.k4{background:var(--ok)}.k5{background:var(--dim)}
.clg{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:2px 10px;font-size:11.5px;color:var(--text-2)}
.clg span{display:flex;align-items:center;gap:5px;white-space:nowrap}
.clg i{width:8px;height:8px;border-radius:2px;flex:none}
.sbt{align-self:flex-start;height:24px;border:0;border-radius:var(--radius-m);padding:0 8px;background:var(--surface);box-shadow:0 0 0 .5px rgba(0,0,0,.14),0 1px 1px rgba(0,0,0,.04);font-size:12px;font-weight:500}
.sbt.p{background:var(--accent);color:var(--on-accent);box-shadow:none;font-weight:600}
.chg{border-radius:var(--radius-m);background:var(--surface);box-shadow:0 0 0 1px var(--line);padding:8px 10px;display:flex;flex-direction:column;gap:4px}
.chg b{font-size:12.5px;font-weight:600;line-height:17px}
.chg .meta{display:flex;flex-wrap:wrap;gap:4px 8px;font-size:11.5px;color:var(--muted)}
.chg .meta .dn{color:var(--bad-ink);font-weight:600}
.chg .meta .ok{color:var(--ok-ink);font-weight:600}
.chg .act{display:flex;gap:6px;align-items:center}
.st2{height:18px;padding:0 6px;border-radius:9px;font-size:11px;line-height:18px;font-weight:600}
.st2.w{background:var(--warn-soft);color:var(--warn-ink);box-shadow:inset 0 0 0 1px var(--warn-line)}
.st2.a{background:var(--ok-soft);color:var(--ok-ink);box-shadow:inset 0 0 0 1px var(--ok-line)}
.bgt{display:flex;align-items:center;gap:8px;font-size:12.5px}
.bgt span{flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.bgt small{font-size:11.5px;color:var(--muted);font-variant-numeric:tabular-nums}
.spin{width:10px;height:10px;border-radius:50%;border:2px solid var(--accent-soft);border-top-color:var(--accent);flex:none}
.sdd{position:absolute;left:8px;right:8px;top:38px;z-index:3;background:var(--surface);border-radius:var(--radius-l);box-shadow:var(--shadow-win);padding:8px;display:flex;flex-direction:column;gap:2px}
.sdd input{height:28px;border:0;border-radius:var(--radius-m);box-shadow:0 0 0 1px var(--line-2);padding:0 8px;font-size:12.5px;margin-bottom:4px}
.sdd .gh{font-size:10.5px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);padding:6px 6px 2px}
.sdr{border:0;background:transparent;border-radius:var(--radius-m);display:flex;flex-direction:column;align-items:flex-start;gap:0;padding:5px 8px;text-align:left}
.sdr b{font-size:12.5px;font-weight:500}
.sdr small{font-size:11.5px;color:var(--muted)}
.sdr[aria-selected=true]{background:var(--accent-soft)}
.sdr[aria-selected=true] b{color:var(--accent-ink);font-weight:600}
.scrim{position:absolute;inset:0;background:rgba(0,0,0,.18)}
.ovl{position:absolute;top:0;bottom:0;right:0;z-index:2;box-shadow:var(--shadow-win)}
.stw{position:relative;flex:none}
.sti{position:absolute;right:250px;top:2px;height:20px;padding:0 8px;border-radius:var(--radius-s);background:var(--accent-soft);color:var(--accent-ink);font-size:11.5px;font-weight:600;line-height:20px;outline:1.5px dashed var(--accent);outline-offset:1px}
.band{display:flex;align-items:center;gap:10px;padding:8px 12px;border-radius:var(--radius-l);background:var(--warn-soft);box-shadow:inset 0 0 0 1px var(--warn-line);font-size:13px;line-height:19px}
.band p{margin:0;flex:1;min-width:0}
.mt{height:18px;padding:0 6px;border-radius:var(--radius-s);background:var(--surface);box-shadow:inset 0 0 0 1px var(--line-2);font-size:11px;line-height:18px;font-weight:600;color:var(--text-2);flex:none}
.mv{padding:14px 16px;display:flex;flex-direction:column;gap:10px}
.mv h3{margin:0;font-size:15px;font-weight:600}
.mv p{margin:0;font-size:12.5px;color:var(--text-2)}
.mv .tb td,.mv .tb th{padding:0 8px}
.crb{height:18px;padding:0 6px;border-radius:var(--radius-s);background:var(--bad-soft);color:var(--bad-ink);font-size:11px;line-height:18px;font-weight:600}
.slp{position:absolute;left:0;right:0;bottom:calc(100% + 6px);z-index:3;background:var(--surface);border-radius:var(--radius-l);box-shadow:var(--shadow-win);padding:6px;display:flex;flex-direction:column;gap:1px}
.slr{border:0;background:transparent;border-radius:var(--radius-m);display:flex;align-items:center;gap:10px;padding:6px 8px;text-align:left;font-size:13px}
.slr code{font-family:var(--font-code);font-size:12.5px;font-weight:600;color:var(--text);min-width:150px}
.slr span{flex:1;color:var(--muted);font-size:12.5px}
.slr[aria-selected=true]{background:var(--accent-soft)}
.slr span.mt{margin-left:auto;flex:none;color:var(--text-2)}
.slp .gh{font-size:10.5px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);padding:6px 8px 2px}
.cmp.rel{position:relative}
.mods{padding:14px 16px;display:flex;flex-direction:column;gap:10px}
.mods .top{display:flex;align-items:center;gap:8px}
.mods .top b{font-size:15px;font-weight:600;flex:1}
.safe{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:var(--radius-l);box-shadow:0 0 0 1px var(--line);font-size:12.5px}
.safe p{margin:0;flex:1;color:var(--text-2)}
.safe b{color:var(--text)}
.sw{width:32px;height:18px;border-radius:9px;background:var(--track);position:relative;flex:none;border:0;padding:0}
.sw::after{content:'';position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:var(--surface);box-shadow:0 1px 2px rgba(0,0,0,.2)}
.sw[aria-checked=true]{background:var(--accent)}
.sw[aria-checked=true]::after{left:16px}
.mr{border-radius:var(--radius-l);box-shadow:0 0 0 1px var(--line);padding:10px 12px;display:flex;flex-direction:column;gap:5px}
.mr .h{display:flex;align-items:center;gap:8px}
.mr .h b{font-size:13.5px;font-weight:600;flex:1;min-width:0}
.mr p{margin:0;font-size:12.5px;line-height:18px;color:var(--text-2)}
.mr .pts{display:flex;flex-wrap:wrap;gap:4px}
.mr .pts span{height:18px;padding:0 6px;border-radius:var(--radius-s);background:var(--card-2);font-family:var(--font-code);font-size:11px;line-height:18px;color:var(--text-2)}
.mr.bad{box-shadow:0 0 0 1px var(--bad-line);background:var(--bad-soft)}
.tier{height:18px;padding:0 6px;border-radius:var(--radius-s);font-size:11px;line-height:18px;font-weight:600;background:var(--card-2);color:var(--text-2);flex:none}
.tier.t1{background:var(--accent-soft);color:var(--accent-ink)}
.tier.t2{background:var(--warn-soft);color:var(--warn-ink)}
.dlg{position:absolute;left:50%;top:150px;transform:translateX(-50%);z-index:3;width:520px;background:var(--surface);border-radius:var(--radius-xl);box-shadow:var(--shadow-win);padding:20px 22px;display:flex;flex-direction:column;gap:12px}
.dlg h2{margin:0;font-size:17px;font-weight:600}
.dlg p{margin:0;font-size:13px;line-height:19px;color:var(--text-2)}
.dlg .pr2{display:flex;flex-direction:column;gap:6px}
.dlg .pr2 div{display:flex;gap:10px;align-items:flex-start;font-size:13px;line-height:19px}
.dlg .pr2 div span:last-child{flex:1}
.dlg .ft{display:flex;justify-content:flex-end;gap:8px;margin-top:4px}
.code{margin:0;padding:10px 12px;border-radius:var(--radius-m);background:var(--panel);box-shadow:inset 0 0 0 1px var(--line);font-family:var(--font-code);font-size:11.5px;line-height:17px;white-space:pre;overflow:hidden;color:var(--text)}
.flow{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:12.5px}
.flow span.b{padding:6px 10px;border-radius:var(--radius-m);background:var(--surface);box-shadow:0 0 0 1px var(--line-2);font-weight:500}
.flow span.b.a{background:var(--accent-soft);box-shadow:inset 0 0 0 1px var(--accent);color:var(--accent-ink);font-weight:600}
.cc{width:100%;border-collapse:collapse;table-layout:fixed;font-size:13px;background:var(--surface);border-radius:var(--radius-l);box-shadow:var(--shadow-card);overflow:hidden}
.cc th{height:32px;padding:0 12px;text-align:left;font-size:11.5px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--muted);border-bottom:1px solid var(--line-2);background:var(--panel)}
.cc td{padding:8px 12px;border-bottom:1px solid var(--line);vertical-align:top;line-height:19px}
.cc code{font-family:var(--font-code);font-size:12px;color:var(--accent-ink)}
.pad{height:100%;overflow:hidden;padding:20px 24px;background:var(--panel);display:flex;flex-direction:column;gap:14px}
.two2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;min-height:0}
.card2{background:var(--surface);border-radius:var(--radius-l);box-shadow:var(--shadow-card);padding:14px 16px;display:flex;flex-direction:column;gap:8px;min-width:0;overflow:hidden}
.card2 h3{margin:0;font-size:11px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
`;
writeFileSync(R + '/home.css', css + css5);

const RIV = 'Riverside Depot — new build';
const hubV = ({ page, pane = '', rail = '', tab = 'skedy', menu, st = 'c-L-status', side = false, extra = '', stItem = '' }) => `<div class="v" style="position: relative"><img src="img/c-L-top.png" width="1528" height="80" alt="Title row and tab row, Home selected">${menuBar(tab, { menu })}<div class="mid"><img class="rail" src="img/c-L-rail.png" width="25" height="856" alt="Icon rail">${side ? sideMenu() : ''}<main class="pg"><div class="col">${page}</div></main>${pane}${rail}</div><div class="stw"><img src="img/${st}.png" width="1528" height="24" alt="Status bar">${stItem}</div>${extra}</div>`;
const X = (t) => `<span class="wx" role="button" aria-label="Close ${t}">×</span>`;
const paneTabs = (tabs) => `<div class="wpt" role="tablist" aria-label="Open features">${tabs.map(([t, on, er]) => `<button type="button" role="tab" aria-selected="${!!on}" class="wtb${er ? ' terr' : ''}"><span>${t}</span>${X(t)}</button>`).join('')}<span class="wsp"></span><button type="button" class="ib2" aria-label="Pop out to a window">${ic('arrow')}</button><button type="button" class="ib2" aria-label="Collapse the work pane">${ic('chev')}</button></div>`;
const pane = (tabs, body, w = 560) => `<aside class="wp" style="width: ${w}px" aria-label="Work pane">${paneTabs(tabs)}<div class="wpb">${body}</div></aside>`;
const capt = (f, alt, w = 560, dim = false) => `<img class="wpc${dim ? ' dim' : ''}" src="img/${f}.png" width="${w}" height="720" alt="${alt}, live capture at pane width">`;
const qa = (q, a, chip, more = '', src = 'From the feature catalogue · works offline') => `<div class="q">${q}</div><div class="an"><span class="who">Skedy</span><p>${a}</p>${more}${chip ? `<button type="button" class="chip on">${chip} ${ic('arrow')}</button>` : ''}${src ? `<span class="src">${src}</span>` : ''}</div>`;
const helloS = (line) => `<div class="hello"><h1 class="hi">${line || 'Evening. One more question?'}</h1><p class="ctx"><b>${RIV}</b> · 30 activities · data date 2026-11-02</p></div>`;
const cmpS = composer();
const cmpRules = cmpS.replace('Skedy · Sonnet', 'Skedy · Rules'); // no model connected: the status chip reads Rules, as in the live app

// ---- HM16 · Work pane
{
  const T3 = [['SolvaHealth · Health checks', 1], ['Calendars'], ['What’s new tour']];
  const wnItem = (b, t, p) => `<div class="wni"><div><span class="nb${b === 'Improved' ? ' im' : ''}">${b}</span><b>${t}</b><button type="button" class="sbt p">Try it here</button><button type="button" class="sbt">Mark as seen</button></div><p>${p}</p></div>`;
  const wnPane = `<div class="wnl"><div class="wnh"><b>What’s new tour</b><span class="tag">214 not seen yet</span></div>${[
    ['New', 'Home opens first', 'Solvarium now opens on Home: a greeting, a menu bar and a side menu with your recent schedules.'],
    ['New', 'Ask Skedy from Home', 'Type a question on Home and press Enter: it goes to the same Skedy chat as Assist.'],
    ['New', 'Drop a schedule on Home', 'Drop a P6, MS Project, Spider or PSPLIB file on Home. Solvarium checks it before it opens.'],
    ['Improved', 'Import checks and errors on Home', 'A failed import says why and keeps the open project as it was.'],
    ['New', 'Skedy’s first look when a schedule opens', 'Critical path, health, drag and over-capacity in four lines, read-only.'],
  ].map(x => wnItem(...x)).join('')}</div>`;
  const tooNarrow = `<div class="wpn" role="status"><b>Calendars needs more room than the pane.</b><span>It needs about 900 px; the pane is 560 px. Below its minimum width a window opens as a float, with this note (Q6).</span><div><button type="button" class="sbt p">Open as a window</button><button type="button" class="sbt">Widen the pane</button></div></div>${capt('p-F03', 'Calendars at 560 px: the name and interval fields clip', 560, true)}`;
  const needs = `<div class="wpe"><div class="em">${ic('folder')}<div><b>Needs an open schedule</b><span>SolvaHealth checks a schedule. Open one, then this tab fills.</span></div><button type="button" class="bt">Open a schedule</button></div><p class="prc">Today the window shows the built-in sample instead, which reads as if it were your schedule. HUB-007 replaces that on Home.</p></div>`;
  const failed = `<div class="er" role="alert">${ic('err')}<div class="erb"><span class="ert">Calendars could not load</span><p class="erm">The window’s code did not arrive (a chunk failed to load). Your schedule and the other tabs are not affected.</p><div class="era"><button type="button" class="bt">Retry</button><button type="button" class="bg">Open as a window</button><button type="button" class="bg">Copy details</button></div></div></div>`;
  const n1024 = `<div class="f1024"><div class="win s"><div class="v" style="position: relative"><img src="img/c-S-top.png" width="1024" height="80" alt="Title row and tab row, Home selected">${menuBar('skedy', { narrow: true })}<div class="mid" style="position: relative"><img class="rail" src="img/c-S-rail.png" width="25" height="664" alt="Icon rail"><main class="pg"><div class="col">${helloS()}${cmpS}${starts()}</div></main><div class="scrim"></div><div class="ovl">${pane(T3, capt('p-F85-520', 'SolvaHealth', 520), 520)}</div></div><img src="img/c-S-status.png" width="1024" height="24" alt="Status bar"></div></div><div class="side">${noteCards([
    ['At 1024 px (HUB-006)', ['Below 1100 px the pane slides over the page', 'Width at most 90 % of the page: here 520 px', 'Esc or a click on the dimmed page closes it; focus returns to the item that opened it', 'No sideways scroll; tabs past the width scroll inside the tab strip']],
    ['Keyboard (HUB-005)', ['Ctrl+\\ toggles the pane, F6 moves focus page → pane → back', 'Left and Right move between pane tabs, Delete or Ctrl+W closes the active one', 'Esc in the pane returns focus to the composer', 'Every tab, close and pop-out button has a label']],
  ])}</div></div>`;
  const views = [
    { id: 'before', label: 'Before: New', html: shot('b-new', 'Today: the New tab opens the tour in the left panel, beside Home') },
    { id: 'before2', label: 'Before: a feature', html: shot('b-store', 'Today: a feature opened from Home floats over it') },
    { id: 'pane', label: 'Three tabs', html: hubV({ page: `${helloS()}${cmpS}${starts()}`, pane: pane(T3, capt('p-F85', 'SolvaHealth')) }) },
    { id: 'chip', label: 'Skedy opens it', html: hubV({ page: `${helloS()}${qa('Where do I set public holidays?', 'Holidays are calendar exceptions. They live in <b>Calendars</b> (Plan tab, F03): pick the calendar, then <b>Calendar exceptions</b>. Changes there collect in the window and apply as one undoable step.', 'Open Calendars')}${cmpS}`, pane: pane([['SolvaHealth · Health checks'], ['Calendars', 1]], capt('p-F03-760', 'Calendars', 760), 760) }) },
    { id: 'try', label: 'New: Try it here', html: hubV({ page: `${helloS()}${cmpS}${starts()}`, pane: pane([['What’s new tour', 1]], wnPane), tab: 'help' }) },
    { id: 'narrowwin', label: 'Too narrow', html: hubV({ page: `${helloS()}${cmpS}${starts()}`, pane: pane([['SolvaHealth · Health checks'], ['Calendars', 1]], tooNarrow) }) },
    { id: 'needs', label: 'Needs a schedule', html: hubV({ page: `${hello(true)}${composer({ none: true })}${starts(true)}`, pane: pane([['SolvaHealth · Health checks', 1]], needs), st: 'c-L-status0' }) },
    { id: 'failed', label: 'Load failed', html: hubV({ page: `${helloS()}${cmpS}${starts()}`, pane: pane([['SolvaHealth · Health checks'], ['Calendars', 1, 1]], `<div class="wpe">${failed}</div>`) }) },
    { id: 'narrow', label: '1024 px', html: n1024 },
  ];
  views.forEach(v => { v.first = v.id === 'pane'; });
  const body = `<div class="board tall"><div class="hd2"><div class="hdt"><span class="ey">HM16 · version 5</span><h1 class="ttl">Work pane: features open beside Home</h1><p class="ext">A dock zone of the window system on the right of Home. The page keeps the composer and the thread; the feature opens next to it.</p></div><div class="vw" role="group" aria-label="Compare">${views.map(v => `<button type="button" aria-pressed="{{is_${v.id}}}" onClick="{{go_${v.id}}}">${v.label}</button>`).join('')}</div></div><div class="win">
${swaps(views)}
</div><div class="notes">${noteCards([
    ['PRD rows', ['HUB-001 the right dock zone, same window code as a float', 'HUB-002 opens from New, menu, Start from, side menu add-ins, Skedy chip', 'HUB-003 tabs with Close and Pop out; HUB-004 width and tabs remembered', 'HUB-007 needs a schedule; HUB-008 a failed load stays in its tab', 'HUB-010 Try it here; HUB-024 the Open chip']],
    ['Read this', ['Pane bodies are the live windows captured at pane width; their title row is cut, the pane tab replaces it', 'Before is the live app on the demo, 2 Nov 2026', 'Too narrow is real: Calendars clips at 560 and at 760 px', 'Pop out moves a tab to a float or its main tab without reloading']],
    ['Owner decides', ['Q2: pane on Home only (recommended), or on every tab', 'Q6: a window below its minimum width opens as a float with a note (recommended), after an audit of every window at 420 px', 'Width: 560 px default, resizable from 420 px to 60 % of the window']],
  ])}</div></div>`;
  writeFileSync(`${R}/HM16-work-pane.dc.html`, page('HM16 Work pane', body, logicOf(views, 'pane'), 1640, 1480));
  boards.push({ file: 'HM16-work-pane.dc.html', title: 'HM16 · Work pane: features open beside Home', code: 'HM16', name: 'Work pane: features open beside Home', ext: 'Three tabs, Skedy opens a feature, Try it here, too narrow, needs a schedule, load failed, 1024 px.', h: 1480, v5: 1 });
}

// ---- HM17 · Session rail (the Claude Code session panel, for a Skedy session)
const sec = (t, n, inner, shut) => `<section class="ss"><h3 class="ssh"><button type="button" class="ssb" aria-expanded="${!shut}">${ic('chev', shut ? 'shut' : '')}${t}</button>${n != null ? `<span class="ssn">${n}</span>` : ''}</h3>${shut ? '' : inner}</section>`;
const sline = (i, t, s, cls = '') => `<div class="sl${cls ? ' ' + cls : ''}">${i ? ic(i) : ''}<span>${t}</span>${s ? `<small>${s}</small>` : ''}</div>`;
const CTX = [['k1', 'Messages', 9], ['k2', 'Schedule facts', 6], ['k3', 'Catalogue', 3], ['k4', 'Memory', 2], ['k5', 'Tools', 1]];
const ctxSec = (off) => off
  ? sec('Context', 'rule engine', `${sline('', 'No model: the rules read the schedule facts and the catalogue directly.', '', 'mu')}<div class="cbar"><i class="k2" style="width: 30%"></i><i class="k3" style="width: 12%"></i></div><div class="clg"><span><i class="k2"></i>Schedule facts 14 KB</span><span><i class="k3"></i>Catalogue 6 KB</span></div>`)
  : sec('Context', '21 % used', `<div class="cbar">${CTX.map(([k, , p]) => `<i class="${k}" style="width: ${p}%"></i>`).join('')}</div><div class="clg">${CTX.map(([k, t, p]) => `<span><i class="${k}"></i>${t} ${p} %</span>`).join('')}</div><button type="button" class="sbt">Compact session</button>`);
const chg = (t, meta, state, acts) => `<div class="chg"><b>${t}</b><div class="meta">${meta}</div><div class="act">${state}${acts}</div></div>`;
const changes = (off) => sec('Changes', off ? '0' : '2', off ? sline('', 'No proposals in this session yet.', '', 'mu')
  : chg('Delay Groundworks by 10 days', '<span>1 edit</span><span class="dn">finish +10 d</span><span>DCMA 13 / 14</span>', '<span class="st2 w">Waiting for Accept</span>', '<span class="wsp"></span><button type="button" class="sbt">Review</button><button type="button" class="sbt p">Accept</button>')
  + chg('Public holidays 2024 on wd5', '<span>12 exceptions</span><span class="dn">finish +3 d</span><span class="ok">guards pass</span>', '<span class="st2 a">Applied</span>', '<span class="wsp"></span><button type="button" class="sbt">Undo</button>'));
const srail = ({ off = false, dd = false, title = 'Holiday calendar check' } = {}) => `<aside class="sr" aria-label="Session rail"><div class="srh"><button type="button" class="ib2 on" aria-label="Hide the session rail" aria-expanded="true">${ic('list')}</button><button type="button" class="ssw" aria-haspopup="listbox" aria-expanded="${dd}"><b>${title}</b>${ic('chev', 'cv')}</button><button type="button" class="ib2" aria-label="New session">${ic('plus')}</button></div>${dd ? `<div class="sdd" role="listbox" aria-label="Sessions"><input type="search" aria-label="Search sessions" placeholder="Search sessions"><span class="gh">${RIV} · today</span><button type="button" class="sdr" role="option" aria-selected="true"><b>Holiday calendar check</b><small>2 pane tabs · 1 waiting for Accept</small></button><button type="button" class="sdr" role="option" aria-selected="false"><b>Why does A23 start so late?</b><small>1 h ago · done</small></button><span class="gh">Yesterday</span><button type="button" class="sdr" role="option" aria-selected="false"><b>Weekly look-ahead · pinned</b><small>3 outputs</small></button><button type="button" class="sdr" role="option" aria-selected="false"><b>Delay Groundworks scenarios</b><small>2 proposals · applied</small></button><span class="gh">Other schedules</span><button type="button" class="sdr" role="option" aria-selected="false"><b>All schedules’ sessions</b><small>SES-010, P1</small></button></div>` : ''}<div class="srb">`
  + sec('Environment', null, `${sline('folder', RIV, 'Update 1')}${sline('', 'Data date 2026-11-02 · day grid engine', '', 'mu')}`)
  + ctxSec(off)
  + sec('Connectors', off ? '0 connected' : '3 connected', off ? `${sline('', 'No model connected. Answers come from the rules and the catalogue.', '', 'mu')}<button type="button" class="sbt">Connect a model</button>` : `${sline('ok', 'Claude (login)', 'model')}${sline('ok', 'Primavera P6 · XER', 'import')}${sline('ok', 'Excel sync', 'linked')}`, !off)
  + sec('Outputs', off ? '1' : '5', off ? sline('file', 'Schedule summary card', '10:31') : `${sline('file', 'Health report (PDF)', '10:42')}${sline('list', 'Critical path list', '10:31')}<button type="button" class="lnk">Show 3 more ${ic('arrow')}</button>`)
  + changes(off)
  + sec('Background tasks', off ? '0' : '2 running · 3 finished', off ? sline('', 'Nothing running.', '', 'mu') : `<div class="bgt"><i class="spin"></i><span>Optimize · ordering search</span><small>2 m</small><button type="button" class="sbt">Stop</button></div><div class="bgt"><i class="spin"></i><span>Monte Carlo · 1,000 runs</span><small>38 s</small><button type="button" class="sbt">Stop</button></div>`)
  + `</div></aside>`;
const railC = `<aside class="sr c" aria-label="Session rail"><button type="button" class="ib2" aria-label="Show the session rail" aria-expanded="false">${ic('list')}</button></aside>`;
{
  const thread = `${helloS()}${qa('Add the 2024 public holidays to the 5-day calendar', 'I drafted it as a proposal: 12 exceptions on wd5. It moves the finish by 3 working days. Nothing changes until you press Accept.', '', '', 'Proposal · waiting for Accept in the Session rail')}${cmpS}`;
  const map = `<div class="pad"><table class="cc"><thead><tr><th style="width: 22%">Claude Code session panel</th><th style="width: 30%">Solvarium Session rail</th><th>Comes from</th></tr></thead><tbody>${[
    ['List icon toggles the panel', 'List icon on the right of Home; open or closed is remembered', 'Layout store <code>airl.ws.panels.v1</code> (SES-001)'],
    ['Environment: the branch', 'The open schedule, its version, data date, engine mode; click to switch', '<code>projActive()</code>, status bar values (SES-002)'],
    ['Context: % used by kind, Compact session', 'Skedy context by kind; Compact summarises old turns into session memory', '<code>buildGrounding</code>, the sizes actually sent (SES-003)'],
    ['Connectors: count', 'Models, P6, MS Project, Spider, Excel, MCP agents, each with status', 'Models tab, connections (SES-004)'],
    ['Outputs: files and artifacts', 'Reports, exports, scenarios, charts; a click opens it in the work pane', 'Session record <code>outputs</code> (SES-005)'],
    ['Changes: PRs, +/- lines, checks, Mark ready', 'Proposals: edits, finish +/- days, DCMA and guards, Review, Accept, Undo', 'Proposal path <code>resolveEditIntent</code> → Accept (SES-006)'],
    ['Background tasks: age, stop, N finished', 'Optimize, levelling, Monte Carlo, import, mod runs: age, Stop, N finished', '<code>wsJobs</code> filtered by session id (SES-007)'],
    ['Session list (left sidebar)', 'Switcher at the top of the rail: past sessions of this schedule, New session', '<code>agent/sessions.js</code> (SES-008)'],
  ].map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td><td>${r[2]}</td></tr>`).join('')}</tbody></table><div class="two2"><div class="card2"><h3>What stays the same</h3><p class="ern">Accept is the only way a change lands, from the rail too. Accept here is the same call as on the proposal card: one undo step.</p><p class="ern">The rail shows one session. It is not a list of floating windows.</p></div><div class="card2"><h3>Owner decides (Q1)</h3><p class="ern">Lists open in the left panel by rule. The rail is a session panel, so this board puts it on the right, like Claude Code, collapsible to its icon. The session list inside it is a dropdown, never a floating window. Recommended: yes.</p></div></div></div>`;
  const n1024 = `<div class="f1024"><div class="win s"><div class="v"><img src="img/c-S-top.png" width="1024" height="80" alt="Title row and tab row, Home selected">${menuBar('skedy', { narrow: true })}<div class="mid" style="position: relative"><img class="rail" src="img/c-S-rail.png" width="25" height="664" alt="Icon rail"><main class="pg"><div class="col">${thread}</div></main><div class="scrim"></div><div class="ovl">${srail()}</div></div><img src="img/c-S-status.png" width="1024" height="24" alt="Status bar"></div></div><div class="side">${noteCards([
    ['At 1024 px', ['The rail starts closed: only its icon shows', 'Open, it slides over the page; Esc or a click outside closes it', 'With the pane open too, the rail opens over the pane']],
    ['Keyboard', ['The list icon is a toggle button with aria-expanded', 'Section headings fold with Enter; the fold state is remembered', 'The switcher is a listbox: type to search, Enter resumes']],
  ])}</div></div>`;
  const views = [
    { id: 'before', label: 'Before', html: shot('b-assist', 'Today: past sessions live in the Assist history list, away from Home') },
    { id: 'rail', label: 'Rail open', html: hubV({ page: thread, rail: srail() }) },
    { id: 'both', label: 'With work pane', html: hubV({ page: `${helloS()}${cmpS}${starts()}`, pane: pane([['SolvaHealth · Health checks', 1], ['Calendars']], capt('p-F85-520', 'SolvaHealth', 520), 520), rail: srail() }) },
    { id: 'switch', label: 'Switch session', html: hubV({ page: thread, rail: srail({ dd: true }) }) },
    { id: 'off', label: 'No model', html: hubV({ page: `${helloS()}${qa('Show schedule summary', '30 activities, 93 working days, finish 20-Nov-24. 15 are critical.', '', '', 'From the rules · no model connected')}${cmpRules}`, rail: srail({ off: true, title: 'Schedule summary' }) }) },
    { id: 'closed', label: 'Rail closed', html: hubV({ page: thread, rail: railC }) },
    { id: 'narrow', label: '1024 px', html: n1024 },
    { id: 'map', label: 'Claude Code map', html: map },
  ];
  views.forEach(v => { v.first = v.id === 'rail'; });
  const body = `<div class="board tall"><div class="hd2"><div class="hdt"><span class="ey">HM17 · version 5</span><h1 class="ttl">Session rail: the whole Skedy session in one place</h1><p class="ext">The Claude Code session panel, with Solvarium’s own content: environment, context, connectors, outputs, changes waiting for Accept, background tasks.</p></div><div class="vw" role="group" aria-label="Compare">${views.map(v => `<button type="button" aria-pressed="{{is_${v.id}}}" onClick="{{go_${v.id}}}">${v.label}</button>`).join('')}</div></div><div class="win">
${swaps(views)}
</div><div class="notes">${noteCards([
    ['PRD rows', ['SES-001 rail on the far right, list icon toggle, remembered', 'SES-002 Environment, SES-003 Context with Compact, SES-004 Connectors', 'SES-005 Outputs open in the work pane', 'SES-006 Changes: Review, Accept, Undo through the proposal path', 'SES-007 Background tasks from <code>wsJobs</code>; SES-008 switcher']],
    ['Read this', ['Numbers are a layout draft; the rail reads them from the session, <code>buildGrounding</code> and <code>wsJobs</code>', 'Changes are Solvarium’s pull requests: a proposal is never applied from here without Accept', 'Resuming a session brings back its thread and its pane tabs', 'Offline the rail still works: rule engine context, 0 connectors']],
    ['Owner decides', ['Q1: the rail on the right like Claude Code, collapsible to its icon (recommended)', 'Section order: as Claude Code (recommended), or Changes first', 'Session list: this schedule first, all schedules in P1 (SES-010)']],
  ])}</div></div>`;
  writeFileSync(`${R}/HM17-session-rail.dc.html`, page('HM17 Session rail', body, logicOf(views, 'rail'), 1640, 1480));
  boards.push({ file: 'HM17-session-rail.dc.html', title: 'HM17 · Session rail: the whole Skedy session in one place', code: 'HM17', name: 'Session rail: the whole Skedy session in one place', ext: 'Rail open, with the work pane, switch session, no model, closed, 1024 px, and the Claude Code map.', h: 1480, v5: 2 });
}

// ---- HM18 · SolvaMods: UI contribution points on the extension system
{
  const MENU_MOD = MENU.map(m => m[0] === 'skedy' ? [m[0], m[1], m[2], [...m[3], ['From mods', [['build', 'Weekly look-ahead', 'mod:lookahead'], ['list', 'Mods', 'mods']]]]] : m);
  const band = `<div class="band" role="status"><span class="mt">Mod</span><p><b>Critical path watcher:</b> 2 activities joined the critical path since the last calculation: A10 Pile caps &amp; beams B, A13 Ground slab B.</p><button type="button" class="lnk">Show in Gantt</button><button type="button" class="ib2" aria-label="Dismiss">×</button></div>`;
  const look = `<div class="mv"><div class="wnh"><b>Weekly look-ahead</b><span class="mt">Mod · T1 Propose</span></div><p>Activities that start in the next 3 weeks from the data date, critical first. Rendered by Solvarium from the mod’s view data.</p><table class="tb"><thead><tr><th style="width: 52px">ID</th><th>Activity</th><th class="num" style="width: 60px">Dur</th><th style="width: 80px"></th></tr></thead><tbody>${[['A9', 'Pile caps &amp; beams A', 7, 1], ['A10', 'Pile caps &amp; beams B', 6, 0], ['A11', 'U/G drainage install', 5, 0], ['A12', 'Ground slab A', 6, 1], ['A13', 'Ground slab B', 6, 0], ['A14', 'Steel frame A', 10, 1]].map(([i, n, d, c]) => `<tr><td class="mu">${i}</td><td class="nm">${n}</td><td class="num">${d} wd</td><td>${c ? '<span class="crb">Critical</span>' : ''}</td></tr>`).join('')}</tbody></table><div class="fa"><p>A button in a mod view can only ask for a proposal.</p><button type="button" class="bg">Propose: add a 2-day inspection after A12</button></div></div>`;
  const stItem = `<span class="sti">Look-ahead: 3 start this week</span>`;
  const slash = `<div class="cmp rel"><div class="slp" role="listbox" aria-label="Slash commands"><span class="gh">Built in</span>${[['/health', 'Schedule health (DCMA 14)'], ['/critical', 'Critical path review'], ['/summary', 'Schedule summary']].map(([c, d], i) => `<button type="button" class="slr" role="option" aria-selected="false"><code>${c}</code><span>${d}</span></button>`).join('')}<span class="gh">From mods</span><button type="button" class="slr" role="option" aria-selected="true"><code>/weekly-lookahead</code><span>Next 3 weeks, critical first</span><span class="mt">Mod</span></button><button type="button" class="slr" role="option" aria-selected="false"><code>/slip-report</code><span>What moved since the last update</span><span class="mt">Mod</span></button></div><textarea class="tx" aria-label="Message Skedy">/we</textarea>${foot({ ready: true })}</div>`;
  const modRow = (n, by, tier, pts, desc, on, bad) => `<div class="mr${bad ? ' bad' : ''}"><div class="h"><b>${n}</b><span class="tier ${tier[0]}">${tier[1]}</span><button type="button" class="sw" role="switch" aria-checked="${on}" aria-label="${n} on or off"></button></div><p>${by} · ${desc}</p><div class="pts">${pts.map(p => `<span>${p}</span>`).join('')}</div>${bad ? `<p><b>Stopped:</b> its last run passed the 2 s budget. Home kept working.</p><div class="fa"><button type="button" class="bg">Disable mod</button><button type="button" class="bg">Show error</button></div>` : ''}</div>`;
  const modsScreen = (safe) => `<div class="mods"><div class="top"><b>Mods</b><button type="button" class="bg">Install from file (.solx)</button><button type="button" class="bg">Get more in Store</button></div><div class="safe"><p><b>Safe mode</b> turns every mod off at once, without uninstalling. ${safe ? 'On: 3 mods are off.' : 'Off.'}</p><button type="button" class="sw" role="switch" aria-checked="${safe}" aria-label="Safe mode"></button></div>${modRow('Critical path watcher', 'Solvarium example', ['', 'T0 Read'], ['band', 'cpm.solved'], 'a band when the critical path changes', !safe)}${modRow('Weekly look-ahead', 'Your company', ['t1', 'T1 Propose'], ['homePanel', 'slashCommand', 'statusItem', 'homeMenuItem'], 'the next 3 weeks, critical first', !safe)}${modRow('Slip report', 'You, unpublished', ['t1', 'T1 Propose'], ['slashCommand'], 'what moved since the last update', false, !safe)}</div>`;
  const consent = `<div class="scrim"></div><div class="dlg" role="dialog" aria-label="Install Weekly look-ahead"><h2>Install Weekly look-ahead?</h2><p>By your company · 1.2.0 · from the company store</p><div class="pr2"><div><span class="tier t1">T1 Propose</span><span>Reads the schedule. Any change it suggests comes to you as a proposal; nothing changes until you press Accept.</span></div><div><span class="tier">Shows</span><span>A panel in the work pane, a <code>/weekly-lookahead</code> command, a status-bar item and an item in Skedy › From mods.</span></div><div><span class="tier">Runs</span><span>In a sandbox with no page access, at most 2 s per run.</span></div></div><p>Your organisation allows T0 and T1 mods for every planner. T2 and T3 need an admin (Q3).</p><div class="ft"><button type="button" class="bg">Cancel</button><button type="button" class="bt">Install</button></div></div>`;
  const make = `${helloS()}<div class="q">Make a mod: show a band when the finish slips more than 5 days</div><div class="an"><span class="who">Skedy</span><p>Here is a draft. It reads the finish after every calculation and shows a band; it cannot change the schedule.</p><div class="pp"><span class="pl">Draft mod · not installed</span><span class="pt">Finish slip band</span><div class="flow"><span class="b">hook <code>cpm.solved</code></span>${ic('arrow')}<span class="b">compare with the baseline finish</span>${ic('arrow')}<span class="b a">band if slip &gt; 5 wd</span></div><p class="prc">Needs: T0 Read. Points: band. Preview below uses this schedule.</p><div class="band"><span class="mt">Preview</span><p><b>Finish slip:</b> the finish is 3 wd later than the baseline. Under 5 wd, so the band stays hidden.</p></div><div class="ana"><button type="button" class="bt">Install for me</button><button type="button" class="bg">Show code</button><span class="sp"></span><button type="button" class="bg">Discard</button></div></div></div>${cmpS}`;
  const map = `<div class="pad"><div class="two2" style="flex: 1"><div class="card2"><h3>Manifest: five new contribution points (MOD-001)</h3><pre class="code">{
  "id": "company.weekly-lookahead",
  "name": "Weekly look-ahead",
  "version": "1.2.0",
  "permissions": ["schedule:read", "changes:propose"],
  "contributes": {
    "homePanel":    [{ "id": "lookahead", "title": "Weekly look-ahead" }],
    "slashCommand": [{ "name": "weekly-lookahead",
                       "description": "Next 3 weeks, critical first" }],
    "statusItem":   [{ "id": "starts", "when": "project" }],
    "homeMenuItem": [{ "tab": "skedy", "label": "Weekly look-ahead",
                       "opens": "homePanel:lookahead" }],
    "band":         []
  },
  "hooks": ["cpm.solved"],
  "main": "worker.js"
}</pre><p class="ern">Same <code>.solx</code> manifest, Store (F171), consent by tier (<code>extInstall.js</code>), policy (F172) and publishing (F180). Only <code>contributes</code> grows; <code>validateManifest</code> checks each point.</p></div><div class="card2"><h3>How a mod reaches the screen and the schedule</h3><div class="flow"><span class="b">mod worker</span>${ic('arrow')}<span class="b">view data: text, list, table, badge, button</span>${ic('arrow')}<span class="b a">Solvarium renders it</span></div><p class="ern">No mod HTML or script ever reaches the page (MOD-002). <code>&lt;script&gt;</code> in view data shows as text.</p><div class="flow"><span class="b">mod button or command</span>${ic('arrow')}<span class="b"><code>changes.propose</code></span>${ic('arrow')}<span class="b">proposal card</span>${ic('arrow')}<span class="b a">Accept: one undo step</span></div><p class="ern">A mod never commits (MOD-003). Unattended runs (hooks, bands) are capped at T1. Sandbox: Web Worker, wall-clock budget per run, no DOM (<code>skillSandbox.js</code>, <code>plugins/jsCommand.js</code>).</p><h3>Points and where they show</h3><table class="tb"><tbody>${[['homePanel', 'a tab in the work pane (HM16)'], ['band', 'a strip at the top of Home'], ['statusItem', 'an item in the status bar'], ['slashCommand', '/name in the Home and Assist composers'], ['homeMenuItem', 'an item in a Home menu tab (HM15)']].map(([a, b]) => `<tr><td style="width: 130px"><code>${a}</code></td><td class="mu">${b}</td></tr>`).join('')}</tbody></table></div></div></div>`;
  const views = [
    { id: 'before', label: 'Before', html: shot('b-store', 'Today: the Store adds data packs and commands; nothing can add UI to Home') },
    { id: 'points', label: 'Band, panel, status', html: hubV({ page: `${band}${helloS()}${cmpS}${starts()}`, pane: pane([['Weekly look-ahead · mod', 1], ['SolvaHealth · Health checks']], look), stItem, tab: 'skedy', menu: MENU_MOD }) },
    { id: 'slash', label: 'Slash commands', html: hubV({ page: `${helloS()}<div style="height: 210px"></div>${slash}`, stItem }) },
    { id: 'mods', label: 'Mods screen', html: hubV({ page: `${band}${helloS()}${cmpS}${starts()}`, pane: pane([['Mods', 1], ['Weekly look-ahead · mod']], modsScreen(false)), stItem }) },
    { id: 'safe', label: 'Safe mode', html: hubV({ page: `${helloS()}${cmpS}${starts()}`, pane: pane([['Mods', 1]], modsScreen(true)) }) },
    { id: 'consent', label: 'Install', html: hubV({ page: `${helloS()}${cmpS}${starts()}`, extra: consent }) },
    { id: 'make', label: 'Make a mod (P1)', html: hubV({ page: make }) },
    { id: 'map', label: 'Manifest and flow', html: map },
  ];
  views.forEach(v => { v.first = v.id === 'points'; });
  const body = `<div class="board tall"><div class="hd2"><div class="hdt"><span class="ey">HM18 · version 5</span><h1 class="ttl">SolvaMods: UI contribution points</h1><p class="ext">Mods are Solvarium extensions with five new places to show up. Same Store, consent, policy and sandbox; every change still waits for Accept.</p></div><div class="vw" role="group" aria-label="Compare">${views.map(v => `<button type="button" aria-pressed="{{is_${v.id}}}" onClick="{{go_${v.id}}}">${v.label}</button>`).join('')}</div></div><div class="win">
${swaps(views)}
</div><div class="notes">${noteCards([
    ['PRD rows', ['MOD-001 five points: homePanel, band, statusItem, slashCommand, homeMenuItem', 'MOD-002 view data only; MOD-003 changes only as proposals', 'MOD-004 consent by tier; MOD-005 Mods screen and Safe mode', 'MOD-006 a crash stays in its mod; MOD-007 slash commands', 'MOD-009 Make a mod and MOD-010 the example mod are P1']],
    ['Read this', ['Dashed outline in the status bar marks the mod item drawn over the real capture', 'Mod band and panel use Riverside activities; the band text is a draft', 'Mods screen opens in the work pane, not as a float', 'Install works offline from a .solx file; the Store needs a connection']],
    ['Owner decides', ['Q3: any planner installs T0 and T1 mods, T2 and T3 need an admin (recommended)', 'Q4: presets become built-in slash commands (recommended)', 'Q5: the catalogue names locked add-ins with the reason and Upgrade, never opens them (recommended)']],
  ])}</div></div>`;
  writeFileSync(`${R}/HM18-solvamods.dc.html`, page('HM18 SolvaMods', body, logicOf(views, 'points'), 1640, 1480));
  boards.push({ file: 'HM18-solvamods.dc.html', title: 'HM18 · SolvaMods: UI contribution points', code: 'HM18', name: 'SolvaMods: UI contribution points', ext: 'Band, panel and status item, slash commands, Mods screen, Safe mode, install, Make a mod, manifest and flow.', h: 1480, v5: 3 });
}

// ---------- Version 6: Open-Design Home & Interactive CLI Studio (docs/requirements/home-opendesign.prd.md). HM19 to HM24 ----------
const css6 = String.raw`
.od-mode{display:flex;align-items:center;justify-content:space-between;gap:12px}
.od-seg{display:inline-flex;gap:2px;padding:3px;border-radius:var(--radius-l);background:var(--card-2)}
.od-seg button{height:28px;padding:0 12px;border:0;border-radius:var(--radius-m);background:transparent;font-size:12.5px;font-weight:500;color:var(--muted);display:inline-flex;align-items:center;gap:6px}
.od-seg button[aria-selected=true]{background:var(--surface);color:var(--text);font-weight:600;box-shadow:0 0 0 .5px rgba(0,0,0,.08),0 1px 2px rgba(0,0,0,.08)}
.od-live{width:7px;height:7px;border-radius:50%;background:var(--ok);display:inline-block;flex:none}
.od-pill{height:24px;padding:0 10px;border:0;border-radius:12px;background:var(--ok-soft);box-shadow:inset 0 0 0 1px var(--ok-line);color:var(--ok-ink);font-size:11.5px;font-weight:600;display:inline-flex;align-items:center;gap:6px}
.od-sub{font-size:12px;color:var(--muted)}
.od-mcp{height:var(--h-control);padding:0 8px;border:0;border-radius:var(--radius-m);background:var(--accent-soft);box-shadow:inset 0 0 0 1px var(--accent);color:var(--accent-ink);font-size:12px;font-weight:600;display:inline-flex;align-items:center;gap:5px;white-space:nowrap}
.od-bill{display:flex;align-items:center;gap:8px;padding:6px 12px 8px;border-top:1px solid var(--line);font-size:11.5px;color:var(--muted)}
.od-bill .sp{flex:1}
.od-strip{display:flex;flex-direction:column;gap:10px}
.od-tabs{display:flex;align-items:center;gap:16px;border-bottom:1px solid var(--line-2);height:32px}
.od-tab{height:32px;border:0;background:transparent;padding:0 2px;font-size:12.5px;font-weight:500;color:var(--muted);border-bottom:2px solid transparent;display:inline-flex;align-items:center;gap:6px}
.od-tab[aria-selected=true]{color:var(--text);font-weight:600;border-bottom-color:var(--accent)}
.od-cnt{height:18px;padding:0 6px;border-radius:9px;background:var(--card-2);font-size:11px;line-height:18px;font-weight:600;color:var(--text-2)}
.od-cnt.warn{background:var(--warn-soft);color:var(--warn-ink)}
.od-cnt.bad{background:var(--bad-soft);color:var(--bad-ink)}
.od-tab-r{margin-left:auto;display:flex;align-items:center;gap:10px}
.od-list{display:flex;flex-direction:column;gap:6px}
.od-row{display:flex;align-items:center;gap:10px;padding:8px 12px;border:0;border-radius:var(--radius-l);background:var(--surface);box-shadow:0 0 0 1px var(--line);font-size:12.5px;text-align:left}
.od-row b{font-weight:600;color:var(--text)}
.od-row .rm{flex:1;min-width:0;display:flex;align-items:center;gap:8px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.od-pop{position:relative;background:var(--surface);border-radius:var(--radius-xl);box-shadow:var(--shadow-win);padding:10px 12px;display:flex;flex-direction:column;gap:5px}
.od-pop-hd{display:flex;align-items:center;justify-content:space-between;gap:8px}
.od-pop-hd b{font-size:13px;font-weight:600}
.od-pop-sec{font-size:10.5px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--muted);padding-top:2px}
.od-eng{display:flex;align-items:center;gap:8px;padding:4px 8px;border-radius:var(--radius-m);font-size:12px}
.od-eng.on{background:var(--accent-soft)}
.od-eng .en{flex:1;min-width:0;display:flex;flex-direction:column;line-height:1.3}
.od-eng .en b{font-weight:600;color:var(--text)}
.od-eng .en span{font-size:11px;color:var(--muted)}
.od-chat .cf{flex-wrap:wrap;row-gap:6px}
.od-chat .tx{height:52px}
.od-tview>div{min-height:19px}
.od-bdg{height:18px;padding:0 6px;border-radius:9px;font-size:11px;line-height:18px;font-weight:600;background:var(--card-2);color:var(--text-2);white-space:nowrap}
.od-bdg.ok{background:var(--ok-soft);color:var(--ok-ink);box-shadow:inset 0 0 0 1px var(--ok-line)}
.od-bdg.warn{background:var(--warn-soft);color:var(--warn-ink);box-shadow:inset 0 0 0 1px var(--warn-line)}
.od-bdg.info{background:var(--accent-soft);color:var(--accent-ink)}
.od-bdg.bad{background:var(--bad-soft);color:var(--bad-ink);box-shadow:inset 0 0 0 1px var(--bad-line)}
.od-grid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:start}
.od-hrail{flex:none;width:28px;background:var(--panel);border-right:1px solid var(--line-2);display:flex;flex-direction:column;align-items:center;padding-top:8px}
.od-hrail button{width:22px;height:26px;border:0;border-radius:var(--radius-s);background:transparent;color:var(--muted);font-size:12px;font-weight:600}
.od-split{flex:1;min-width:0;display:flex;min-height:0;overflow:hidden;background:var(--surface)}
.od-chat{flex:none;display:flex;flex-direction:column;min-width:0;overflow:hidden;padding:14px 18px 12px;gap:12px;background:var(--surface)}
.od-chat-log{flex:1;min-height:0;display:flex;flex-direction:column;gap:10px;overflow:hidden}
.od-div{flex:none;width:6px;background:var(--panel);border-left:1px solid var(--line);border-right:1px solid var(--line);display:flex;align-items:center;justify-content:center}
.od-div i{width:2px;height:28px;border-radius:1px;background:var(--line-2);display:block}
.od-wp{flex:1;min-width:0;display:flex;flex-direction:column;background:var(--surface);overflow:hidden}
.od-wbar{flex:none;height:36px;display:flex;align-items:center;gap:4px;padding:0 8px;background:var(--panel);border-bottom:1px solid var(--line-2)}
.od-wtabs{display:flex;align-items:center;gap:4px;min-width:0;overflow:hidden}
.od-wtab{height:28px;padding:0 8px;border-radius:var(--radius-m);background:transparent;display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:500;color:var(--muted);white-space:nowrap}
.od-wtab.on{background:var(--surface);color:var(--text);font-weight:600;box-shadow:0 0 0 1px var(--line-2)}
.od-wkind{height:16px;padding:0 4px;border-radius:3px;font-family:var(--font-code);font-size:9.5px;line-height:16px;font-weight:600;background:var(--card-2);color:var(--text-2)}
.od-wkind.dir{background:var(--accent-soft);color:var(--accent-ink)}
.od-wkind.web{background:var(--ok-soft);color:var(--ok-ink)}
.od-wkind.fn{background:var(--warn-soft);color:var(--warn-ink)}
.od-wacts{margin-left:auto;display:flex;align-items:center;gap:4px}
.od-wsub{flex:none;height:34px;display:flex;align-items:center;gap:8px;padding:0 10px;background:var(--surface);border-bottom:1px solid var(--line);font-size:12px}
.od-url{flex:1;height:24px;border-radius:var(--radius-m);background:var(--panel);box-shadow:inset 0 0 0 1px var(--line-2);padding:0 8px;display:flex;align-items:center;font-family:var(--font-code);font-size:11.5px;color:var(--text-2);overflow:hidden;white-space:nowrap;text-overflow:ellipsis}
.od-vp{display:inline-flex;gap:2px;padding:2px;border-radius:var(--radius-m);background:var(--card)}
.od-vp span{height:20px;padding:0 6px;border-radius:var(--radius-s);font-size:11px;line-height:20px;color:var(--muted)}
.od-vp span.on{background:var(--surface);color:var(--text);font-weight:600;box-shadow:0 0 0 .5px rgba(0,0,0,.08)}
.od-files{flex:1;min-height:0;display:flex;flex-direction:column;padding:12px 14px;gap:10px;overflow:hidden}
.od-fscopes{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.od-fscope{height:24px;padding:0 10px;border:0;border-radius:12px;background:var(--card);font-size:11.5px;font-weight:500;color:var(--text-2);display:inline-flex;align-items:center;gap:5px}
.od-fscope.on{background:var(--accent-soft);color:var(--accent-ink);font-weight:600;box-shadow:inset 0 0 0 1px var(--accent)}
.od-ftree{display:grid;grid-template-columns:230px minmax(0,1fr);gap:12px;flex:1;min-height:0;overflow:hidden}
.od-tbox{background:var(--panel);border-radius:var(--radius-l);box-shadow:inset 0 0 0 1px var(--line);padding:8px;display:flex;flex-direction:column;gap:3px;overflow:hidden}
.od-tn{display:flex;align-items:center;gap:6px;height:26px;padding:0 6px;border-radius:var(--radius-s);font-size:12px;color:var(--text)}
.od-tn.on{background:var(--accent-soft);color:var(--accent-ink);font-weight:600}
.od-tn .tc{margin-left:auto;font-family:var(--font-code);font-size:11px;color:var(--muted)}
.od-flist{display:flex;flex-direction:column;gap:6px;overflow:hidden}
.od-wpop{position:absolute;top:40px;left:12px;width:360px;z-index:4;background:var(--surface);border-radius:var(--radius-xl);box-shadow:var(--shadow-win);padding:10px 12px;display:flex;flex-direction:column;gap:8px}
.od-wpop-srch{height:28px;border-radius:var(--radius-m);box-shadow:inset 0 0 0 1px var(--line-2);padding:0 8px;display:flex;align-items:center;font-size:12px;color:var(--muted)}
.od-wpop-pills{display:flex;gap:4px;flex-wrap:wrap}
.od-wpop-pills span{height:20px;padding:0 7px;border-radius:10px;background:var(--card);font-size:11px;line-height:20px;color:var(--text-2)}
.od-wpop-pills span.on{background:var(--accent-soft);color:var(--accent-ink);font-weight:600}
.od-wpop-it{display:flex;align-items:center;gap:8px;height:28px;padding:0 6px;border-radius:var(--radius-s);font-size:12.5px}
.od-wpop-it.on{background:var(--accent-soft)}
.od-wpop-it .op{margin-left:auto;font-size:11px;color:var(--accent-ink);font-weight:600}
.od-term{flex:1;min-height:0;display:flex;flex-direction:column;border-radius:var(--radius-xl);box-shadow:var(--shadow-card);background:var(--surface);overflow:hidden}
.od-tbar{display:flex;align-items:center;gap:8px;padding:8px 12px;background:var(--panel);border-bottom:1px solid var(--line-2)}
.od-tbar .acts{margin-left:auto;display:flex;align-items:center;gap:6px}
.od-tcwd{display:flex;align-items:center;gap:6px;padding:5px 12px;background:var(--card);border-bottom:1px solid var(--line);font-family:var(--font-code);font-size:11.5px;color:var(--text-2)}
.od-tchips{display:flex;align-items:center;gap:6px;padding:6px 12px;background:var(--surface);border-bottom:1px solid var(--line);flex-wrap:wrap}
.od-tchip{height:22px;padding:0 8px;border:0;border-radius:var(--radius-s);background:var(--card);box-shadow:inset 0 0 0 1px var(--line-2);font-family:var(--font-code);font-size:11.5px;color:var(--text)}
.od-tchip.on{background:var(--accent-soft);box-shadow:inset 0 0 0 1px var(--accent);color:var(--accent-ink);font-weight:600}
.od-tview{flex:1;min-height:0;padding:12px 14px;background:var(--panel);font-family:var(--font-code);font-size:12px;line-height:19px;color:var(--text);overflow:hidden;white-space:pre-wrap}
.od-tview .ok{color:var(--ok-ink);font-weight:600}
.od-tview .acc{color:var(--accent-ink);font-weight:600}
.od-tview .wrn{color:var(--warn-ink);font-weight:600}
.od-tview .mu{color:var(--muted)}
.od-tinp{display:flex;align-items:center;gap:8px;padding:8px 12px;border-top:1px solid var(--line-2);background:var(--surface)}
.od-tinp .prp{font-family:var(--font-code);font-size:12.5px;font-weight:600;color:var(--accent-ink)}
.od-tinp .box{flex:1;font-family:var(--font-code);font-size:12.5px;color:var(--muted)}
.od-signin{display:flex;align-items:center;gap:8px;padding:8px 12px;background:var(--warn-soft);border-bottom:1px solid var(--warn-line);font-size:12px;color:var(--warn-ink)}
.od-web-body{flex:1;padding:18px 20px;background:var(--panel);display:flex;flex-direction:column;gap:12px;overflow:hidden}
.od-web-card{background:var(--surface);border-radius:var(--radius-l);box-shadow:var(--shadow-card);padding:16px 18px;display:flex;flex-direction:column;gap:8px}
.od-att{display:flex;gap:8px;padding:8px 12px 0;flex-wrap:wrap}
.od-att-c{display:inline-flex;align-items:center;gap:6px;padding:4px 8px;border-radius:var(--radius-m);background:var(--panel);box-shadow:inset 0 0 0 1px var(--line-2);font-size:12px}
.od-att-c b{font-weight:600}
.od-att-c span{font-size:11px;color:var(--muted)}
`;
writeFileSync(R + '/home.css', css + css5 + css6);

const odModeBar = ({ mode = 'chat', running = '', count = 3 } = {}) => `<div class="od-mode" role="tablist" aria-label="Home workspace mode"><div class="od-seg"><button type="button" role="tab" aria-selected="${mode === 'chat'}">${ic('build')}Chat</button><button type="button" role="tab" aria-selected="${mode === 'term'}">${ic('crit')}CLI Terminal${running ? '<i class="od-live"></i>' : ''}</button></div><div>${running ? `<button type="button" class="od-pill"><i class="od-live"></i>${running} running</button>` : `<span class="od-sub">${count ? `${count} local CLIs ready` : 'No local CLI detected'}</span>`}</div></div>`;

const odFoot = ({ none = false, engine = 'Claude Code CLI', rules = false, folder = 'Riverside_XER', skills = 'Skills · 4', mcp = true, ready = false } = {}) => `<div class="cf"><button type="button" class="ib" aria-label="Attach files">${ic('clip')}</button><button type="button" class="ch">${ic('folder')}${none ? 'No schedule' : 'Riverside Depot'}${ic('chev', 'cv')}</button><button type="button" class="ch st"><i class="dot" style="${rules ? 'background:var(--warn)' : ''}"></i>${rules ? 'Skedy · Rules' : engine}${ic('chev', 'cv')}</button><button type="button" class="ch">${ic('folder')}${folder}${ic('chev', 'cv')}</button><button type="button" class="ch">${ic('build')}${skills}</button>${mcp ? `<button type="button" class="od-mcp">solv.* MCP · 30</button>` : ''}<span class="hint"></span><button type="button" class="bt"${ready ? '' : ' disabled'}>Send</button></div><div class="od-bill"><span>Mode: <b>${rules ? 'Offline Rules' : 'Local CLI / Credits'}</b></span><span>Web search</span><span class="sp"></span><span>Enter sends · Shift+Enter new line</span></div>`;

const odComposer = ({ none = false, engine = 'Claude Code CLI', rules = false, folder = 'Riverside_XER', skills = 'Skills · 4', mcp = true, ready = false, val = '', att = '' } = {}) => `<div class="cmp">${att}<textarea class="tx" aria-label="Message Skedy" placeholder="${none ? PH0 : PH}">${val}</textarea>${odFoot({ none, engine, rules, folder, skills, mcp, ready })}</div>`;

const odStrip = (tab = 'recent') => {
  const tabs = [
    ['recent', 'Recent Schedules', '4', ''],
    ['kpi', 'Milestones & KPIs', '3', 'warn'],
    ['prop', 'Pending Proposals', '1', 'warn'],
    ['demo', 'Demos & Templates', '5', ''],
  ];
  const body = tab === 'recent'
    ? `<div class="cg">${CARDS.slice(0, 3).join('')}</div>`
    : tab === 'kpi'
      ? `<div class="od-list">${[
          ['M-04 · Steel frame complete', 'Critical · Float 0 d · 18-Sep-24', 'bad', '0 d float'],
          ['DCMA 14 · Missing logic', '2 activities without successors (A27, A29)', 'warn', '13 / 14 pass'],
          ['Resource peak · Crane Crew', 'Over-allocated 140% in Wk 34', 'warn', 'Level ready'],
        ].map(([t, s, tn, b]) => `<div class="od-row"><span class="rm"><b>${t}</b><span class="od-sub">${s}</span></span><span class="od-bdg ${tn}">${b}</span></div>`).join('')}</div>`
      : tab === 'prop'
        ? `<div class="od-list"><div class="od-row"><span class="rm"><b>Delay Groundworks by 10 days</b><span class="od-sub">1 edit · Finish +10 d · Waiting for Accept</span></span><button type="button" class="sbt">Review</button><button type="button" class="sbt p">Accept</button></div></div>`
        : `<div class="cg">${CARDS.slice(1, 4).join('')}</div>`;
  return `<section class="od-strip" aria-label="Workspace overview"><div class="od-tabs" role="tablist">${tabs.map(([id, lbl, c, tn]) => `<button type="button" role="tab" class="od-tab" aria-selected="${tab === id}">${lbl}<span class="od-cnt${tn ? ' ' + tn : ''}">${c}</span></button>`).join('')}<div class="od-tab-r">${tab === 'recent' ? '<span class="sg"><button type="button" aria-pressed="true">Cards</button><button type="button" aria-pressed="false">Table</button></span>' : ''}<button type="button" class="lnk">Go to Plan ${ic('arrow')}</button></div></div>${body}</section>`;
};

// ---- HM19 · Open-Design Landing
{
  const landing = (tab = 'recent') => hubV({
    side: true,
    page: `${helloS('Good afternoon, Enrico')}${odModeBar({ mode: 'chat', count: 3 })}${odComposer()}${starts()}${odStrip(tab)}`,
  });
  const views = [
    { id: 'before', label: 'Before', html: shot('b-projects', 'Previous Solvarium landing before Open-Design Home') },
    { id: 'after', label: 'After: Recent', html: landing('recent') },
    { id: 'kpi', label: 'Milestones & KPIs', html: landing('kpi') },
    { id: 'prop', label: 'Pending Proposals', html: landing('prop') },
  ];
  views.forEach(v => { v.first = v.id === 'after'; });
  const body = `<div class="board tall"><div class="hd2"><div class="hdt"><span class="ey">HM19 · version 6 · Open-Design Home</span><h1 class="ttl">Open-Design Landing: ModeBar, Composer &amp; Tabbed Overview</h1><p class="ext">Calm 3-stage entry: time-of-day greeting, Chat ↔ CLI Terminal mode bar, unified composer, Start from chips, and tabbed Lower Overview Strip.</p></div><div class="vw" role="group" aria-label="Compare">${views.map(v => `<button type="button" aria-pressed="{{is_${v.id}}}" onClick="{{go_${v.id}}}">${v.label}</button>`).join('')}</div></div><div class="win">
${swaps(views)}
</div><div class="notes">${noteCards([
    ['PRD rows', ['HOD-001 3-stage Home (Landing / Chat+Work Area / CLI Terminal)', 'HOD-002 HomeModeBar segmented tablist + ready CLI count', 'HOD-004 preserves greeting, context line, KPI warnings, menu bar, side menu', 'HOD-005 4-tab Lower Overview Strip with Cards|Table & Go to Plan']],
    ['Preserved controls', ['Menu bar (6 tabs) & left side menu stay intact', 'All 6 Start from chips & Cards/Table switch remain', 'BillingSwitch, Web search, and Schedule chip stay in composer', 'Accept-proposal rule enforced on Pending Proposals tab']],
    ['Owner decides', ['OD-Q2: hide CLI Terminal segment on multi-tenant cloud SaaS', 'OD-Q3: confirm 4 lower strip tabs (Recent, Milestones & KPIs, Pending Proposals, Demos)']],
  ])}</div></div>`;
  writeFileSync(`${R}/HM19-opendesign-landing.dc.html`, page('HM19 Open-Design Landing', body, logicOf(views, 'after'), 1640, 1480));
  boards.push({ file: 'HM19-opendesign-landing.dc.html', title: 'HM19 · Open-Design Landing', code: 'HM19', name: 'Open-Design Landing', ext: 'Hero, HomeModeBar, unified composer, Start from chips, tabbed Lower Overview Strip.', h: 1480, v6: 1 });
}

// ---- HM20 · Unified Engine Picker, Folder Grants, Skills & solv.* MCP
{
  const enginePop = `<div class="od-pop"><div class="od-pop-hd"><b>Choose Engine (Local CLIs + API Providers)</b><span class="od-bdg info">3 local CLIs ready</span></div>
    <div class="od-pop-sec">Local CLIs (run on this computer)</div>
    <div class="od-eng on"><span class="en"><b>Claude Code · v2.1.4</b><span>Active runner · streaming NDJSON · --plugin-dir</span></span><span class="od-bdg ok">Signed in</span><button type="button" class="sbt p">Terminal</button></div>
    <div class="od-eng"><span class="en"><b>Codex CLI · v0.42</b><span>OpenAI local agent · sandboxed</span></span><span class="od-bdg ok">Installed</span><button type="button" class="sbt">Terminal</button></div>
    <div class="od-eng"><span class="en"><b>Gemini CLI · v0.18</b><span>Google local CLI</span></span><span class="od-bdg warn">Sign in</span><button type="button" class="sbt">Terminal</button></div>
    <div class="od-eng"><span class="en"><b>OpenCode / Kimi</b><span>Not installed · copy install hint in Terminal</span></span><span class="od-bdg">Not installed</span></div>
    <div class="od-pop-sec">Solvarium API Providers &amp; Offline</div>
    <div class="od-eng"><span class="en"><b>Auto (Assist + Proposal Engine)</b><span>Uses connected provider or falls back to Rules</span></span><span class="od-bdg info">Credits / BYOK</span></div>
    <div class="od-eng"><span class="en"><b>Skedy · Rules (Offline)</b><span>Deterministic schedule Q&amp;A + feature catalogue</span></span><span class="od-bdg ok">Always ready</span></div>
  </div>`;

  const folderPop = `<div class="od-pop"><div class="od-pop-hd"><b>Folder Access</b><span class="od-bdg ok">2 granted</span></div>
    <div class="od-list">
      <div class="od-row"><span class="rm">${ic('folder')}<b>Riverside_XER</b><span class="od-sub">/Users/planner/Schedules/Riverside_XER</span></span><button type="button" class="sbt">Revoke</button></div>
      <div class="od-row"><span class="rm">${ic('folder')}<b>Monthly_Updates</b><span class="od-sub">/Users/planner/Schedules/Monthly_Updates</span></span><button type="button" class="sbt">Revoke</button></div>
    </div>
    <div class="od-pop-sec">Add Folder</div>
    <div class="od-list">
      <div class="od-row"><span class="rm">${ic('folder')}<b>Choose on this computer…</b><span class="od-sub">Native OS folder dialog</span></span>${ic('arrow')}</div>
      <div class="od-row"><span class="rm">${ic('folder')}<b>Project root</b><span class="od-sub">Scope to open Solvarium project folder</span></span>${ic('arrow')}</div>
      <div class="od-row"><span class="rm">${ic('list')}<b>Paste path…</b><span class="od-sub">/Users/… or C:\\…</span></span><button type="button" class="sbt p">Grant</button></div>
    </div>
  </div>`;

  const skillsMcpPop = `<div class="od-grid2">
    <div class="od-pop"><div class="od-pop-hd"><b>Skills</b><span class="od-bdg info">4 of 6 on</span></div>
      <span class="od-sub">Toggle scheduling presets &amp; Anthropic Agent Skills (Excel, Word, PDF, PPT).</span>
      <div class="od-list">
        <div class="od-row"><span class="rm"><b>dcma-health</b><span class="od-sub">DCMA 14-point audit &amp; narrative</span></span><span class="od-bdg ok">ON</span></div>
        <div class="od-row"><span class="rm"><b>xlsx</b><span class="od-sub">Scenario books &amp; look-ahead spreadsheets</span></span><span class="od-bdg ok">ON</span></div>
        <div class="od-row"><span class="rm"><b>pdf</b><span class="od-sub">Printable schedule review &amp; EoT packs</span></span><span class="od-bdg ok">ON</span></div>
        <div class="od-row"><span class="rm"><b>docx</b><span class="od-sub">Narrative schedule basis reports</span></span><span class="od-bdg ok">ON</span></div>
        <div class="od-row"><span class="rm"><b>pptx</b><span class="od-sub">Executive milestone slide decks</span></span><span class="od-bdg">OFF</span></div>
      </div>
    </div>
    <div class="od-pop"><div class="od-pop-hd"><b>solv.* MCP Bridge</b><span class="od-bdg ok">Connected · 30 tools</span></div>
      <span class="od-sub">Injected into Local CLIs &amp; Assist. Reads and previews only; every schedule edit still requires Accept.</span>
      <div class="od-list">
        <div class="od-row"><span class="rm"><b>solv.schedule.*</b><span class="od-sub">cpm, level, optimize, drag, health</span></span><span class="od-bdg ok">Read</span></div>
        <div class="od-row"><span class="rm"><b>solv.risk.montecarlo</b><span class="od-sub">P50 / P80 finish simulation</span></span><span class="od-bdg ok">Read</span></div>
        <div class="od-row"><span class="rm"><b>solv.changeset.preview</b><span class="od-sub">What-if preview → ProposalCard</span></span><span class="od-bdg warn">Propose only</span></div>
        <div class="od-row"><span class="rm"><b>solv.scenario.study</b><span class="od-sub">Matrix ranking + Excel book</span></span><span class="od-bdg ok">Read</span></div>
      </div>
      <div style="display:flex;gap:8px;margin-top:4px"><button type="button" class="sbt">Open Connections</button><button type="button" class="sbt">Copy MCP config</button></div>
    </div>
  </div>`;

  const attTray = `<div class="od-att"><span class="od-att-c">${ic('file')}<b>Riverside_Rev2.xer</b><span>Schedule · Import check</span></span><span class="od-att-c">${ic('file')}<b>Basis_of_Schedule.pdf</b><span>In Riverside_XER</span></span><span class="od-att-c">${ic('folder')}<b>Monthly_Updates</b><span>Folder granted</span></span></div>`;

  const views = [
    { id: 'before', label: 'Before', html: shot('b-assist', 'Previous Assist model picker without Local CLIs or Folder Grants') },
    { id: 'engine', label: 'Engine Picker', html: hubV({ page: `<div style="display:flex;flex-direction:column;gap:12px;margin-top:-22px">${helloS()}${odModeBar({ mode: 'chat', count: 3 })}<div class="cmp">${attTray}<textarea class="tx" style="height:40px;padding-top:8px" aria-label="Message Skedy" placeholder="${PH}"></textarea>${odFoot({})}</div>${enginePop}</div>` }) },
    { id: 'folders', label: 'Folder Grants', html: hubV({ page: `<div style="display:flex;flex-direction:column;gap:14px;margin-top:-16px">${helloS()}${odModeBar({ mode: 'chat', count: 3 })}${odComposer()}${folderPop}</div>` }) },
    { id: 'skills', label: 'Skills & solv.* MCP', html: hubV({ page: `<div style="display:flex;flex-direction:column;gap:14px;margin-top:-16px">${helloS()}${odModeBar({ mode: 'chat', count: 3 })}${odComposer()}${skillsMcpPop}</div>` }) },
  ];
  views.forEach(v => { v.first = v.id === 'engine'; });
  const body = `<div class="board tall"><div class="hd2"><div class="hdt"><span class="ey">HM20 · version 6 · Open-Design Home</span><h1 class="ttl">Unified Engine Picker, Folder Grants, Skills &amp; solv.* MCP</h1><p class="ext">Pick any Local CLI or Solvarium API provider from one menu, launch a PTY Terminal in one click, grant schedule folders, and toggle Skills + solv.* MCP.</p></div><div class="vw" role="group" aria-label="Compare">${views.map(v => `<button type="button" aria-pressed="{{is_${v.id}}}" onClick="{{go_${v.id}}}">${v.label}</button>`).join('')}</div></div><div class="win">
${swaps(views)}
</div><div class="notes">${noteCards([
    ['PRD rows', ['HOD-010 unified Local CLI + API Provider engine menu', 'HOD-011 direct cli:<id> streaming into HomeThread (proposal-only edits)', 'HOD-012 FolderPick (native picker, project root, paste path, revoke)', 'HOD-013 Skills toggles; HOD-014 solv.* MCP chip; HOD-015 AttachTray']],
    ['Safety & parity', ['Schedule files (.xer/.xml/.sprj/.sm) still run importFile preview check', 'Reference files attach as removable cards (fan-out stack > 4)', 'solv.* MCP writes are blocked; solv.changeset.preview yields a ProposalCard', 'Offline mode cleanly selects Skedy · Rules']],
    ['Owner decides', ['OD-Q6: auto-inject solv.* MCP config into launched Claude Code / Codex sessions when the chip is ON (recommended)']],
  ])}</div></div>`;
  writeFileSync(`${R}/HM20-engine-grants-mcp.dc.html`, page('HM20 Engine Picker, Folder Grants, Skills & MCP', body, logicOf(views, 'engine'), 1640, 1480));
  boards.push({ file: 'HM20-engine-grants-mcp.dc.html', title: 'HM20 · Unified Engine Picker, Folder Grants, Skills & solv.* MCP', code: 'HM20', name: 'Unified Engine Picker, Folder Grants, Skills & solv.* MCP', ext: 'Local CLIs + API Providers + 1-click Terminal launch, Folder Grants, Skills & solv.* MCP chips.', h: 1480, v6: 2 });
}

// ---- HM21 · Active Chat + Resizable Right Work Area
{
  const splitV = ({ chatHtml, wpTabs, wpSub = '', wpBody, railCollapsed = true }) => `<div class="v"><img src="img/c-L-top.png" width="1528" height="80" alt="Title row and tab row, Home selected">${menuBar('skedy')}<div class="mid"><img class="rail" src="img/c-L-rail.png" width="25" height="856" alt="Icon rail"><div class="od-hrail" title="Show Home side menu"><button type="button" aria-label="Show Home side menu" aria-expanded="false">&raquo;</button></div><div class="od-split"><div class="od-chat" style="width:42%"><div class="od-mode" role="tablist"><div class="od-seg"><button type="button" aria-selected="true">${ic('build')}Chat</button><button type="button" aria-selected="false">${ic('crit')}CLI Terminal</button></div><button type="button" class="lnk">← Back to Landing</button></div><div class="od-chat-log">${chatHtml}</div>${odComposer({ ready: true, val: 'Compare critical path with Update 1' })}</div><div class="od-div" role="separator" aria-label="Resize Chat and Work Area"><i></i></div><section class="od-wp" aria-label="Work area"><div class="od-wbar"><div class="od-wtabs">${wpTabs}</div><button type="button" class="ib2" aria-label="Add tab">${ic('plus')}</button><div class="od-wacts"><button type="button" class="sbt">Browser</button><button type="button" class="ib2" aria-label="Pop out to F-window">↗</button><button type="button" class="ib2" aria-label="Close Work Area">✕</button></div></div>${wpSub}${wpBody}</section></div>${railCollapsed ? railC : ''}</div><img src="img/c-L-status.png" width="1528" height="24" alt="Status bar"></div>`;

  const chatMsgs = `${qa('Check DCMA 14 health on Riverside Depot and flag missing logic', 'SolvaHealth (F85) reports <b>13 / 14 passing</b>. Two activities lack successors: <b>A27 Commissioning prep</b> and <b>A29 Handover pack</b>. I prepared a proposal to add FS links to M-09 Handover.', 'Open SolvaHealth (F85)', '<div class="pp"><span class="pl">Waiting for Accept</span><span class="pt">Add 2 FS logic links (A27 → M-09, A29 → M-09)</span><div class="ana"><button type="button" class="bt">Accept</button><button type="button" class="bg">Reject</button><button type="button" class="bg">Review in Assist</button></div></div>', 'Claude Code CLI + solv.schedule.health · proposal only')}`;

  const filesBody = `<div class="od-files"><div class="od-fscopes"><button type="button" class="od-fscope on">${ic('folder')}Riverside_XER (granted)</button><button type="button" class="od-fscope">${ic('folder')}Monthly_Updates</button><button type="button" class="od-fscope">Project Root</button><span class="od-sub" style="margin-left:auto">Auto-refreshed on turn end</span></div>
    <div class="od-wpop-pills"><span class="on">All files (14)</span><span>Schedules (5)</span><span>Excel (4)</span><span>PDF (3)</span><span>Docs (2)</span></div>
    <div class="od-ftree"><div class="od-tbox"><div class="od-tn on">− ${ic('folder')}Riverside_XER<span class="tc">14</span></div><div class="od-tn" style="padding-left:20px">+ ${ic('folder')}Baseline_BL0<span class="tc">4</span></div><div class="od-tn" style="padding-left:20px">+ ${ic('folder')}Update_01_Jul<span class="tc">6</span></div><div class="od-tn" style="padding-left:20px">  ${ic('folder')}Exports<span class="tc">4</span></div></div>
      <div class="od-flist">${[
        ['Riverside_Depot_BL0.xer', 'P6 XER · 142 KB · Today', 'SCH', 'Preview'],
        ['Riverside_Depot_Upd1.xer', 'P6 XER · 148 KB · Today', 'SCH', 'Compare'],
        ['Scenario_Ranking_Book.xlsx', 'GridCraft F182 · 84 KB', 'XLS', 'Open'],
        ['DCMA_Health_Report.pdf', 'PDF · 312 KB · 10:42', 'DOC', 'Open'],
        ['Basis_of_Schedule_Rev2.docx', 'Word · 96 KB', 'DOC', 'Open'],
      ].map(([f, m, k, act]) => `<div class="od-row"><span class="od-wkind ${k === 'SCH' ? 'fn' : ''}">${k}</span><span class="rm"><b>${f}</b><span class="od-sub">${m}</span></span><button type="button" class="sbt">${act}</button></div>`).join('')}</div>
    </div></div>`;

  const subBarF85 = `<div class="od-wsub"><button type="button" class="ib2" aria-label="Reload">↻</button><span class="od-url">solvarium://F85 · SolvaHealth · Riverside Depot — new build</span><div class="od-vp"><span class="on">Full</span><span>1280</span><span>820</span><span>390</span></div><span class="od-bdg">100%</span></div>`;

  const tabsFiles = `<span class="od-wtab on"><span class="od-wkind dir">DIR</span>Files</span><span class="od-wtab"><span class="od-wkind fn">F85</span>SolvaHealth ×</span><span class="od-wtab"><span class="od-wkind fn">F03</span>Calendars ×</span>`;
  const tabsF85 = `<span class="od-wtab"><span class="od-wkind dir">DIR</span>Files</span><span class="od-wtab on"><span class="od-wkind fn">F85</span>SolvaHealth ×</span><span class="od-wtab"><span class="od-wkind fn">F03</span>Calendars ×</span>`;

  const views = [
    { id: 'before', label: 'Before', html: shot('b-proposal', 'Previous Home proposal without split Work Area') },
    { id: 'files', label: 'Pinned Files Tab', html: splitV({ chatHtml: chatMsgs, wpTabs: tabsFiles, wpBody: filesBody }) },
    { id: 'screen', label: 'F85 + Viewport Bar', html: splitV({ chatHtml: chatMsgs, wpTabs: tabsF85, wpSub: subBarF85, wpBody: `<div class="wpb">${capt('p-F85', 'SolvaHealth F85 inside Work Area', 820)}</div>` }) },
  ];
  views.forEach(v => { v.first = v.id === 'files'; });
  const body = `<div class="board tall"><div class="hd2"><div class="hdt"><span class="ey">HM21 · version 6 · Open-Design Home</span><h1 class="ttl">Active Chat + Resizable 42/58 Right Work Area</h1><p class="ext">Side menu auto-hides to a 28 px reveal strip when chat starts; 42/58 split (clamped 28%–62%) pins Files as tab #1 alongside live F&lt;n&gt; schedule screens.</p></div><div class="vw" role="group" aria-label="Compare">${views.map(v => `<button type="button" aria-pressed="{{is_${v.id}}}" onClick="{{go_${v.id}}}">${v.label}</button>`).join('')}</div></div><div class="win">
${swaps(views)}
</div><div class="notes">${noteCards([
    ['PRD rows', ['HOD-003 auto-hide side menu (home-side.js) with 28 px reveal strip', 'HOD-020 draggable 42/58 divider (28%–62% clamp, persisted)', 'HOD-021 pinned Files tab auto-opens &amp; refreshes on turn end', 'HOD-025 sub-toolbar with Reload, F&lt;n&gt; route pill, Viewport &amp; Zoom']],
    ['Window &amp; Safety rules', ['F85 / F03 render natively via WindowHost dock zone (HUB-001)', 'Session Rail collapses to 40 px icon strip on far right (HOD-026)', 'ProposalCard Accept/Reject stays visible in left Chat column']],
    ['Owner decides', ['OD-Q4: auto-open pinned Files tab at &gt;= 1280 px on first chat message', 'OD-Q5: native WindowHost dock for F&lt;n&gt; screens, iframe for WEB tabs only']],
  ])}</div></div>`;
  writeFileSync(`${R}/HM21-chat-work-area.dc.html`, page('HM21 Active Chat + Right Work Area', body, logicOf(views, 'files'), 1640, 1480));
  boards.push({ file: 'HM21-chat-work-area.dc.html', title: 'HM21 · Active Chat + Resizable Right Work Area', code: 'HM21', name: 'Active Chat + Resizable Right Work Area', ext: 'Auto-hidden side menu, 42/58 split, pinned Files tab, F<n> schedule screen & viewport/zoom bar.', h: 1480, v6: 3 });
}

// ---- HM22 · Work Area "+" Picker, Active WEB Tab & Pop-out
{
  const chatShort = `${qa('Open the Solvarium docs and compare our DCMA thresholds', 'Opened <b>docs.solvarium.local</b> in a WEB tab on the right, alongside SolvaHealth (F85). Click <b>↗</b> to pop any F&lt;n&gt; screen out to a floating window.', 'Open Calendars (F03)', '', 'Skedy · grounded on feature catalogue')}`;
  const tabsWeb = `<span class="od-wtab"><span class="od-wkind dir">DIR</span>Files</span><span class="od-wtab"><span class="od-wkind fn">F85</span>SolvaHealth ×</span><span class="od-wtab on"><span class="od-wkind web">WEB</span>docs.solvarium.local ×</span>`;
  const subWeb = `<div class="od-wsub"><button type="button" class="ib2" aria-label="Reload">↻</button><div class="od-url">https://solvarium.yraveragehub.io/docs/dcma-14</div><button type="button" class="sbt p">Go</button><div class="od-vp"><span class="on">Full</span><span>1280</span><span>820</span><span>390</span></div><span class="od-bdg">100%</span></div>`;
  const webBody = `<div class="od-web-body"><div class="od-web-card"><b>DCMA 14-Point Schedule Assessment Reference</b><span class="od-sub">Loaded inside sandboxed Work Area WEB tab · Viewport: Full (100%)</span><p style="margin:0;font-size:12.5px;color:var(--text-2)">1. Logic (≤ 5% incomplete tasks missing predecessor/successor) · 2. Leads (0%) · 3. Lags (≤ 5%) · 4. Relationship Types (≥ 90% FS) · 5. Hard Constraints (≤ 5%) · 6. High Float (≤ 5% &gt; 44 wd).</p></div><div class="od-web-card"><b>Pop-out Behaviour (F&lt;n&gt; Window Rule)</b><span class="od-sub">Clicking ↗ on a Solvarium F&lt;n&gt; tab pops it out via app.wsOpen(id, props) with permanent F&lt;n&gt; title, favourite star, and r=F&lt;n&gt; URL reload. Clicking ↗ on a WEB tab opens the external URL in a new browser tab.</span></div></div>`;

  const plusPopover = `<div class="od-wpop" role="menu" aria-label="New tab picker">
    <div class="od-wpop-srch">Search tabs, F&lt;n&gt; screens, or files…</div>
    <div class="od-wpop-pills"><span class="on">All</span><span>Screens</span><span>Schedules</span><span>Excel</span><span>PDF</span><span>Docs</span></div>
    <div class="od-pop-sec">Create New</div>
    <div class="od-wpop-it on"><span class="od-wkind web">WEB</span><span>New Browser Tab</span></div>
    <div class="od-wpop-it"><span class="od-wkind fn">F182</span><span>New Sheet (GridCraft)</span></div>
    <div class="od-pop-sec">Open Screen</div>
    <div class="od-wpop-it"><span class="od-wkind fn">F85</span><span>SolvaHealth · Health checks</span><span class="op">Open</span></div>
    <div class="od-wpop-it"><span class="od-wkind fn">F03</span><span>Calendars &amp; Exceptions</span></div>
    <div class="od-wpop-it"><span class="od-wkind fn">F42</span><span>Monte Carlo Risk</span></div>
    <div class="od-wpop-it"><span class="od-wkind fn">F19</span><span>Resource Levelling</span></div>
    <div class="od-pop-sec">Open a File</div>
    <div class="od-wpop-it"><span class="od-wkind">SCH</span><span>Riverside_Depot_Upd1.xer</span></div>
    <div class="od-wpop-it"><span class="od-wkind">XLS</span><span>Scenario_Ranking_Book.xlsx</span></div>
  </div>`;

  const mk = (showPop) => `<div class="v"><img src="img/c-L-top.png" width="1528" height="80" alt="Title row and tab row, Home selected">${menuBar('skedy')}<div class="mid"><img class="rail" src="img/c-L-rail.png" width="25" height="856" alt="Icon rail"><div class="od-hrail"><button type="button" aria-label="Show Home side menu">&raquo;</button></div><div class="od-split"><div class="od-chat" style="width:42%"><div class="od-mode"><div class="od-seg"><button type="button" aria-selected="true">${ic('build')}Chat</button><button type="button" aria-selected="false">${ic('crit')}CLI Terminal</button></div><button type="button" class="lnk">← Back to Landing</button></div><div class="od-chat-log">${chatShort}</div>${odComposer()}</div><div class="od-div"><i></i></div><section class="od-wp" style="position:relative" aria-label="Work area"><div class="od-wbar"><div class="od-wtabs">${tabsWeb}</div><button type="button" class="ib2 on" aria-label="Add tab" aria-expanded="${showPop}">${ic('plus')}</button><div class="od-wacts"><button type="button" class="sbt">Browser</button><button type="button" class="sbt">Export</button><button type="button" class="ib2" aria-label="Pop out">↗</button><button type="button" class="ib2" aria-label="Close Work Area">✕</button></div></div>${showPop ? plusPopover : ''}${subWeb}${webBody}</section></div>${railC}</div><img src="img/c-L-status.png" width="1528" height="24" alt="Status bar"></div>`;

  const views = [
    { id: 'before', label: 'Before', html: shot('b-new', 'Previous New tab opened in left rail without + picker or WEB tab') },
    { id: 'picker', label: '"+" Picker Open', html: mk(true) },
    { id: 'web', label: 'Active WEB Tab', html: mk(false) },
  ];
  views.forEach(v => { v.first = v.id === 'picker'; });
  const body = `<div class="board tall"><div class="hd2"><div class="hdt"><span class="ey">HM22 · version 6 · Open-Design Home</span><h1 class="ttl">Work Area "+" Picker, Active WEB Tab &amp; F&lt;n&gt; Pop-out</h1><p class="ext">Rich "+" popover outside the scrolling tab bar searches F&lt;n&gt; screens, granted files, and new Browser tabs; Pop-out preserves Solvarium's F&lt;n&gt; window rules.</p></div><div class="vw" role="group" aria-label="Compare">${views.map(v => `<button type="button" aria-pressed="{{is_${v.id}}}" onClick="{{go_${v.id}}}">${v.label}</button>`).join('')}</div></div><div class="win">
${swaps(views)}
</div><div class="notes">${noteCards([
    ['PRD rows', ['HOD-022 up to 8 tabs with kind badges (DIR, F&lt;n&gt;, SCH, XLS, DOC, WEB)', 'HOD-023 "+" popover: search, category pills, Create New, Open Screen, Open File', 'HOD-024 Browser button, Export download, Pop-out ↗, Close Work Area ✕', 'HOD-025 URL bar with normalizeBrowserUrl + Go + Viewport/Zoom controls']],
    ['F&lt;n&gt; Pop-out contract', ['Pop-out on F85/F03 calls app.wsOpen(id, props) — permanent F&lt;n&gt; number &amp; title', 'Floating window keeps drag, resize, min/max, dock, favourite star, and r=F&lt;n&gt; URL', 'Pop-out on WEB tab opens externalUrl in a new browser tab (noopener)']],
    ['Clean placement', ['"+" popover anchors outside .od-wtabs overflow container so it is never clipped', 'Already-open screens show an "Open" badge and focus their existing tab']],
  ])}</div></div>`;
  writeFileSync(`${R}/HM22-work-picker-web.dc.html`, page('HM22 Work Area Picker & WEB Tab', body, logicOf(views, 'picker'), 1640, 1480));
  boards.push({ file: 'HM22-work-picker-web.dc.html', title: 'HM22 · Work Area "+" Picker, WEB Tab & Pop-out', code: 'HM22', name: 'Work Area "+" Picker, WEB Tab & Pop-out', ext: 'Searchable "+" picker (screens, files, Browser), active WEB tab with URL bar, F<n> Pop-out.', h: 1480, v6: 4 });
}

// ---- HM23 · Interactive CLI Terminal Studio
{
  const termFrame = ({ multi = false, signin = false } = {}) => `<div class="v"><img src="img/c-L-top.png" width="1528" height="80" alt="Title row and tab row, Home selected">${menuBar('skedy')}<div class="mid"><img class="rail" src="img/c-L-rail.png" width="25" height="856" alt="Icon rail"><div class="od-hrail"><button type="button" aria-label="Show Home side menu">&raquo;</button></div><main class="pg" style="padding:18px 24px 16px;display:flex;flex-direction:column;gap:12px"><div style="max-width:1160px;width:100%;margin:0 auto;display:flex;flex-direction:column;gap:12px;flex:1;min-height:0">${odModeBar({ mode: 'term', running: 'Claude Code' })}<section class="od-term" aria-label="Interactive CLI Terminal">
    <div class="od-tbar"><span class="od-wkind fn">CLI</span><b>Claude Code · v2.1.4</b><span class="od-bdg ${signin ? 'warn' : 'ok'}">${signin ? 'Sign in' : 'Signed in'}</span><span class="od-bdg ok">Running</span><span class="od-mcp" style="height:22px;font-size:11px">solv.* MCP active</span><div class="acts"><button type="button" class="sbt">Stop</button><button type="button" class="sbt">Clear</button><button type="button" class="sbt">Copy</button><button type="button" class="sbt p">Send to Chat</button></div></div>
    ${multi ? `<div class="od-tchips"><span class="od-sub">Active terminals:</span><button type="button" class="od-tchip on">Claude Code · a4f2</button><button type="button" class="od-tchip">Codex CLI · 91c0</button></div>` : ''}
    <div class="od-tcwd">${ic('folder')}/Users/planner/Schedules/Riverside_XER</div>
    ${signin ? `<div class="od-signin"><span>Claude Code is installed but not signed in on this computer.</span><button type="button" class="sbt p">Sign in with Claude Code</button><button type="button" class="sbt">Open sign-in page</button><span class="od-url" style="max-width:220px;background:var(--surface)">Paste sign-in code…</span><button type="button" class="sbt p">Send code</button></div>` : ''}
    <div class="od-tchips"><button type="button" class="od-tchip">/help</button><button type="button" class="od-tchip">/model</button><button type="button" class="od-tchip">/compact</button><button type="button" class="od-tchip">/status</button><button type="button" class="od-tchip">/clear</button><button type="button" class="od-tchip">Ctrl+C</button><button type="button" class="od-tchip on">Inspect Riverside Depot</button></div>
    <div class="od-tview"><div><span class="acc">╭─ Claude Code (PTY 110×28 · solv.* MCP connected)</span></div><div><span class="mu">│ cwd: /Users/planner/Schedules/Riverside_XER</span></div><div><span class="acc">╰─&gt;</span> Inspect Riverside Depot and list activities with &lt; 5 days total float</div><div> </div><div><span class="ok">● Calling solv.schedule.cpm</span> <span class="mu">{ project: "riverside-depot", criticalOnly: false }</span></div><div><span class="ok">✓ 30 activities solved</span> · Finish: <span class="wrn">20-Nov-24</span> · 15 critical · 3 near-critical (&lt; 5 wd)</div><div> </div><div>  ID   Activity                 Dur   TF    Driving Predecessor</div><div>  ──────────────────────────────────────────────────────────────</div><div>  A08  Groundworks Zone B       12 d  <span class="wrn">0 d</span>   A04 Site Clearance</div><div>  A14  Steel Frame Erection     10 d  <span class="wrn">0 d</span>   A12 Ground Slab A</div><div>  A22  Roof Cladding             8 d  <span class="ok">3 d</span>   A14 Steel Frame Erection</div><div>  A27  Commissioning Prep        5 d  <span class="wrn">2 d</span>   <span class="wrn">Missing successor (DCMA)</span></div><div> </div><div><span class="mu">Tip: click "Send to Chat" above to draft a Solvarium ProposalCard from these findings.</span></div></div>
    <div class="od-tinp"><span class="prp">❯</span><span class="box">Type a command or prompt… (Enter sends · ↑/↓ history · Ctrl+C interrupts · Esc sends ESC)</span><button type="button" class="bt">Send</button></div>
  </section></div></main></div><img src="img/c-L-status.png" width="1528" height="24" alt="Status bar"></div>`;

  const sentToChat = hubV({
    page: `${helloS()}${odModeBar({ mode: 'chat', running: 'Claude Code' })}${odComposer({ ready: true, val: 'From Claude Code terminal (/Users/planner/Schedules/Riverside_XER):\n\n```text\nA08 Groundworks Zone B (0 d TF), A27 Commissioning Prep (Missing successor)\n```\n\nPlease review and propose the FS logic fix for A27.' })}${starts()}`,
  });

  const views = [
    { id: 'before', label: 'Before', html: shot('b-assist', 'Previously required switching to an external OS terminal') },
    { id: 'pty', label: 'Active PTY', html: termFrame({ multi: false, signin: false }) },
    { id: 'multi', label: 'Multi-Session & Sign-in', html: termFrame({ multi: true, signin: true }) },
    { id: 'sendchat', label: 'Send to Chat', html: sentToChat },
  ];
  views.forEach(v => { v.first = v.id === 'pty'; });
  const body = `<div class="board tall"><div class="hd2"><div class="hdt"><span class="ey">HM23 · version 6 · Open-Design Home</span><h1 class="ttl">Interactive CLI Terminal Studio (PTY ANSI + Send to Chat)</h1><p class="ext">Live portable-pty terminal right inside Home with 2D VT100 token-mapped colours, Solvarium slash chips, multi-session switcher, inline Claude sign-in, and Send to Chat.</p></div><div class="vw" role="group" aria-label="Compare">${views.map(v => `<button type="button" aria-pressed="{{is_${v.id}}}" onClick="{{go_${v.id}}}">${v.label}</button>`).join('')}</div></div><div class="win">
${swaps(views)}
</div><div class="notes">${noteCards([
    ['PRD rows', ['HOD-035 CLI selector, auth badge, Start/Stop/Clear/Copy/Send to Chat', 'HOD-036 2D VT100 parseAnsi mapped to Solvarium CSS tokens (0 raw hex)', 'HOD-037 reload auto-reconnect + multi-session switcher bar', 'HOD-038 Solvarium slash chips; HOD-039 inline Claude sign-in; HOD-040 Send to Chat']],
    ['Backend PTY architecture', ['Rust crate engine-rs/crates/solvarium-cli-pty (portable-pty 0.9, 6-session cap, 512 KB ring buffer)', 'Node server/cli/ proxies locally & in Tauri; returns 501 local_only on cloud SaaS', 'Copy uses navigator.clipboard + textarea execCommand fallback for plain HTTP']],
    ['Owner decides', ['OD-Q1: Rust portable-pty crate/sidecar (recommended) vs Node node-pty', 'Send to Chat pre-fills composer draft (never auto-sends or auto-mutates schedule)']],
  ])}</div></div>`;
  writeFileSync(`${R}/HM23-cli-terminal-studio.dc.html`, page('HM23 Interactive CLI Terminal Studio', body, logicOf(views, 'pty'), 1640, 1480));
  boards.push({ file: 'HM23-cli-terminal-studio.dc.html', title: 'HM23 · Interactive CLI Terminal Studio', code: 'HM23', name: 'Interactive CLI Terminal Studio', ext: 'PTY ANSI view, slash chips, session switcher, inline sign-in, Send to Chat.', h: 1480, v6: 5 });
}

// ---- HM24 · 1024 px Narrow, No-Project, Offline Rules & No-CLI-Installed
{
  const n1024 = `<div class="f1024"><div class="win s"><div class="v" style="position:relative"><img src="img/c-S-top.png" width="1024" height="80" alt="Title row and tab row, Home selected">${menuBar('skedy', { narrow: true })}<div class="mid" style="position:relative"><img class="rail" src="img/c-S-rail.png" width="25" height="664" alt="Icon rail"><main class="pg"><div class="col">${helloS()}${odModeBar({ mode: 'chat', count: 3 })}${odComposer({ mcp: false, skills: 'Skills' })}${starts()}</div></main><div class="scrim"></div><div class="ovl" style="width:520px"><section class="od-wp" style="height:100%"><div class="od-wbar"><div class="od-wtabs"><span class="od-wtab on"><span class="od-wkind dir">DIR</span>Files</span><span class="od-wtab"><span class="od-wkind fn">F85</span>SolvaHealth ×</span></div><div class="od-wacts"><button type="button" class="ib2" aria-label="Close drawer">✕</button></div></div><div class="od-files"><div class="od-fscopes"><button type="button" class="od-fscope on">${ic('folder')}Riverside_XER</button></div><div class="od-flist"><div class="od-row"><span class="od-wkind fn">SCH</span><span class="rm"><b>Riverside_Depot_BL0.xer</b></span><button type="button" class="sbt">Preview</button></div><div class="od-row"><span class="od-wkind">XLS</span><span class="rm"><b>Scenario_Ranking_Book.xlsx</b></span><button type="button" class="sbt">Open</button></div></div></div></section></div></div><img src="img/c-S-status.png" width="1024" height="24" alt="Status bar"></div></div><div class="side">${noteCards([
    ['At 1024 px (HOD-050)', ['Side menu starts closed; Start from folds to 2 columns', 'Work Area slides over as a right drawer (<= 90% width, dimmed scrim)', 'Esc or clicking scrim closes drawer and returns focus', '0 horizontal overflow (scrollWidth <= innerWidth + 2)']],
    ['Cloud SaaS degradation', ['On multi-tenant cloud SaaS, local PTY & native folder picker are disabled', 'HomeModeBar hides CLI Terminal cleanly; API + Rules stay 100% live']],
  ])}</div></div>`;

  const noProj = hubV({
    st: 'c-L-status0',
    page: `${hello(true)}${odModeBar({ mode: 'chat', count: 3 })}${odComposer({ none: true, folder: 'Choose folder', mcp: false })}${starts(true)}<div class="em">${ic('folder')}<div><b>No schedules yet</b><span>Drop a P6, MS Project, Spider, Excel, or PSPLIB file above, or open a built-in demo.</span></div><button type="button" class="bt">Open a demo</button></div>`,
  });

  const offlineRules = hubV({
    page: `${helloS()}${odModeBar({ mode: 'chat', count: 0 })}${qa('Where do I check DCMA 14 health?', 'Open <b>SolvaHealth</b> (Analyse tab, <b>F85</b>). It runs all 14 checks locally in the browser with no model or network required.', 'Open SolvaHealth (F85)', '', 'From Skedy · Rules + feature catalogue · works offline')}${odComposer({ rules: true, folder: 'Riverside_XER', mcp: false })}<p class="src" role="status">Connected model unreachable — switched to <b>Skedy · Rules</b>. Local schedule Q&amp;A and F&lt;n&gt; screens keep working offline.</p>`,
  });

  const noCli = `<div class="v"><img src="img/c-L-top.png" width="1528" height="80" alt="Title row and tab row, Home selected">${menuBar('skedy')}<div class="mid"><img class="rail" src="img/c-L-rail.png" width="25" height="856" alt="Icon rail"><main class="pg"><div class="col">${odModeBar({ mode: 'term', count: 0 })}<section class="od-term"><div class="od-tbar"><span class="od-wkind">CLI</span><b>Claude Code (not installed)</b><span class="od-bdg">Not installed</span><div class="acts"><button type="button" class="sbt" disabled>Start CLI</button></div></div><div style="padding:28px 24px;display:flex;flex-direction:column;gap:12px"><div class="em">${ic('err')}<div><b>Claude Code is not installed on this computer</b><span>Install it once with your own subscription, then click Rescan CLIs to launch it right inside Solvarium.</span></div></div><div class="od-row"><span class="rm" style="font-family:var(--font-code)">npm install -g @anthropic-ai/claude-code</span><button type="button" class="sbt">Copy</button></div><div style="display:flex;gap:8px"><button type="button" class="bt">Rescan CLIs</button><button type="button" class="bg">Open Models</button><button type="button" class="bg">Switch to Chat (Skedy · Rules)</button></div></div></section></div></main></div><img src="img/c-L-status.png" width="1528" height="24" alt="Status bar"></div>`;

  const views = [
    { id: 'before', label: 'Before', html: shot('b-fail', 'Previous narrow / error states before Open-Design Home') },
    { id: 'narrow', label: '1024 px Narrow', html: n1024 },
    { id: 'noproj', label: 'No Project', html: noProj },
    { id: 'offline', label: 'Offline Rules', html: offlineRules },
    { id: 'nocli', label: 'No CLI Installed', html: noCli },
  ];
  views.forEach(v => { v.first = v.id === 'narrow'; });
  const body = `<div class="board tall"><div class="hd2"><div class="hdt"><span class="ey">HM24 · version 6 · Open-Design Home</span><h1 class="ttl">Edge States: 1024 px, No Project, Offline Rules &amp; No CLI</h1><p class="ext">Global verification matrix: narrow 1024 px drawer layout, empty no-project state, offline Skedy · Rules fallback, and uninstalled-CLI guidance.</p></div><div class="vw" role="group" aria-label="Compare">${views.map(v => `<button type="button" aria-pressed="{{is_${v.id}}}" onClick="{{go_${v.id}}}">${v.label}</button>`).join('')}</div></div><div class="win">
${swaps(views)}
</div><div class="notes">${noteCards([
    ['PRD rows', ['HOD-050 1024 px narrow layout + overlay Work Area drawer', 'HOD-051 no-project state (HOM-040..043) with disabled schedule starts', 'HOD-052 offline Skedy · Rules fallback (HOM-012, HOM-063)', 'HOD-053 no-CLI-installed card with copy-install, Rescan CLIs, Open Models']],
    ['Resilience', ['No dead controls in any edge state', 'Copy install command uses HTTP-safe textarea fallback', 'Offline mode answers feature & schedule questions without network']],
    ['Verification gate', ['All 4 edge views tested in Playwright at 1528×960 and 1024×768', '0 page errors, 0 horizontal overflow, 0 broken images']],
  ])}</div></div>`;
  writeFileSync(`${R}/HM24-narrow-offline-states.dc.html`, page('HM24 Narrow, No-Project, Offline & No-CLI', body, logicOf(views, 'narrow'), 1640, 1480));
  boards.push({ file: 'HM24-narrow-offline-states.dc.html', title: 'HM24 · 1024 px, No Project, Offline Rules & No CLI', code: 'HM24', name: '1024 px, No Project, Offline Rules & No CLI', ext: '1024 px narrow drawer layout, no-project state, offline Skedy · Rules fallback, no-CLI-installed state.', h: 1480, v6: 6 });
}

writeFileSync(R + '/Main.dc.html', page('Solvarium Home tab', `<div class="cvr"><div style="display: flex; flex-direction: column; gap: 12px"><span class="ey">Solvarium · canvas version 6 · Open-Design Home + CLI Studio · 28 Nov 2026</span><h1>Home tab</h1><p class="lead">A dedicated first tab: drop a schedule, ask Skedy beside a resizable Work Area, or run a live Local CLI PTY terminal — all on Solvarium tokens and real app chrome.</p></div>
<div class="two"><div class="blk"><h2>Stays simple &amp; safe</h2><ul><li>3-stage Home: Landing, Active Chat + Work Area, CLI Terminal</li><li>Every existing control kept; Accept-proposal rule enforced everywhere</li><li>Offline Skedy · Rules fallback always works</li></ul></div><div class="blk"><h2>Reuses</h2><ul><li>The importers and import check of today</li><li>WindowHost F&lt;n&gt; screens, solv.* MCP bridge, presets</li><li>B1 pieces: Table, Section, EmptyState, .btn, .tag</li></ul></div><div class="blk"><h2>How to read a board</h2><ul><li>Before is the live app captured on the demo</li><li>After uses real title row, rail and status bar captures (img/c-*.png)</li><li>PRD rows: <span style="font-family: var(--font-code); font-size: 13px">docs/requirements/home-opendesign.prd.md</span></li></ul></div><div class="blk"><h2>Version 6 additions (HM19–HM24)</h2><ul><li>HM19 Open-Design Landing · HM20 Engine Picker, Grants, Skills &amp; MCP</li><li>HM21 Active Chat + 42/58 Work Area · HM22 "+" Picker, WEB &amp; Pop-out</li><li>HM23 Interactive CLI Terminal Studio · HM24 1024 px, Offline &amp; Edge states</li></ul></div></div></div>`, 'renderVals() { return {}; }', 1640, 760));

const IH = 300 + boards.length * 52; // the Index grows with the boards, so no row is clipped
writeFileSync(R + '/Index.dc.html', page('Index of boards', `<div class="cvr" style="height: ${IH}px"><div style="display: flex; flex-direction: column; gap: 8px"><span class="ey">Index</span><h1>Every state and its board</h1></div><table class="idx"><thead><tr><th style="width:110px">Board</th><th style="width:560px">State</th><th>What it shows</th></tr></thead><tbody>${boards.map(b => `<tr><td><a href="${b.file}">${b.code}</a></td><td>${b.name}</td><td>${b.ext}</td></tr>`).join('')}</tbody></table></div>`, 'renderVals() { return {}; }', 1640, IH));

const W = 1640, H = 1360, gx = 80;
const b = { 'Main.dc.html': { x: 0, y: 300, w: W, h: 760, title: 'Cover: Solvarium Home tab' }, 'Index.dc.html': { x: W + gx, y: 300, w: W, h: IH, title: 'Index: every state and its board' } };
boards.filter(x => !x.group && !x.own && !x.v5 && !x.v6).forEach((x, i) => { const c = i < 4 ? i : i - 4, y = i < 4 ? 2020 : 3900; b[x.file] = { x: c * (W + gx), y, w: W, h: H, title: x.title, is_interactive: true }; });
boards.filter(x => x.group).forEach((x, i) => { b[x.file] = { x: (i % 3) * (W + gx), y: i < 3 ? 5640 : 8200, w: W, h: x.h, title: x.title }; });
boards.filter(x => x.own).forEach((x) => { b[x.file] = { x: 2 * (W + gx), y: 300, w: W, h: x.h, title: x.title, is_interactive: true }; });
boards.filter(x => x.v5).forEach((x) => { b[x.file] = { x: (2 + x.v5) * (W + gx), y: 300, w: W, h: x.h, title: x.title, is_interactive: true }; }); // version 5 row, right of HM15
boards.filter(x => x.v6).forEach((x) => { b[x.file] = { x: (x.v6 - 1) * (W + gx), y: 10900, w: W, h: x.h, title: x.title, is_interactive: true }; }); // version 6 row: Open-Design Home (HM19-HM24)
writeFileSync(R + '/canvas.json', JSON.stringify({ v: 3, createdOnFiles: { v: 1, at: new Date().toISOString() }, title: 'Solvarium Home tab', launch: { view: 'canvas' }, pages: [], boards: b, order: Object.keys(b),
  notes: { 'n-start': { x: 0, y: 0, text: 'Home tab: start here', kind: 'title1', maxW: 3360 }, 'n-menu': { x: 2 * (W + gx), y: 0, text: 'Version 4: Home menu bar and side menu', kind: 'title1', maxW: W }, 'n-hub': { x: 3 * (W + gx), y: 0, text: 'Version 5: Home as hub · work pane, Session rail, SolvaMods', kind: 'title1', maxW: 3 * W + 2 * gx }, 'n-drop': { x: 0, y: 1720, text: 'Open, drop, import, fail', kind: 'title1', maxW: 6800 }, 'n-ans': { x: 0, y: 3600, text: 'Answer, no project, smallest window, Assist lab', kind: 'title1', maxW: 6800 }, 'n-uix': { x: 0, y: 5340, text: 'uiux B1 components, what fills each one', kind: 'title1', maxW: 5080 }, 'n-od': { x: 0, y: 10600, text: 'Version 6: Open-Design Home & Interactive CLI Studio (HM19–HM24)', kind: 'title1', maxW: 6 * W + 5 * gx } }, designSystems: [] }));
console.log(Object.keys(b).length);
