// Wave D: the sign-in page of the hosted web viewer at /view/ (Spider-style web access): one user name and password, then the list of the projects that user belongs to,
// each with a view picker (Performance input | Gantt chart; the help also lists Dashboard and Bind to IFC, which this viewer does not have). Served by webviewer.mjs; script and style are separate files (CSP: no inline code). The style is the viewer's own.
// ASSUMED: Spider documents no layout for its web login; the list shows the title, round, data date and access of each project. The page text is English only.
export const LANDING_HTML = String.raw`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light dark"><title>Sign in</title><link rel="stylesheet" href="/view/landing.css"></head>
<body>
<a class="skip" href="#main">Skip to content</a>
<main id="main">
  <section id="l-login" class="center" aria-labelledby="h-login">
    <form id="f-login" class="card" autocomplete="on">
      <h1 id="h-login">Sign in</h1><p class="note">Sign in once to see your projects.</p>
      <label for="u">User name or e-mail</label><input id="u" name="username" type="text" autocomplete="username" required>
      <label for="pw">Password</label><input id="pw" name="password" type="password" autocomplete="current-password" required>
      <label class="check"><input id="show" type="checkbox"> Show password</label>
      <button id="go" type="submit" class="btn primary">Sign in</button>
      <p id="err" class="msg bad" role="alert" hidden></p>
    </form>
  </section>
  <section id="l-list" class="center" aria-labelledby="h-list" hidden>
    <div class="card">
      <h1 id="h-list">Your projects</h1>
      <ul id="projects" class="plist"></ul>
      <button id="again" type="button" class="btn">Sign in as someone else</button>
    </div>
  </section>
</main>
<script src="/view/landing.js"></script>
</body></html>`;

export const LANDING_JS = String.raw`(function () {
  'use strict';
  var $ = function (id) { return document.getElementById(id); }, KEEP = 'sm_view_pick';
  var VIEWS = { act: ['Performance input', ''], gantt: ['Gantt chart', '#gantt'] };
  function pick(v) { try { if (v === undefined) return JSON.parse(localStorage.getItem(KEEP) || '{}'); localStorage.setItem(KEEP, JSON.stringify(v)); } catch (e) { return {}; } return {}; }
  function el(tag, text, cls) { var e = document.createElement(tag); if (text != null) e.textContent = text; if (cls) e.className = cls; return e; }
  function say(text) { var e = $('err'); e.textContent = text || ''; e.hidden = !text; }
  function draw(list) {
    var ul = $('projects'), mem = pick(); ul.textContent = '';
    list.forEach(function (p) {
      var li = el('li', null, 'prow'), sel = el('select'), id = 'v-' + p.slug, lab = el('label', p.title, 'ptitle'), go = el('a', 'Open', 'btn primary');
      lab.setAttribute('for', id); sel.id = id; sel.setAttribute('aria-label', 'View of ' + p.title);
      p.views.forEach(function (v) { var o = el('option', VIEWS[v] ? VIEWS[v][0] : v); o.value = v; sel.appendChild(o); });
      if (mem[p.slug] && p.views.indexOf(mem[p.slug]) >= 0) sel.value = mem[p.slug];
      function aim() { go.href = '/view/' + encodeURIComponent(p.slug) + '/' + (VIEWS[sel.value] ? VIEWS[sel.value][1] : ''); }
      sel.addEventListener('change', function () { var m = pick(); m[p.slug] = sel.value; pick(m); aim(); }); aim();
      li.appendChild(lab); li.appendChild(el('span', 'Round ' + p.round + (p.dataDate ? ' · data date ' + p.dataDate : '') + ' · ' + (p.access === 'enter' ? 'can enter progress' : 'view only'), 'note'));
      li.appendChild(sel); li.appendChild(go); ul.appendChild(li);
    });
  }
  $('show').addEventListener('change', function () { $('pw').type = $('show').checked ? 'text' : 'password'; });
  $('f-login').addEventListener('submit', function (ev) {
    ev.preventDefault(); say(''); $('go').disabled = true;
    fetch('/view/api/projects', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ user: $('u').value, password: $('pw').value }) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) throw new Error(j.error || 'HTTP ' + r.status); return j; }); })
      .then(function (j) { $('pw').value = ''; draw(j.projects); $('l-login').hidden = true; $('l-list').hidden = false; })
      .catch(function (e) { say(e.message); }).then(function () { $('go').disabled = false; });
  });
  $('again').addEventListener('click', function () { $('projects').textContent = ''; $('l-list').hidden = true; $('l-login').hidden = false; $('u').focus(); });
})();
`;
