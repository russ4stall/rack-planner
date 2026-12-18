// Studio Rack Planner UI. Sign-in, storage and themes come from Bunsen through
// session.js, storage.js and theme.js; nothing here calls `bunsen` directly.

import { startSession, signIn, signOut, currentUser } from './session.js';
import {
  listLayouts, loadLayout, createLayout, saveLayout, deleteLayout,
  shareLayout, unshareLayout, layoutShares, errorKind,
  readLegacyLayout, clearLegacyLayout,
} from './storage.js';
import { themeOptions, themeChoice, setTheme, onThemeChange } from './theme.js';

const TYPES = {
  preamp:    { label: 'Preamp' },
  dynamics:  { label: 'Compressor' },
  eq:        { label: 'EQ' },
  fx:        { label: 'Reverb / FX' },
  synth:     { label: 'Synth' },
  mixer:     { label: 'Mixer / Summing' },
  interface: { label: 'Interface / AD-DA' },
  utility:   { label: 'Power / Patchbay' },
  other:     { label: 'Other' },
  blank:     { label: 'Blank panel' },
};
const SAVE_DELAY = 800;
const $ = (s, r = document) => r.querySelector(s);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const uid = p => p + Math.random().toString(36).slice(2, 9);

function example() {
  const u = {}, add = (id, name, h, type) => (u[id] = { name, u: h, type }, id);
  return {
    example: true,
    units: u,
    racks: [
      { id: 'r1', name: 'Desk rack left', size: 12, items: [
        add('a', 'Twin tube mic pre', 2, 'preamp'),
        add('b', 'FET limiter', 1, 'dynamics'),
        add('c', 'FET limiter', 1, 'dynamics'),
        add('d', 'Passive program EQ', 3, 'eq'),
        add('e', 'Blank', 1, 'blank'),
        add('f', 'Stereo bus compressor', 2, 'dynamics'),
      ] },
      { id: 'r2', name: 'Desk rack right', size: 8, items: [
        add('g', '16-ch summing mixer', 2, 'mixer'),
        add('h', 'Digital plate reverb', 1, 'fx'),
        add('i', 'AD/DA converter', 1, 'interface'),
        add('j', 'Power conditioner', 1, 'utility'),
      ] },
      { id: 'r3', name: 'Synth tower', size: 10, items: [
        add('k', 'Polysynth module', 4, 'synth'),
        add('l', '48-point patchbay', 1, 'utility'),
      ] },
    ],
    pool: [
      add('m', 'Opto leveler', 2, 'dynamics'),
      add('n', 'Tape delay', 3, 'fx'),
      add('o', 'Channel strip', 1, 'preamp'),
      add('p', 'Rack drawer', 2, 'other'),
    ],
  };
}
function empty() {
  return { example: false, units: {}, pool: [], racks: [{ id: uid('r'), name: 'Rack 1', size: 12, items: [] }] };
}
function valid(s) {
  return s && typeof s === 'object' && s.units && typeof s.units === 'object' && Array.isArray(s.pool) && Array.isArray(s.racks)
    && s.racks.every(r => r && r.id && Array.isArray(r.items) && r.size > 0);
}

/* ---------- app state ---------- */
let layouts = [];      // [{ id, role, updatedAt, layout }] from storage, for the layout picker
let current = null;    // { id, role, name }: the open layout
let state = null;      // the open layout's racks, pool and units (what the UI edits)
let readOnly = false;
const hist = [];

/* ---------- saving ---------- */
// A debounced autosave. Saves to one layout are queued by the SDK, so they never overlap.
const save = { timer: null, dirty: false, inFlight: 0, blocked: null, error: null };

function layoutData() {
  return { name: current.name, example: !!state.example, units: state.units, pool: state.pool, racks: state.racks };
}
function scheduleSave() {
  if (readOnly || !current) return;
  save.dirty = true;
  if (save.blocked) return showSaveStatus();
  clearTimeout(save.timer);
  save.timer = setTimeout(flushSave, SAVE_DELAY);
  showSaveStatus();
}
async function flushSave() {
  clearTimeout(save.timer); save.timer = null;
  if (!save.dirty || save.blocked || readOnly || !current) return;
  const id = current.id, data = layoutData();
  save.dirty = false; save.error = null; save.inFlight++;
  showSaveStatus();
  try {
    const saved = await saveLayout(id, data);
    const entry = layouts.find(l => l.id === id);
    if (entry) Object.assign(entry, { updatedAt: saved.updatedAt, layout: saved.layout });
  } catch (err) {
    save.dirty = true; // the layout on screen is not saved
    const kind = errorKind(err);
    if (kind === 'conflict') save.blocked = 'conflict';
    else if (kind === 'auth') { save.blocked = 'auth'; $('#session-note').hidden = false; }
    else save.error = kind === 'too-large' ? 'too-large' : 'other';
    if (kind === 'other') console.error('[rack-planner] save failed', err);
  } finally {
    save.inFlight--;
    showSaveStatus();
  }
}
function showSaveStatus() {
  const el = $('#save-status');
  let st, text, retry = false;
  if (readOnly) { st = 'readonly'; text = 'View only'; }
  else if (save.blocked === 'conflict') { st = 'failed'; text = 'Not saved: someone else changed this layout. Reload to get their version.'; }
  else if (save.blocked === 'auth') { st = 'failed'; text = 'Not saved: signed out'; }
  else if (save.error === 'too-large') { st = 'failed'; text = 'Not saved: this layout is over the 1 MB limit'; }
  else if (save.error) { st = 'failed'; text = 'Not saved'; retry = true; }
  else if (save.inFlight || save.timer) { st = 'saving'; text = 'Saving…'; }
  else if (save.dirty) { st = 'failed'; text = 'Not saved'; retry = true; }
  else { st = 'saved'; text = 'Saved'; }
  el.dataset.state = st;
  el.innerHTML = `<span>${esc(text)}</span>${retry ? '<button type="button" id="btn-retry">Try again</button>' : ''}`;
  if (retry) $('#btn-retry', el).onclick = () => { save.error = null; flushSave(); };
}
// After a conflict the user has already chosen (in the SDK's dialog) whether to reload, so don't ask again.
const unsaved = () => !readOnly && save.blocked !== 'conflict' && (save.dirty || save.inFlight > 0);
window.addEventListener('beforeunload', e => { if (unsaved()) { e.preventDefault(); e.returnValue = ''; } });

/* ---------- history ---------- */
function commit(fn) {
  if (readOnly) return;
  hist.push(JSON.stringify(state)); if (hist.length > 80) hist.shift();
  fn(); scheduleSave(); render();
}
function undo() { if (readOnly || !hist.length) return; state = JSON.parse(hist.pop()); scheduleSave(); render(); }

/* ---------- helpers ---------- */
const rackById = id => state.racks.find(r => r.id === id);
const used = (rack, exceptId) => rack.items.reduce((t, id) => t + (id === exceptId ? 0 : (state.units[id]?.u || 0)), 0);
const listFor = key => key === 'pool' ? state.pool : rackById(key).items;
function locate(id) {
  if (state.pool.includes(id)) return 'pool';
  const r = state.racks.find(r => r.items.includes(id)); return r ? r.id : null;
}
function detach(id) {
  state.pool = state.pool.filter(x => x !== id);
  state.racks.forEach(r => r.items = r.items.filter(x => x !== id));
}
// Sizes are set through the CSSOM: the CSP blocks inline style attributes in markup.
function applySizes(root) {
  root.querySelectorAll('[data-units]').forEach(el => el.style.setProperty('--units', el.dataset.units));
  root.querySelectorAll('[data-pct]').forEach(el => el.style.setProperty('--pct', el.dataset.pct));
}

/* ---------- render ---------- */
function unitHTML(id) {
  const u = state.units[id]; if (!u) return '';
  const type = TYPES[u.type] ? u.type : 'other', t = TYPES[type];
  const knobs = u.u >= 2 && type !== 'blank' ? `<span class="knobs" aria-hidden="true">${'<i></i>'.repeat(Math.min(4, u.u))}</span>` : '';
  const action = readOnly ? '' : ' Press Enter to edit.';
  return `<div class="unit ${u.u === 1 ? 'u1' : ''} t-${type}" data-id="${esc(id)}" data-units="${Number(u.u) || 1}" tabindex="0" ${readOnly ? '' : 'role="button"'}
    aria-label="${esc(u.name)}, ${u.u}U ${esc(t.label)}.${action}">
    <div class="face-main"><span class="uname">${esc(u.name)}</span><span class="utype">${esc(t.label)}</span></div>
    <div class="face-right">${knobs}<span class="led" aria-hidden="true"></span><span class="ucount">${u.u}U</span></div>
  </div>`;
}

function render() {
  document.body.classList.toggle('read-only', readOnly);
  const pool = $('#pool');
  pool.innerHTML = state.pool.map(unitHTML).join('');
  applySizes(pool);
  const poolU = state.pool.reduce((t, id) => t + (state.units[id]?.u || 0), 0);
  $('#pool-sub').textContent = state.pool.length ? `${state.pool.length} unit${state.pool.length > 1 ? 's' : ''} · ${poolU}U` : '';

  const racks = $('#racks');
  racks.innerHTML = state.racks.map(r => {
    const use = used(r), free = r.size - use;
    const nums = Array.from({ length: r.size }, (_, i) => `<li>${i + 1}</li>`).join('');
    return `<article class="rack" data-rack="${esc(r.id)}">
      <div class="rack-head">
        <div><h2>${esc(r.name)}</h2><span class="sub">${use}U of ${r.size}U used · ${free}U free</span></div>
        ${readOnly ? '' : `<button type="button" data-edit-rack="${esc(r.id)}">Edit rack</button>`}
      </div>
      <div class="meter ${free === 0 ? 'full' : ''}"><span data-pct="${Math.min(100, use / r.size * 100)}"></span></div>
      <div class="frame">
        <ol class="unums" aria-hidden="true">${nums}</ol>
        <div class="rail"></div>
        <div class="bay" data-drop="${esc(r.id)}" data-units="${r.size}">${r.items.map(unitHTML).join('')}</div>
        <div class="rail"></div>
      </div>
    </article>`;
  }).join('');
  applySizes(racks);

  const totalSize = state.racks.reduce((t, r) => t + r.size, 0);
  const totalUsed = state.racks.reduce((t, r) => t + used(r), 0);
  $('#summary').textContent = `${state.racks.length} rack${state.racks.length === 1 ? '' : 's'} · ${totalUsed}U of ${totalSize}U filled · ${state.pool.length} unracked`;
  $('#btn-undo').disabled = readOnly || !hist.length;
  for (const b of ['#btn-add-gear', '#btn-add-rack', '#btn-clear']) $(b).hidden = readOnly;
  $('#btn-undo').hidden = readOnly;
  $('#drag-hint').hidden = readOnly;
  $('#example-note').hidden = readOnly || !state.example;
  $('#readonly-note').hidden = !readOnly;
}

function renderLayoutBar() {
  const sel = $('#layout-select');
  sel.innerHTML = layouts.map(l => {
    const shared = l.role === 'owner' ? '' : ` (shared, ${l.role === 'view' ? 'view only' : 'can edit'})`;
    return `<option value="${esc(l.id)}" ${current && l.id === current.id ? 'selected' : ''}>${esc(l.layout.name || 'Untitled layout')}${esc(shared)}</option>`;
  }).join('');
  const role = current?.role;
  const badge = $('#layout-role');
  badge.hidden = !role || role === 'owner';
  badge.textContent = role === 'view' ? 'Shared with you · view only' : 'Shared with you · can edit';
  $('#btn-share').hidden = role !== 'owner';
  $('#btn-delete-layout').hidden = role !== 'owner';
  $('#btn-rename').hidden = !role || role === 'view';
  showSaveStatus();
}

/* ---------- opening layouts ---------- */
function openLayout(entry) {
  current = { id: entry.id, role: entry.role, name: entry.layout.name || 'Untitled layout' };
  const data = entry.layout;
  state = valid(data)
    ? { example: !!data.example, units: data.units, pool: data.pool, racks: data.racks }
    : empty(); // unreadable data: show an empty rack rather than fail (it is only saved if edited)
  readOnly = entry.role === 'view';
  hist.length = 0;
  Object.assign(save, { dirty: false, blocked: null, error: null });
  renderLayoutBar();
  render();
}

async function switchLayout(id) {
  if (current && id === current.id) return;
  if (save.blocked === 'conflict' || (save.dirty && save.error)) {
    if (!window.confirm('Changes to this layout are not saved. Switch anyway and lose them?')) { renderLayoutBar(); return; }
  } else {
    await flushSave();
  }
  try {
    const entry = await loadLayout(id);
    const i = layouts.findIndex(l => l.id === id);
    if (i >= 0) layouts[i] = entry;
    openLayout(entry);
  } catch (err) {
    handleLoadError(err);
    renderLayoutBar();
  }
}

function handleLoadError(err) {
  if (errorKind(err) === 'auth') { $('#session-note').hidden = false; return; }
  console.error('[rack-planner] load failed', err);
  const el = $('#save-status');
  el.dataset.state = 'failed';
  el.textContent = "Couldn't open that layout. Check your connection and try again.";
}

async function newLayout(name) {
  await flushSave();
  try {
    const entry = await createLayout({ ...empty(), name });
    layouts.unshift(entry);
    openLayout(entry);
  } catch (err) { handleLoadError(err); }
}

/* ---------- drag and drop (pointer events: mouse, pen and touch) ---------- */
let drag = null;
document.addEventListener('pointerdown', e => {
  if (readOnly || !state) return;
  const el = e.target.closest('.unit');
  if (!el || e.button !== 0 || el.classList.contains('ghost')) return;
  const r = el.getBoundingClientRect();
  drag = { id: el.dataset.id, el, sx: e.clientX, sy: e.clientY, ox: e.clientX - r.left, oy: e.clientY - r.top, w: r.width, h: r.height, started: false };
});
window.addEventListener('pointermove', e => {
  if (!drag) return;
  if (!drag.started) {
    if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) < 5) return;
    startDrag();
  }
  e.preventDefault();
  moveDrag(e.clientX, e.clientY);
}, { passive: false });
window.addEventListener('pointerup', () => {
  if (!drag) return;
  const d = drag;
  if (d.started) endDrag(true); else { drag = null; openUnitDialog(d.id); }
});
window.addEventListener('pointercancel', () => { if (drag?.started) endDrag(false); drag = null; });

function startDrag() {
  drag.started = true;
  const ghost = drag.el.cloneNode(true);
  ghost.classList.add('ghost'); ghost.removeAttribute('tabindex');
  ghost.style.width = drag.w + 'px'; ghost.style.height = drag.h + 'px';
  document.body.appendChild(ghost);
  const ph = document.createElement('div');
  ph.className = 'placeholder'; ph.style.height = drag.h + 'px';
  drag.el.parentNode.insertBefore(ph, drag.el);
  drag.el.classList.add('src');
  const note = document.createElement('div'); note.className = 'ghost-note'; note.hidden = true;
  document.body.appendChild(note);
  Object.assign(drag, { ghost, ph, note });
  document.body.classList.add('is-dragging');
}

function moveDrag(x, y) {
  const { ghost, ph, note } = drag;
  ghost.style.transform = `translate(${x - drag.ox}px, ${y - drag.oy}px) rotate(-.6deg)`;
  document.querySelectorAll('.reject').forEach(n => n.classList.remove('reject'));
  note.hidden = true;

  // auto-scroll near viewport edges
  const edge = 50;
  if (y < edge) window.scrollBy(0, -12); else if (y > innerHeight - edge) window.scrollBy(0, 12);

  const under = document.elementFromPoint(x, y);
  const cont = under && under.closest('[data-drop]');
  if (!cont) { ph.remove(); return; }
  const key = cont.dataset.drop;
  if (key !== 'pool') {
    const rack = rackById(key), need = state.units[drag.id].u, free = rack.size - used(rack, drag.id);
    if (need > free) {
      ph.remove(); cont.classList.add('reject');
      note.textContent = `Won't fit: needs ${need}U, ${free}U free`;
      note.hidden = false;
      note.style.left = Math.min(x + 14, innerWidth - note.offsetWidth - 8) + 'px';
      note.style.top = (y + 18) + 'px';
      return;
    }
  }
  const kids = [...cont.children].filter(k => k.classList.contains('unit') && !k.classList.contains('src'));
  let before = null;
  for (const k of kids) { const r = k.getBoundingClientRect(); if (y < r.top + r.height / 2) { before = k; break; } }
  let next = ph.nextElementSibling; while (next && next.classList.contains('src')) next = next.nextElementSibling;
  if (ph.parentNode !== cont || next !== before) cont.insertBefore(ph, before);
}

function endDrag(apply) {
  const { ph, ghost, note, id } = drag;
  const cont = ph.parentNode;
  let idx = 0;
  if (apply && cont) {
    for (const c of cont.children) { if (c === ph) break; if (c.classList.contains('unit') && !c.classList.contains('src')) idx++; }
  }
  ghost.remove(); note.remove(); ph.remove();
  document.querySelectorAll('.reject').forEach(n => n.classList.remove('reject'));
  document.body.classList.remove('is-dragging');
  drag = null;
  if (apply && cont) {
    const key = cont.dataset.drop;
    const from = locate(id), fromIdx = listFor(from).indexOf(id);
    if (from === key && fromIdx === idx) { render(); return; }
    commit(() => { detach(id); listFor(key).splice(idx, 0, id); });
    requestAnimationFrame(() => document.querySelector(`.unit[data-id="${CSS.escape(id)}"]`)?.focus({ preventScroll: true }));
  } else render();
}

/* keyboard: Enter edits, Alt+Up/Down moves */
document.addEventListener('keydown', e => {
  if (!state || readOnly) return;
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z' && !$('.overlay') && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName)) { e.preventDefault(); undo(); return; }
  const el = e.target.closest?.('.unit'); if (!el || el.classList.contains('ghost')) return;
  const id = el.dataset.id;
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openUnitDialog(id); }
  if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
    e.preventDefault();
    const list = listFor(locate(id)), i = list.indexOf(id), j = i + (e.key === 'ArrowUp' ? -1 : 1);
    if (j < 0 || j >= list.length) return;
    commit(() => { list.splice(i, 1); list.splice(j, 0, id); });
    document.querySelector(`.unit[data-id="${CSS.escape(id)}"]`)?.focus();
  }
});

/* ---------- dialogs ---------- */
let lastFocus = null, onDialogClose = null;
function openDialog(html, wide) {
  closeDialog();
  lastFocus = document.activeElement;
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.innerHTML = `<div class="dialog ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">${html}</div>`;
  ov.addEventListener('pointerdown', e => { if (e.target === ov) closeDialog(); });
  document.body.appendChild(ov);
  setTimeout(() => ov.querySelector('input:checked, input, select, textarea, button')?.focus(), 0);
  return ov.firstElementChild;
}
function closeDialog() {
  const ov = $('.overlay'); if (!ov) return;
  ov.remove(); onDialogClose?.(); onDialogClose = null;
  lastFocus?.focus?.({ preventScroll: true });
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && $('.overlay')) closeDialog(); });

function armDelete(btn, label, onConfirm) {
  btn.addEventListener('click', () => {
    if (btn.classList.contains('armed')) return onConfirm();
    btn.classList.add('armed'); btn.textContent = label;
    setTimeout(() => { if (btn.isConnected) { btn.classList.remove('armed'); btn.textContent = btn.dataset.orig; } }, 4000);
  });
  btn.dataset.orig = btn.textContent;
}
function stepper(dlg, sel, min, max) {
  const inp = $(sel, dlg);
  dlg.querySelectorAll(`[data-step="${sel}"]`).forEach(b => b.addEventListener('click', () => {
    const v = Math.max(min, Math.min(max, (parseInt(inp.value, 10) || min) + Number(b.dataset.d)));
    inp.value = v; inp.dispatchEvent(new Event('input'));
  }));
}
const stepHTML = (id, val, min, max) => `<div class="stepper">
    <button type="button" data-step="#${id}" data-d="-1" aria-label="Decrease">−</button>
    <input id="${id}" type="number" inputmode="numeric" min="${min}" max="${max}" value="${val}">
    <button type="button" data-step="#${id}" data-d="1" aria-label="Increase">+</button></div>`;

function openUnitDialog(id) {
  if (readOnly) return;
  const isNew = !id;
  const u = isNew ? { name: '', u: 1, type: 'dynamics' } : state.units[id];
  const loc = isNew ? 'pool' : locate(id);
  const typeOpts = Object.entries(TYPES).map(([k, t]) => `<option value="${k}" ${k === u.type ? 'selected' : ''}>${esc(t.label)}</option>`).join('');
  const locOpts = `<option value="pool">Unracked</option>` + state.racks.map(r =>
    `<option value="${esc(r.id)}" ${r.id === loc ? 'selected' : ''}>${esc(r.name)} (${r.size - used(r, id)}U free)</option>`).join('');
  const dlg = openDialog(`
    <h3>${isNew ? 'Add gear' : 'Edit gear'}</h3>
    <form id="unit-form" class="form">
      <div class="field"><label for="f-name">Name</label>
        <input id="f-name" type="text" maxlength="60" placeholder="e.g. Stereo bus compressor" value="${esc(u.name)}"></div>
      <div class="row2">
        <div class="field"><label for="f-u">Height (rack units)</label>${stepHTML('f-u', u.u, 1, 16)}</div>
        <div class="field"><label for="f-type">Type</label><select id="f-type">${typeOpts}</select></div>
      </div>
      <div class="field"><label for="f-loc">Location</label><select id="f-loc">${locOpts}</select></div>
      <p class="err" id="f-err" role="alert"></p>
      <div class="actions">
        ${isNew ? '' : '<button type="button" class="danger" id="f-del">Delete</button><button type="button" id="f-dup">Duplicate</button>'}
        <span class="spacer"></span>
        <button type="button" id="f-cancel">Cancel</button>
        <button type="submit" class="primary">${isNew ? 'Add gear' : 'Save'}</button>
      </div>
    </form>`);
  stepper(dlg, '#f-u', 1, 16);
  $('#f-cancel', dlg).onclick = closeDialog;
  if (!isNew) {
    armDelete($('#f-del', dlg), 'Click again to delete', () => {
      closeDialog(); commit(() => { detach(id); delete state.units[id]; });
    });
    $('#f-dup', dlg).onclick = () => {
      const nid = uid('u');
      closeDialog();
      commit(() => { state.units[nid] = { ...state.units[id] }; state.pool.push(nid); });
    };
  }
  $('#unit-form', dlg).addEventListener('submit', e => {
    e.preventDefault();
    const name = $('#f-name', dlg).value.trim() || 'Untitled unit';
    const h = Math.max(1, Math.min(16, parseInt($('#f-u', dlg).value, 10) || 1));
    const type = $('#f-type', dlg).value;
    const dest = $('#f-loc', dlg).value;
    if (dest !== 'pool') {
      const rack = rackById(dest), free = rack.size - used(rack, id);
      if (h > free) {
        $('#f-err', dlg).textContent = `${rack.name} has ${free}U free and this unit needs ${h}U. Pick another location or make room first.`;
        return;
      }
    }
    closeDialog();
    commit(() => {
      const nid = id || uid('u');
      state.units[nid] = { name, u: h, type };
      if (isNew || dest !== loc) { detach(nid); listFor(dest).push(nid); }
    });
  });
}

function openRackDialog(id) {
  if (readOnly) return;
  const isNew = !id;
  const r = isNew ? { name: `Rack ${state.racks.length + 1}`, size: 12, items: [] } : rackById(id);
  const inUse = isNew ? 0 : used(r);
  const dlg = openDialog(`
    <h3>${isNew ? 'Add rack' : 'Edit rack'}</h3>
    <form id="rack-form" class="form">
      <div class="field"><label for="r-name">Name</label>
        <input id="r-name" type="text" maxlength="40" value="${esc(r.name)}"></div>
      <div class="field"><label for="r-size">Size (rack units)</label>${stepHTML('r-size', r.size, 1, 48)}
        ${inUse ? `<span class="sub">${inUse}U is filled, so it can't be smaller than ${inUse}U.</span>` : ''}</div>
      ${isNew ? '' : `<div class="field"><span class="flabel">Position</span><div class="actions start">
        <button type="button" id="r-left">Move earlier</button><button type="button" id="r-right">Move later</button></div></div>`}
      <p class="err" id="r-err" role="alert"></p>
      <div class="actions">
        ${isNew ? '' : '<button type="button" class="danger" id="r-del">Delete rack</button>'}
        <span class="spacer"></span>
        <button type="button" id="r-cancel">Cancel</button>
        <button type="submit" class="primary">${isNew ? 'Add rack' : 'Save'}</button>
      </div>
    </form>`);
  stepper(dlg, '#r-size', 1, 48);
  $('#r-cancel', dlg).onclick = closeDialog;
  if (!isNew) {
    armDelete($('#r-del', dlg), r.items.length ? 'Delete? Gear goes to Unracked' : 'Click again to delete', () => {
      closeDialog();
      commit(() => { state.pool.push(...r.items); state.racks = state.racks.filter(x => x.id !== id); });
    });
    const shift = d => {
      const i = state.racks.indexOf(r), j = i + d;
      if (j < 0 || j >= state.racks.length) return;
      commit(() => { state.racks.splice(i, 1); state.racks.splice(j, 0, r); });
    };
    $('#r-left', dlg).onclick = () => shift(-1);
    $('#r-right', dlg).onclick = () => shift(1);
  }
  $('#rack-form', dlg).addEventListener('submit', e => {
    e.preventDefault();
    const name = $('#r-name', dlg).value.trim() || 'Untitled rack';
    const size = Math.max(1, Math.min(48, parseInt($('#r-size', dlg).value, 10) || 1));
    if (size < inUse) {
      $('#r-err', dlg).textContent = `${inUse}U of gear is in this rack. Move some out before shrinking it below ${inUse}U.`;
      return;
    }
    closeDialog();
    commit(() => {
      if (isNew) state.racks.push({ id: uid('r'), name, size, items: [] });
      else { r.name = name; r.size = size; }
    });
  });
}

function openIODialog() {
  const json = JSON.stringify({ racks: state.racks, pool: state.pool, units: state.units }, null, 2);
  const dlg = openDialog(`
    <h3>Export / import layout</h3>
    <p class="hint big">${readOnly
      ? 'To keep a copy of this layout, copy this text into a file.'
      : 'Your layout saves automatically to your Bunsen account. To keep a backup file, copy this text. To replace this layout, paste a saved layout here or open a .json file, then choose Load.'}</p>
    <div class="field"><label for="io-text">Layout data (JSON)</label><textarea id="io-text" spellcheck="false" ${readOnly ? 'readonly' : ''}>${esc(json)}</textarea></div>
    <p class="err" id="io-err" role="alert"></p>
    <div class="actions">
      ${readOnly ? '' : '<label class="btn" for="io-file">Open .json file…<input id="io-file" type="file" accept=".json,application/json,text/plain" hidden></label>'}
      <span class="spacer"></span>
      <button type="button" id="io-copy">Copy</button>
      <button type="button" id="io-close">Close</button>
      ${readOnly ? '' : '<button type="button" class="primary" id="io-load">Load</button>'}
    </div>`, true);
  const ta = $('#io-text', dlg), err = $('#io-err', dlg);
  $('#io-close', dlg).onclick = closeDialog;
  $('#io-copy', dlg).onclick = e => {
    const b = e.currentTarget;
    const ok = () => { b.textContent = 'Copied'; setTimeout(() => b.isConnected && (b.textContent = 'Copy'), 1600); };
    const fallback = () => { ta.focus(); ta.select(); b.textContent = 'Selected, press Ctrl+C'; };
    try { navigator.clipboard.writeText(ta.value).then(ok, fallback); } catch { fallback(); }
  };
  if (readOnly) return;
  $('#io-file', dlg).onchange = e => {
    const f = e.target.files[0]; if (!f) return;
    const rd = new FileReader(); rd.onload = () => { ta.value = rd.result; err.textContent = 'File loaded. Choose Load to apply it.'; }; rd.readAsText(f);
  };
  $('#io-load', dlg).onclick = () => {
    let d;
    try { d = JSON.parse(ta.value); } catch { err.textContent = "That text isn't valid JSON. Paste a layout copied from this planner."; return; }
    if (!valid(d)) { err.textContent = "That JSON doesn't look like a rack layout. It needs racks, pool and units."; return; }
    closeDialog();
    commit(() => { state = { example: false, units: d.units, pool: d.pool, racks: d.racks }; });
  };
}

function openNameDialog({ title, value, submit, onSubmit }) {
  const dlg = openDialog(`
    <h3>${esc(title)}</h3>
    <form id="name-form" class="form">
      <div class="field"><label for="n-name">Layout name</label>
        <input id="n-name" type="text" maxlength="60" value="${esc(value)}"></div>
      <div class="actions">
        <span class="spacer"></span>
        <button type="button" id="n-cancel">Cancel</button>
        <button type="submit" class="primary">${esc(submit)}</button>
      </div>
    </form>`);
  $('#n-cancel', dlg).onclick = closeDialog;
  $('#name-form', dlg).addEventListener('submit', e => {
    e.preventDefault();
    const name = $('#n-name', dlg).value.trim() || 'Untitled layout';
    closeDialog();
    onSubmit(name);
  });
}

function openShareDialog() {
  if (current?.role !== 'owner') return;
  const id = current.id;
  const dlg = openDialog(`
    <h3>Share “${esc(current.name)}”</h3>
    <p class="hint big">People you share with need a Bunsen account with this email address. They'll find the layout in their layout list.</p>
    <form id="share-form" class="row-share">
      <div class="field"><label for="s-email">Email</label><input id="s-email" type="email" required autocomplete="off" placeholder="name@example.com"></div>
      <div class="field"><label for="s-role">Access</label><select id="s-role"><option value="view">Can view</option><option value="edit">Can edit</option></select></div>
      <button type="submit" class="primary">Share</button>
    </form>
    <p class="err" id="s-err" role="alert"></p>
    <div class="field"><span class="flabel">Shared with</span><ul class="shares" id="s-list"><li class="empty">Loading…</li></ul></div>
    <div class="actions"><button type="button" id="s-close">Done</button></div>`);
  const err = $('#s-err', dlg), list = $('#s-list', dlg);
  const fail = (e, what) => {
    if (errorKind(e) === 'auth') { $('#session-note').hidden = false; err.textContent = 'You were signed out. Sign in again to share.'; return; }
    err.textContent = e?.status === 400 ? "That doesn't look like a valid email address." : `Couldn't ${what}. Try again.`;
  };
  const show = shares => {
    list.innerHTML = shares.length ? shares.map(s => `<li><span class="who">${esc(s.email)}</span>
      <span class="badge">${s.role === 'edit' ? 'Can edit' : 'Can view'}</span>
      <button type="button" data-unshare="${esc(s.email)}">Remove</button></li>`).join('')
      : '<li class="empty">Only you can see this layout.</li>';
  };
  const refresh = () => layoutShares(id).then(show, e => { list.innerHTML = ''; fail(e, 'load who this is shared with'); });
  refresh();
  $('#s-close', dlg).onclick = closeDialog;
  $('#share-form', dlg).addEventListener('submit', async e => {
    e.preventDefault();
    const email = $('#s-email', dlg).value.trim(), role = $('#s-role', dlg).value;
    if (!email) return;
    err.textContent = '';
    try { await shareLayout(id, email, role); $('#s-email', dlg).value = ''; refresh(); }
    catch (x) { fail(x, 'share this layout'); }
  });
  list.addEventListener('click', async e => {
    const b = e.target.closest('[data-unshare]'); if (!b) return;
    b.disabled = true; err.textContent = '';
    try { await unshareLayout(id, b.dataset.unshare); refresh(); }
    catch (x) { b.disabled = false; fail(x, 'remove that person'); }
  });
}

function openThemeDialog() {
  const opts = themeOptions();
  const dlg = openDialog(`
    <h3>Theme</h3>
    <p class="hint big">Your theme applies to every Bunsen app.</p>
    <fieldset class="themes" aria-label="Theme">
      ${opts.map(o => `<label class="theme-opt">
        <input type="radio" name="theme" value="${esc(o.id)}">
        <span class="tname">${esc(o.label)} <span class="sub">${esc(o.hint)}</span></span>
        <span class="swatch" aria-hidden="true">${o.preview.map(c => `<i data-sw="${esc(c)}"></i>`).join('')}</span>
      </label>`).join('')}
    </fieldset>
    <div class="actions"><button type="button" id="t-close">Done</button></div>`);
  dlg.querySelectorAll('[data-sw]').forEach(i => i.style.setProperty('--sw', i.dataset.sw));
  const sync = () => dlg.querySelectorAll('input[name="theme"]').forEach(r => { r.checked = r.value === themeChoice(); });
  sync();
  dlg.addEventListener('change', e => { if (e.target.name === 'theme') setTheme(e.target.value); });
  const off = onThemeChange(sync);
  onDialogClose = off;
  $('#t-close', dlg).onclick = closeDialog;
}

/* ---------- wiring ---------- */
function wire() {
  $('#btn-add-gear').onclick = () => openUnitDialog(null);
  $('#btn-add-rack').onclick = () => openRackDialog(null);
  $('#btn-undo').onclick = undo;
  $('#btn-io').onclick = openIODialog;
  armDelete($('#btn-clear'), 'Click again to clear', () => {
    commit(() => { state = empty(); });
    const b = $('#btn-clear'); b.classList.remove('armed'); b.textContent = b.dataset.orig;
  });
  $('#btn-start-fresh').onclick = () => commit(() => { state = empty(); });
  $('#btn-keep').onclick = () => commit(() => { state.example = false; });
  $('#racks').addEventListener('click', e => {
    const b = e.target.closest('[data-edit-rack]'); if (b) openRackDialog(b.dataset.editRack);
  });

  $('#layout-select').onchange = e => switchLayout(e.target.value);
  $('#btn-new-layout').onclick = () => openNameDialog({
    title: 'New layout', value: `Layout ${layouts.filter(l => l.role === 'owner').length + 1}`, submit: 'Create', onSubmit: newLayout,
  });
  $('#btn-rename').onclick = () => openNameDialog({
    title: 'Rename layout', value: current.name, submit: 'Rename',
    onSubmit: name => {
      current.name = name;
      const entry = layouts.find(l => l.id === current.id);
      if (entry) entry.layout = { ...entry.layout, name };
      scheduleSave(); renderLayoutBar();
    },
  });
  $('#btn-share').onclick = openShareDialog;
  armDelete($('#btn-delete-layout'), 'Click again to delete layout', async () => {
    const b = $('#btn-delete-layout'); b.classList.remove('armed'); b.textContent = b.dataset.orig;
    if (current?.role !== 'owner') return;
    const id = current.id;
    clearTimeout(save.timer); save.timer = null; save.dirty = false;
    try {
      await deleteLayout(id);
    } catch (err) { handleLoadError(err); return; }
    layouts = layouts.filter(l => l.id !== id);
    if (layouts.length) await switchLayoutAfterDelete(layouts[0]);
    else await newLayout('My studio');
  });
  $('#btn-theme').onclick = openThemeDialog;
  $('#btn-signout').onclick = async () => {
    if (unsaved()) await flushSave();
    signOut();
  };
  $('#btn-resignin').onclick = () => signIn();
}
async function switchLayoutAfterDelete(entry) {
  current = null;
  try { openLayout(await loadLayout(entry.id)); } catch (err) { openLayout(entry); handleLoadError(err); }
}

/* ---------- start ---------- */
async function firstLayouts() {
  const list = await listLayouts();
  if (list.some(l => l.role === 'owner')) return list;
  // First sign-in (layouts shared with the user don't count): bring over the layout the old app kept in this browser, or start with examples.
  const legacy = readLegacyLayout();
  const fromLegacy = valid(legacy);
  const data = fromLegacy
    ? { name: 'My studio', example: !!legacy.example, units: legacy.units, pool: legacy.pool, racks: legacy.racks }
    : { ...example(), name: 'My studio' };
  const created = await createLayout(data);
  if (legacy !== null) clearLegacyLayout(); // remove only after the create succeeded
  return [created, ...list];
}

async function main() {
  $('#btn-signin').onclick = () => signIn().catch(() => {
    $('#signin-err').textContent = "Couldn't reach the sign-in service. Try again in a moment.";
  });
  let user;
  try {
    // If Keycloak never answers (e.g. the client isn't set up), show sign-in instead of loading forever.
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('sign-in check timed out')), 15000));
    user = await Promise.race([startSession(), timeout]);
  } catch (err) {
    console.error('[rack-planner] sign-in check failed', err);
    user = null;
    $('#signin-err').textContent = "Couldn't check whether you're signed in. Try signing in.";
  }
  $('#gate-loading').hidden = true;
  if (!user) { $('#gate-signin').hidden = false; return; }

  const me = currentUser() || user;
  $('#user-name').textContent = me.name && me.email ? `${me.name} · ${me.email}` : (me.name || me.email || 'Signed in');
  wire();
  try {
    layouts = await firstLayouts();
  } catch (err) {
    if (errorKind(err) === 'auth') { $('#gate-signin').hidden = false; return; }
    console.error('[rack-planner] could not load layouts', err);
    $('#gate-signin').hidden = false;
    $('#signin-err').textContent = "Couldn't load your layouts. Check your connection and reload the page.";
    $('#btn-signin').hidden = true;
    return;
  }
  $('#app').hidden = false;
  openLayout(layouts[0]);
}

main();
