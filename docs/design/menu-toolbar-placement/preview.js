const { board, captures, commands } = JSON.parse(document.querySelector('#data').textContent);
const labels = ['File', 'Edit', 'View', 'Project', 'Schedule', 'Resources', 'Analysis', 'Reports', 'Tools', 'Help'];
const isPlacement = board === 'placement';
const frame = document.querySelector('#frame');
const initialWidth = window.innerWidth < 720 ? 390 : window.innerWidth >= 1900 ? 2040 : 1440;
const state = { width: initialWidth, ui: 'new', design: 'after', active: 'schedule', ribbon: 'schedule', open: isPlacement ? null : 'schedule', mobileMenu: false };
function choiceGroup(id, field, options) {
  document.querySelector('#' + id).innerHTML = options.map(([value, name]) =>
    `<button type="button" data-setting="${field}" data-value="${value}" aria-pressed="${state[field] === value}">${name}</button>`
  ).join('');
}

function menuMarkup(id) {
  return commands[id].menu.replace(/ style="[^"]*"/, '');
}

function splitMenu() {
  return labels.map(label => {
    const id = label.toLowerCase();
    return `<div class="oe-menu-pair" data-selected="${state.active === id}">
      <button class="oe-mbar-btn" role="menuitem" data-select="${id}" aria-current="${state.active === id}">${label}</button>
      <button class="oe-mbar-btn oe-menu-arrow" role="menuitem" data-menu="${id}" aria-label="${label} menu" aria-haspopup="menu" aria-expanded="${state.open === id}"><svg width="11" height="11" viewBox="0 0 12 12" aria-hidden="true"><path d="m3 5 3 3 3-3" stroke="currentColor" fill="none"/></svg></button>
    </div>`;
  }).join('');
}

function appMode() {
  if (state.width === 390) return state.ui;
  if (state.design === 'classic') return 'classic-' + state.ui;
  return isPlacement ? state.ui : 'sdpm-' + state.ui;
}

function showRibbon(width) {
  const { image, tabs, actions } = captures[width].ribbons[state.ribbon];
  const style = ({ left, top, width, height }) =>
    `left:${left}px;top:${top}px;width:${width}px;height:${height}px`;
  const ribbon = document.createElement('div');
  ribbon.className = 'restored-ribbon';
  ribbon.setAttribute('aria-label', 'Restored Old UI ribbon');
  const sprite = document.createElement('img');
  sprite.src = image;
  sprite.alt = 'Captured Old UI ' + state.ribbon + ' ribbon';
  ribbon.append(sprite);
  function overlay(item, tab) {
    const button = document.createElement('button');
    button.style.cssText = style(item);
    button.setAttribute('aria-label', item.label);
    button.title = item.label;
    if (tab) {
      button.dataset.ribbon = item.id;
      button.setAttribute('aria-pressed', String(state.ribbon === item.id));
    } else {
      button.dataset.action = item.label;
      button.disabled = item.disabled;
    }
    ribbon.append(button);
  }
  tabs.filter(item => captures[width].ribbons[item.id]).forEach(item => overlay(item, true));
  actions.forEach(item => overlay(item, false));
  frame.append(ribbon);
}

function render() {
  const { width, ui, design, active, open, mobileMenu } = state;
  const phone = width === 390;
  const capture = captures[width][appMode()];
  choiceGroup('design', 'design', [
    ['before', 'Before'], ['after', isPlacement ? 'Compact tools + ribbon' : 'Split toolbar'],
    ...(isPlacement ? [] : [['existing', 'Existing SDPM toolbar']]), ['classic', 'Classic Layout']
  ]);
  choiceGroup('size', 'width', [[2040, '2040 × 1000'], [1440, '1440 × 900'], [390, '390 × 844']]);
  choiceGroup('ui', 'ui', [['old', 'Old UI'], ['new', 'New UI']]);

  let rationale = 'Captured Riverside Depot workspace at 1×.';
  if (phone && !isPlacement) rationale = 'Phone keeps its menu drawer. The desktop SDPM toolbar choice applies at 1024 px and wider.';
  else if (phone && design === 'classic') rationale = 'Classic Layout is a desktop comparison. The phone keeps its own shell.';
  else if (phone && isPlacement) rationale = 'Phone keeps its current quick commands and menu drawer.';
  else if (design === 'after' && ui === 'new') rationale = isPlacement
    ? 'Calculate and Track use small icons at the far left. The Old UI ribbon below keeps its own tabs, including Report.'
    : 'Select a label for its contextual toolbar. Select its chevron for the full menu. The current SDPM toolbar remains selectable.';
  else if (ui === 'old' && design === 'after') rationale = 'Old UI uses its captured toolbar. Select New UI to review the proposal.';
  document.querySelector('#rationale').textContent = rationale;

  frame.style.cssText = `width:${width}px;height:${captures[width].height}px;--top:${capture.top || 46}px`;
  frame.innerHTML = `<img class="baseline" alt="Captured Riverside Depot demo workspace" src="${capture.src}">`;
  if (ui !== 'new' || design !== 'after') return;

  if (phone) {
    frame.insertAdjacentHTML('beforeend', `<button class="oe-mbar-find mobile-menu-trigger" data-mobile-menu aria-expanded="${mobileMenu}">☰ Menu</button>`);
    if (mobileMenu) {
      frame.insertAdjacentHTML('beforeend', '<div class="mobile-menu" aria-label="Phone commands">' +
        labels.map(label => `<details><summary>${label}</summary>${menuMarkup(label.toLowerCase())}</details>`).join('') + '</div>');
    }
    return;
  }

  if (isPlacement) {
    frame.insertAdjacentHTML('beforeend', `<img class="placement-workspace" alt="" src="${captures[width].placementBody}">`);
    showRibbon(width);
  } else {
    frame.insertAdjacentHTML('beforeend', `<img class="sdpm-workspace" alt="" src="${captures[width].expanded}">`);
  }
  frame.insertAdjacentHTML('beforeend', `<div class="oe-nav preview-nav">
    <div class="context">
      <div class="oe-mbar" role="menubar" aria-label="Desktop menus">
        <div class="oe-menu-scroll" role="presentation">${splitMenu()}</div>
        <span class="oe-mbar-spacer"></span>
        ${isPlacement
          ? '<button class="oe-mbar-find" data-action="Search menus and F-numbers">Search menus &amp; F# (Ctrl+K)</button>'
          : '<div class="mode-controls"><button class="oe-mbar-find" data-setting="design" data-value="existing">Use existing SDPM toolbar</button></div>'}
      </div>
      ${commands[active].toolbar}
    </div>
  </div>`);
  if (isPlacement && active === 'schedule') {
    const toolbar = frame.querySelector('.oe-tbar');
    toolbar.classList.add('compact-schedule');
    for (const group of toolbar.querySelectorAll('.oe-tbar-grp:not(:last-child)')) {
      group.classList.add('icon-group');
      for (const button of group.querySelectorAll('.oe-tb-btn')) {
        button.setAttribute('aria-label', button.textContent.trim());
      }
    }
  }
  if (open) {
    const anchor = frame.querySelector(`[data-menu="${open}"]`).parentElement.getBoundingClientRect();
    frame.insertAdjacentHTML('beforeend', menuMarkup(open));
    const menu = frame.querySelector(':scope > .oe-drop');
    const left = Math.min(anchor.left - frame.getBoundingClientRect().left, width - menu.offsetWidth - 6);
    menu.style.cssText = `left:${Math.max(4, left)}px;top:calc(var(--top) + 77px)`;
  }
}

function select(id, open) {
  state.active = id;
  state.open = open ? id : null;
  render();
  frame.querySelector(`[data-${open ? 'menu' : 'select'}="${id}"]`)?.focus({ preventScroll: true });
}

function showAction(action) {
  frame.querySelector('.frame-note')?.remove();
  const note = document.createElement('p');
  note.className = 'frame-note';
  note.setAttribute('role', 'status');
  note.textContent = action + ' · Command preview';
  frame.append(note);
}

document.addEventListener('click', event => {
  const button = event.target.closest('button');
  if (!button || button.disabled) return;
  const { setting, value, menu, select: id, action, ribbon } = button.dataset;
  if (setting) {
    state[setting] = setting === 'width' ? Number(value) : value;
    if (setting === 'design' && value === 'after' && !isPlacement) {
      state.active = 'schedule';
      state.open = 'schedule';
    }
    state.mobileMenu = false;
    render();
    document.querySelector(`.choices button[data-setting="${setting}"][data-value="${value}"]`)?.focus({ preventScroll: true });
  } else if (menu || id) {
    select(menu || id, Boolean(menu && state.open !== menu));
    if (menu) frame.querySelector(`[data-menu="${menu}"]`)?.focus({ preventScroll: true });
  } else if (ribbon) {
    state.ribbon = ribbon;
    render();
    frame.querySelector(`[data-ribbon="${ribbon}"]`)?.focus({ preventScroll: true });
  } else if (button.hasAttribute('data-mobile-menu')) {
    state.mobileMenu = !state.mobileMenu;
    render();
    frame.querySelector('[data-mobile-menu]')?.focus({ preventScroll: true });
  } else if (frame.contains(button)) {
    const submenuMarkup = Object.values(commands).find(entry => entry.submenus?.[button.dataset.itemKey])?.submenus[button.dataset.itemKey];
    if (submenuMarkup) {
      const expanded = button.getAttribute('aria-expanded') === 'true';
      frame.querySelector('.oe-drop-sub')?.remove();
      frame.querySelector('[aria-haspopup="menu"][data-item-key][aria-expanded="true"]')?.setAttribute('aria-expanded', 'false');
      if (!expanded) {
        button.setAttribute('aria-expanded', 'true');
        button.insertAdjacentHTML('afterend', submenuMarkup.replace(/ style="[^"]*"/, ''));
      }
      return;
    }
    showAction(action || button.querySelector('.oe-drop-lbl')?.textContent || button.textContent.trim());
  }
});

function tooltip(event) {
  frame.querySelector('.tool-tooltip')?.remove();
  const button = event.target.closest('.icon-group .oe-tb-btn');
  if (!button || !['focusin', 'mouseover'].includes(event.type)) return;
  const note = document.createElement('span');
  const anchor = button.getBoundingClientRect();
  const bounds = frame.getBoundingClientRect();
  note.className = 'tool-tooltip';
  note.textContent = button.getAttribute('aria-label');
  note.style.cssText = `left:${anchor.left - bounds.left}px;top:${anchor.bottom - bounds.top + 4}px`;
  frame.append(note);
}
for (const type of ['focusin', 'focusout', 'mouseover', 'mouseout']) {
  frame.addEventListener(type, tooltip);
}

document.addEventListener('keydown', event => {
  if (event.key === 'Escape') {
    const previous = state.open;
    const fromPhone = state.mobileMenu;
    state.open = null;
    state.mobileMenu = false;
    render();
    if (previous) frame.querySelector(`[data-menu="${previous}"]`)?.focus({ preventScroll: true });
    if (fromPhone) frame.querySelector('[data-mobile-menu]')?.focus({ preventScroll: true });
  }
  const current = event.target.closest('[data-select],[data-menu]');
  if (!current) return;
  const id = current.dataset.select || current.dataset.menu;
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    select(id, true);
    frame.querySelector('.oe-drop-item:not(:disabled)')?.focus({ preventScroll: true });
  }
  if (['ArrowLeft', 'ArrowRight'].includes(event.key)) {
    event.preventDefault();
    const i = labels.findIndex(label => label.toLowerCase() === id);
    const offset = event.key === 'ArrowLeft' ? -1 : 1;
    const next = labels[(i + labels.length + offset) % labels.length].toLowerCase();
    select(next, Boolean(state.open));
  }
});
render();
