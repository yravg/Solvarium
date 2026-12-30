const data = JSON.parse(document.getElementById('capture').textContent);
const optionA = document.querySelector('.board').dataset.option === 'a';
const menus = new Map(data.menus.map(menu => [menu.id, menu]));
const features = new Map();
const commandById = new Map();
for (const menu of data.menus) {
  for (const item of menu.items.flatMap(entry => entry.children || [entry])) {
    commandById.set(item.id, item);
    if (item.fid && !features.has(item.fid)) features.set(item.fid, item);
  }
}
const $ = selector => document.querySelector(selector);
const frame = $('.frame');
const strip = $('.menu-strip');
const popup = $('.popup');
const dialog = $('dialog');
const output = $('.toast');
const recover = {
  id: 'title-bar', label: 'Hide title bar', svg: '▴',
  hint: '', disabled: false, fid: '',
};
const widthChoice = $('#width');
const viewChoice = innerWidth < 1440 ? 1024 : innerWidth >= 2040 ? 2040 : 1440;
let width = viewChoice;
let comparison = 'after';
let mode = 'new';
let selected = 'schedule';
let openMenu = null;
let openSub = null;
let titleHidden = false;
let returnFocus = null;
let dialogMode = '';
let toastTimer;
const prefsKey = 'solvarium.toolbar.canvas.' + (optionA ? 'a' : 'b');
const defaults = () => ({ hidden: {}, pins: [] });
let prefs = defaults();
try {
  const stored = JSON.parse(localStorage.getItem(prefsKey));
  if (stored?.hidden && Array.isArray(stored.pins)) prefs = stored;
} catch { /* Local-file storage depends on the browser. */ }

function savePrefs() {
  try { localStorage.setItem(prefsKey, JSON.stringify(prefs)); } catch { /* Session still works. */ }
}

function button(label, action, className = '', feature = 'MTC01') {
  const el = document.createElement('button');
  el.type = 'button';
  el.textContent = label;
  el.className = className;
  el.dataset.does = label;
  el.dataset.feature = feature;
  el.addEventListener('click', action);
  return el;
}

function safeText(value) {
  const el = document.createElement('span');
  el.textContent = value;
  return el.innerHTML.replaceAll('"', '&quot;');
}

function updateToast(message) {
  output.textContent = message;
  output.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { output.hidden = true; }, 3800);
}

function titleAction() {
  const next = titleHidden ? 'Show title bar' : 'Hide title bar';
  return { ...recover, label: next, svg: titleHidden ? '▾' : '▴' };
}

function run(item) {
  closeMenu();
  if (dialog.open) dialog.close();
  if (item.id === 'title-bar') {
    titleHidden = !titleHidden;
    renderFrame();
    (titleHidden ? $('.restore') : $('.find')).focus();
    return;
  }
  if (item.id === 'tools:customize') { showDialog('customize'); return; }
  if (item.id === 'f:F28') { showDialog('search'); return; }
  updateToast('Preview command · ' + item.label + (item.fid ? ' · ' + item.fid : ''));
}

function commandButton(item, label, type, featured = false) {
  const el = button(label, () => run(item), type, item.id === 'title-bar' ? 'MTC02' : 'MTC01');
  el.disabled = item.disabled;
  el.dataset.command = item.id;
  el.title = [item.label, item.hint || item.fid].filter(Boolean).join(' · ');
  el.innerHTML = (item.svg || '') + '<span class="command-label">' + safeText(label) + '</span>';
  if (type === 'menu-command') {
    el.setAttribute('role', 'menuitem');
    el.insertAdjacentHTML('afterbegin', '<span class="command-check">' + (item.checked ? '✓' : '') + '</span>');
    const hint = item.hint || item.fid;
    if (hint) el.insertAdjacentHTML('beforeend', '<span class="hint">' + safeText(hint) + '</span>');
  }
  if (featured) el.classList.add('primary');
  return el;
}

function renderMenuBar() {
  const oldScroll = strip.scrollLeft;
  strip.replaceChildren();
  for (const menu of data.menus) {
    const pair = document.createElement('span');
    pair.className = 'menu-pair';
    pair.dataset.menu = menu.id;
    pair.setAttribute('role', 'presentation');
    const label = button(menu.label, () => activate(menu.id, !optionA), 'select-menu');
    const index = menu.label.toUpperCase().indexOf(menu.accel);
    label.innerHTML = '<span>' + safeText(menu.label.slice(0, index)) + '<u>' + safeText(menu.label[index]) +
      '</u>' + safeText(menu.label.slice(index + 1)) + '</span>';
    label.dataset.select = menu.id;
    label.setAttribute('role', optionA ? 'tab' : 'menuitem');
    if (!optionA) label.setAttribute('aria-haspopup', 'menu');
    pair.append(label);
    if (optionA) {
      const dropdown = button('▾', () => activate(menu.id, true), 'show-menu');
      dropdown.setAttribute('aria-label', menu.label + ' menu');
      dropdown.setAttribute('aria-haspopup', 'menu');
      dropdown.dataset.dropdown = menu.id;
      pair.append(dropdown);
    }
    pair.addEventListener('pointerenter', event => {
      if (event.pointerType === 'mouse' && openMenu && openMenu !== menu.id) {
        openMenu = menu.id;
        openSub = null;
        paintSelection();
      }
    });
    strip.append(pair);
  }
  strip.scrollLeft = oldScroll;
}

function paintSelection(focusCommand = false) {
  for (const pair of strip.children) {
    const id = pair.dataset.menu;
    pair.classList.toggle('active', id === (openMenu || selected));
    const trigger = pair.querySelector('.select-menu');
    if (optionA) trigger.setAttribute('aria-selected', String(id === (openMenu || selected)));
    else if (id === (openMenu || selected)) trigger.setAttribute('aria-current', 'true');
    else trigger.removeAttribute('aria-current');
    (optionA ? pair.querySelector('.show-menu') : trigger).setAttribute('aria-expanded', String(id === openMenu));
  }
  renderToolbar(openMenu || selected);
  if (openMenu) renderDropdown(focusCommand);
  else popup.hidden = true;
}

function activate(id, dropdown, focusCommand = false) {
  const alreadyOpen = selected === id && openMenu === id;
  selected = id;
  openMenu = dropdown && (focusCommand || !alreadyOpen) ? id : null;
  openSub = null;
  paintSelection(focusCommand);
}

function closeMenu(focus = false) {
  if (!openMenu) return;
  const anchor = strip.querySelector('[data-menu="' + openMenu + '"] ' + (optionA ? '.show-menu' : '.select-menu'));
  openMenu = null;
  openSub = null;
  paintSelection();
  if (focus) anchor?.focus({ preventScroll: true });
}

function commandsFor(id) {
  return id === 'view' ? [...menus.get(id).items.slice(0, 10), titleAction(), ...menus.get(id).items.slice(10)] : menus.get(id).items;
}

function renderDropdown(focusCommand) {
  const anchor = strip.querySelector('[data-menu="' + openMenu + '"]');
  if (!anchor) return;
  const r = anchor.getBoundingClientRect();
  const f = frame.getBoundingClientRect();
  popup.style.left = Math.max(6, Math.min(r.left - f.left, frame.clientWidth - 306)) + 'px';
  const lowerEdge = optionA ? r.bottom : $('.tools').getBoundingClientRect().bottom;
  popup.style.top = Math.round(lowerEdge - f.top + 2) + 'px';
  popup.setAttribute('aria-label', menus.get(openMenu).label + ' commands');
  popup.replaceChildren();
  for (const item of commandsFor(openMenu)) {
    const command = commandButton(item, item.label, 'menu-command');
    if (item.separator) command.classList.add('separated');
    if (item.children?.length) {
      const submenu = document.createElement('div');
      submenu.className = 'submenu';
      submenu.setAttribute('role', 'menu');
      submenu.setAttribute('aria-label', item.label);
      command.insertAdjacentHTML('beforeend', '<span aria-hidden="true">▸</span>');
      command.setAttribute('aria-haspopup', 'menu');
      command.removeAttribute('data-command');
      command.dataset.submenu = item.id;
      const refresh = () => {
        submenu.hidden = openSub !== item.id;
        command.setAttribute('aria-expanded', String(!submenu.hidden));
      };
      command.addEventListener('click', event => {
        event.stopImmediatePropagation();
        openSub = openSub === item.id ? null : item.id;
        for (const section of popup.querySelectorAll('.submenu')) section.hidden = true;
        for (const trigger of popup.querySelectorAll('[data-submenu]')) trigger.setAttribute('aria-expanded', 'false');
        refresh();
        if (!submenu.hidden && event.detail === 0) submenu.querySelector('button:not(:disabled)')?.focus();
      }, { capture: true });
      submenu.append(...item.children.map(child => commandButton(child, child.label, 'menu-command')));
      refresh();
      popup.append(command, submenu);
    } else popup.append(command);
  }
  popup.hidden = false;
  if (focusCommand) popup.querySelector('button:not(:disabled)')?.focus({ preventScroll: true });
}

function renderToolbar(id) {
  const tools = $('.tool-scroll');
  tools.replaceChildren();
  const hidden = new Set(prefs.hidden[id] || []);
  for (const [heading, shortcuts] of data.toolbars[id]) {
    const items = shortcuts.filter(([key]) => !hidden.has(key));
    if (!items.length) continue;
    const group = document.createElement('div');
    group.className = 'tool-group';
    const title = document.createElement('strong');
    title.textContent = heading;
    const row = document.createElement('div');
    row.className = 'tool-row';
    for (const [key, label, featured] of items) {
      const item = key === 'title-bar' ? titleAction() : commandById.get(key);
      row.append(commandButton(item, key === 'title-bar' ? item.label : label, 'toolbar-command', featured));
    }
    group.append(title, row);
    tools.append(group);
  }
  if (prefs.pins.length) {
    const group = document.createElement('div');
    group.className = 'tool-group';
    const title = document.createElement('strong');
    title.textContent = 'Pinned by you';
    const row = document.createElement('div');
    row.className = 'tool-row';
    for (const id of prefs.pins) {
      const entry = features.get(id);
      if (entry) row.append(commandButton(entry, entry.label, 'toolbar-command'));
    }
    group.append(title, row);
    tools.append(group);
  }
  $('.tools').setAttribute('aria-label', menus.get(id).label + ' toolbar');
}

function drawSlice(el, image, start, height) {
  el.style.height = height + 'px';
  el.style.backgroundImage = 'url(' + image + ')';
  el.style.backgroundPosition = '0 -' + start + 'px';
}

function renderFrame() {
  const v = data.viewports[width];
  frame.style.width = width + 'px';
  frame.style.height = v.height + 'px';
  const after = comparison === 'after' && mode === 'new';
  const still = $('.still');
  still.hidden = after;
  still.src = mode === 'old' ? v.old : v.before;
  still.alt = (mode === 'old' ? 'Old UI grouped ribbon' : 'Current New UI fixed toolbar') + ' in the Riverside Depot demo';
  for (const el of frame.querySelectorAll('.after-view')) el.hidden = !after;
  popup.hidden = true;
  output.hidden = true;
  if (after) {
    const status = v.status?.top || v.height;
    const top = $('.top-slice');
    top.hidden = titleHidden;
    drawSlice(top, v.before, 0, v.nav.top);
    drawSlice($('.workspace .slice'), v.before, v.nav.bottom, status - v.nav.bottom);
    drawSlice($('.status-slice'), v.before, status, v.height - status);
    $('.restore').hidden = !titleHidden;
    paintSelection();
  }
  for (const control of document.querySelectorAll('[data-compare]')) {
    control.setAttribute('aria-pressed', String(control.dataset.compare === comparison));
  }
  for (const control of document.querySelectorAll('[data-interface]')) {
    control.setAttribute('aria-pressed', String(control.dataset.interface === mode));
  }
}

function showDialog(which) {
  returnFocus = document.activeElement;
  dialogMode = which;
  dialog.querySelector('h2').textContent = which === 'search' ? 'Search menus & F#' : 'Customize ' + menus.get(selected).label + ' toolbar';
  dialog.querySelector('input').value = '';
  dialog.querySelector('.reset').hidden = which !== 'customize';
  dialog.querySelector('input').placeholder = which === 'search' ? 'Search commands or F-numbers' : 'Find a screen to pin by name or F-number';
  renderDialogResults();
  if (!dialog.open) dialog.showModal();
  dialog.querySelector('input').focus();
}

function renderDialogResults() {
  const query = dialog.querySelector('input').value.trim().toLowerCase();
  const results = dialog.querySelector('.choices');
  const matches = item => (item.label + ' ' + item.fid + ' ' + item.hint).toLowerCase().includes(query);
  results.replaceChildren();

  if (dialogMode === 'search') {
    const items = [titleAction(), ...commandById.values()].filter(matches);
    for (const item of items.slice(0, 55)) {
      const row = document.createElement('div');
      row.append(commandButton(item, item.label, 'palette-command'));
      results.append(row);
    }
    if (!items.length) results.textContent = 'No matching menu commands.';
    return;
  }

  const heading = label => {
    const el = document.createElement('h3');
    el.textContent = label;
    results.append(el);
  };
  function choice(label, checked, action) {
    const row = document.createElement('label');
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = checked;
    input.addEventListener('change', () => { action(input.checked); savePrefs(); renderToolbar(selected); });
    row.append(input, document.createTextNode(label));
    results.append(row);
  }
  if (!query) {
    heading('Buttons on the ' + menus.get(selected).label + ' toolbar');
    for (const [, shortcuts] of data.toolbars[selected]) {
      for (const [id, label] of shortcuts) {
        choice(label, !(prefs.hidden[selected] || []).includes(id), checked => {
          const hidden = new Set(prefs.hidden[selected] || []);
          if (checked) hidden.delete(id);
          else hidden.add(id);
          prefs.hidden[selected] = [...hidden];
        });
      }
    }
  }
  heading('Pin a screen across toolbars');
  for (const item of [...features.values()].filter(matches).sort((a, b) => a.fid.localeCompare(b.fid, 'en', { numeric: true })).slice(0, 60)) {
    choice(item.fid + ' · ' + item.label, prefs.pins.includes(item.fid), checked => {
      prefs.pins = checked ? [...prefs.pins, item.fid] : prefs.pins.filter(id => id !== item.fid);
    });
  }
}

widthChoice.value = String(width);
widthChoice.addEventListener('change', () => { closeMenu(); width = Number(widthChoice.value); renderFrame(); });
for (const control of document.querySelectorAll('[data-compare]')) {
  control.addEventListener('click', () => { closeMenu(); comparison = control.dataset.compare; renderFrame(); });
}
for (const control of document.querySelectorAll('[data-interface]')) {
  control.addEventListener('click', () => { closeMenu(); mode = control.dataset.interface; renderFrame(); });
}
$('.find').addEventListener('click', () => { closeMenu(); showDialog('search'); });
$('.restore').addEventListener('click', () => run(titleAction()));
$('.gear').addEventListener('click', () => { closeMenu(); showDialog('customize'); });
dialog.querySelector('input').addEventListener('input', renderDialogResults);
dialog.querySelector('input').addEventListener('keydown', event => {
  if (dialogMode !== 'search' || !['ArrowDown', 'Enter'].includes(event.key)) return;
  event.preventDefault();
  const command = dialog.querySelector('.choices button:not(:disabled)');
  if (event.key === 'Enter') command?.click();
  else command?.focus();
});
dialog.querySelector('.reset').addEventListener('click', () => {
  prefs = defaults();
  savePrefs();
  renderToolbar(selected);
  renderDialogResults();
});
dialog.querySelector('.done').addEventListener('click', () => dialog.close());
dialog.addEventListener('close', () => {
  if (returnFocus && document.activeElement === document.body) returnFocus.focus();
});
document.addEventListener('pointerdown', event => {
  if (!popup.contains(event.target) && !strip.contains(event.target)) closeMenu();
});
document.addEventListener('keydown', event => {
  if (comparison !== 'after' || mode !== 'new' || dialog.open) return;
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    closeMenu();
    showDialog('search');
    return;
  }
  if (event.altKey && !event.shiftKey && !event.metaKey && !event.ctrlKey) {
    const menu = data.menus.find(entry => entry.accel === event.key.toUpperCase());
    if (menu) {
      event.preventDefault();
      strip.querySelector('[data-menu="' + menu.id + '"] .select-menu').scrollIntoView({ block: 'nearest', inline: 'nearest' });
      activate(menu.id, true, true);
      return;
    }
  }
  if (event.key === 'F9') { event.preventDefault(); run(commandById.get('sched:cpm')); return; }
  if (event.key === 'Escape' && openMenu) {
    event.preventDefault();
    const submenu = event.target.closest('.submenu');
    if (submenu && !submenu.hidden) {
      const trigger = submenu.previousElementSibling;
      trigger.focus();
      submenu.hidden = true;
      trigger.setAttribute('aria-expanded', 'false');
      openSub = null;
    } else closeMenu(true);
    return;
  }
  const current = event.target.closest('[data-menu]')?.dataset.menu || openMenu;
  if (!current || !(strip.contains(event.target) || popup.contains(event.target))) return;
  if (popup.contains(event.target) && event.target.dataset.submenu && event.key === 'ArrowRight') {
    event.preventDefault();
    event.target.click();
    return;
  }
  if (['ArrowLeft', 'ArrowRight'].includes(event.key)) {
    event.preventDefault();
    const position = data.menus.findIndex(group => group.id === current);
    const offset = event.key === 'ArrowLeft' ? -1 : 1;
    const next = data.menus[(position + offset + data.menus.length) % data.menus.length];
    const trigger = strip.querySelector('[data-menu="' + next.id + '"] .select-menu');
    trigger.focus();
    if (openMenu) activate(next.id, true, true);
  }
  if (['ArrowUp', 'ArrowDown'].includes(event.key)) {
    event.preventDefault();
    if (!popup.contains(event.target)) {
      activate(current, true, true);
      return;
    }
    const controls = [...(event.target.closest('.submenu') || popup).querySelectorAll(':scope > button:not(:disabled)')];
    const offset = event.key === 'ArrowUp' ? -1 : 1;
    controls[(controls.indexOf(event.target) + offset + controls.length) % controls.length]?.focus();
  }
});
renderMenuBar();
renderFrame();
