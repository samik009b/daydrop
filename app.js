'use strict';
const KEY = 'daydrop.tasks.v1';
const TTL = 24 * 60 * 60 * 1000;
const $ = id => document.getElementById(id);
const tasks = $('tasks'), empty = $('empty'), composer = $('composer');
const form = $('form'), description = $('description'), due = $('due');
const dateFormat = new Intl.DateTimeFormat(undefined, {month:'short', day:'numeric', hour:'numeric', minute:'2-digit'});
let expiryTimer, toastTimer, closing = false;
const nodes = new Map();
function notify(message) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 2800);
}
function read() {
  const raw = localStorage.getItem(KEY);
  const data = raw === null ? [] : JSON.parse(raw);
  if (!Array.isArray(data)) throw new Error('Invalid task storage');
  return data.filter(t => t && typeof t.id === 'string' && typeof t.description === 'string' && Number.isFinite(t.createdAt) && Number.isFinite(t.dueAt));
}
function write(items) {
  if (items.length) localStorage.setItem(KEY, JSON.stringify(items));
  else localStorage.removeItem(KEY);
}
function active(items, now = Date.now()) {
  return items.filter(t => now < t.createdAt + TTL);
}
function makeCard(task) {
  const card = $('task-template').content.firstElementChild.cloneNode(true);
  card.dataset.id = task.id;
  card.querySelector('.description').textContent = task.description;
  const stamp = card.querySelector('time');
  stamp.dateTime = new Date(task.dueAt).toISOString();
  stamp.textContent = dateFormat.format(task.dueAt);
  stamp.title = 'Complete by ' + new Date(task.dueAt).toLocaleString();
  card.querySelector('.delete').addEventListener('click', () => removeTask(task.id));
  card.classList.add('enter');
  card.addEventListener('animationend', () => card.classList.remove('enter'), {once:true});
  return card;
}
function render(items) {
  const ordered = [...items].sort((a,b) => a.dueAt - b.dueAt || a.createdAt - b.createdAt);
  const wanted = new Set(ordered.map(t => t.id));
  for (const [id, card] of nodes) {
    if (!wanted.has(id)) {
      nodes.delete(id);
      card.classList.remove('enter');
      card.classList.add('leaving');
      card.querySelector('button').disabled = true;
      setTimeout(() => card.remove(), 290);
    }
  }
  for (const task of ordered) {
    if (!nodes.has(task.id)) nodes.set(task.id, makeCard(task));
    tasks.append(nodes.get(task.id));
  }
  empty.hidden = ordered.length !== 0;
  clearTimeout(expiryTimer);
  if (ordered.length) {
    const next = Math.min(...ordered.map(t => t.createdAt + TTL));
    expiryTimer = setTimeout(refresh, Math.max(0, next - Date.now()) + 20);
  }
}
function refresh() {
  try {
    const all = read();
    const remaining = active(all);
    if (remaining.length !== all.length) write(remaining);
    render(remaining);
  } catch (error) {
    notify('Local storage is unavailable.');
  }
}
function removeTask(id) {
  try {
    const remaining = active(read()).filter(t => t.id !== id);
    write(remaining);
    render(remaining);
  } catch (error) { notify('Could not delete. Try again.'); }
}
function localInput(ms) {
  const d = new Date(ms);
  const pad = n => String(n).padStart(2,'0');
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function openComposer() {
  if (composer.open || closing) return;
  form.reset();
  due.value = localInput(Date.now() + 3600000);
  composer.showModal();
  description.focus({preventScroll:true});
}
function closeComposer() {
  if (!composer.open || closing) return;
  closing = true;
  composer.classList.add('closing');
  const delay = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 240;
  setTimeout(() => {
    composer.close();
    composer.classList.remove('closing');
    closing = false;
    $('add').focus({preventScroll:true});
  }, delay);
}
$('add').addEventListener('click', openComposer);
$('close').addEventListener('click', closeComposer);
composer.addEventListener('cancel', e => { e.preventDefault(); closeComposer(); });
composer.addEventListener('click', e => {
  if (e.target !== composer) return;
  const r = composer.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeComposer();
});
form.addEventListener('submit', e => {
  e.preventDefault();
  if (closing) return;
  const text = description.value.trim();
  const timestamp = new Date(due.value).getTime();
  if (!text) { description.focus(); return; }
  if (!Number.isFinite(timestamp)) { due.focus(); return; }
  const now = Date.now();
  const id = globalThis.crypto?.randomUUID?.() ?? `${now}-${Math.random().toString(36).slice(2)}`;
  try {
    const items = active(read(), now);
    items.push({id, description:text, dueAt:timestamp, createdAt:now});
    write(items);
    render(items);
    closeComposer();
  } catch (error) { notify('Could not save. Local storage may be full or disabled.'); }
});
window.addEventListener('storage', e => { if (e.key === KEY || e.key === null) refresh(); });
window.addEventListener('pageshow', refresh);
window.addEventListener('focus', refresh);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
refresh();
if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => notify('Offline installation is unavailable.'));
