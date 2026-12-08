'use strict';
const KEY = 'daydrop.tasks.v1';
const TTL = 24 * 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const $ = id => document.getElementById(id);
const tasks = $('tasks'), empty = $('empty'), composer = $('composer');
const form = $('form'), description = $('description'), due = $('due');
const dateFormat = new Intl.DateTimeFormat(undefined, {month:'short', day:'numeric', hour:'numeric', minute:'2-digit'});
let expiryTimer, toastTimer, closing = false, editingId = null, defaultDueValue = '', LocalNotifications = null;
const nodes = new Map();

function notify(message) {
  const toast = $('toast');
  toast.textContent = message;
  toast.classList.add('visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('visible'), 2800);
}
function buzz(duration = 10) { try { navigator.vibrate?.(duration); } catch (_) {} }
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
function active(items, now = Date.now()) { return items.filter(t => now < t.createdAt + TTL); }
function nativeNotificationId(id) {
  let hash = 2166136261;
  for (let i = 0; i < id.length; i++) hash = Math.imul(hash ^ id.charCodeAt(i), 16777619);
  return (hash >>> 0) & 0x7fffffff || 1;
}
async function initNotifications() {
  if (!window.Capacitor?.isNativePlatform?.()) return;
  try {
    ({LocalNotifications} = await import('@capacitor/local-notifications'));
    await syncNotifications();
  } catch (_) { notify('Device notifications could not be initialized.'); }
}
async function syncNotifications() {
  if (!LocalNotifications) return;
  const now = Date.now();
  const items = active(read(), now);
  const valid = new Map(items.filter(t => t.dueAt > now && t.dueAt < t.createdAt + TTL).map(t => [nativeNotificationId(t.id), t]));
  try {
    const permission = await LocalNotifications.checkPermissions();
    if (permission.display !== 'granted') return;
    const pending = await LocalNotifications.getPending();
    const pendingById = new Map(pending.notifications.map(n => [n.id, n]));
    const cancel = pending.notifications.filter(n => {
      const task = valid.get(n.id);
      const plannedAt = n.schedule?.at ? new Date(n.schedule.at).getTime() : NaN;
      return !task || plannedAt !== task.dueAt || n.body !== task.description.slice(0, 240);
    }).map(n => n.id);
    if (cancel.length) await LocalNotifications.cancel({notifications:cancel.map(id => ({id}))});
    const staleIds = new Set(cancel);
    const schedule = [...valid.entries()].filter(([id]) => {
      const pendingTask = pendingById.get(id), plannedAt = pendingTask?.schedule?.at;
      return staleIds.has(id) || !pendingTask || !plannedAt || new Date(plannedAt).getTime() !== valid.get(id).dueAt;
    }).map(([id, task]) => ({
      id,
      title: 'Daydrop reminder',
      body: task.description.slice(0, 240),
      schedule: {at: new Date(task.dueAt)},
      smallIcon: 'ic_stat_daydrop',
      extra: {taskId: task.id},
    }));
    if (schedule.length) await LocalNotifications.schedule({notifications:schedule});
  } catch (_) { /* Permission and exact-alarm prompts are handled when a task is saved. */ }
}
async function prepareNotificationPermission() {
  if (!LocalNotifications) return true;
  try {
    let status = await LocalNotifications.checkPermissions();
    if (status.display !== 'granted') status = await LocalNotifications.requestPermissions();
    if (status.display !== 'granted') {
      notify('Allow notifications in Android settings to receive reminders.');
      return false;
    }
    const exact = await LocalNotifications.checkExactNotificationSetting();
    if (exact.exact_alarm !== 'granted') {
      await LocalNotifications.changeExactNotificationSetting();
      const updated = await LocalNotifications.checkExactNotificationSetting();
      if (updated.exact_alarm !== 'granted') {
        notify('Enable Alarms & reminders to schedule notifications.');
        return false;
      }
    }
    return true;
  } catch (_) { notify('Notifications are unavailable on this device.'); return false; }
}
async function scheduleTask(task) {
  if (!LocalNotifications) return;
  const id = nativeNotificationId(task.id);
  try {
    await cancelTask(task);
    if (task.dueAt <= Date.now() || task.dueAt >= task.createdAt + TTL) return;
    if (!(await prepareNotificationPermission())) return;
    await LocalNotifications.schedule({notifications:[{
      id, title:'Daydrop reminder', body:task.description.slice(0, 240),
      schedule:{at:new Date(task.dueAt)}, smallIcon:'ic_stat_daydrop', extra:{taskId:task.id},
    }]});
  } catch (_) { notify('Could not schedule this reminder. Check Android notification and alarm access.'); }
}
async function cancelTask(task) {
  if (!LocalNotifications) return;
  const id = nativeNotificationId(task.id);
  try { await LocalNotifications.cancel({notifications:[{id}]}); } catch (_) {}
  try {
    const delivered = await LocalNotifications.getDeliveredNotifications();
    const matching = delivered.notifications.filter(notification => notification.id === id);
    if (matching.length) await LocalNotifications.removeDeliveredNotifications({notifications:matching});
  } catch (_) {}
}
function makeCard(task) {
  const card = $('task-template').content.firstElementChild.cloneNode(true);
  card.dataset.id = task.id;
  card.querySelector('.description').textContent = task.description;
  const stamp = card.querySelector('time');
  stamp.dateTime = new Date(task.dueAt).toISOString();
  stamp.textContent = dateFormat.format(task.dueAt);
  stamp.title = 'Reminder at ' + new Date(task.dueAt).toLocaleString();
  card.querySelector('.edit').addEventListener('click', () => openComposer(task.id));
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
    else {
      const card = nodes.get(task.id);
      card.querySelector('.description').textContent = task.description;
      const stamp = card.querySelector('time');
      stamp.dateTime = new Date(task.dueAt).toISOString();
      stamp.textContent = dateFormat.format(task.dueAt);
      stamp.title = 'Reminder at ' + new Date(task.dueAt).toLocaleString();
    }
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
    const expired = all.filter(t => !remaining.includes(t));
    if (remaining.length !== all.length) write(remaining);
    render(remaining);
    expired.forEach(cancelTask);
    syncNotifications();
  } catch (_) { notify('Local storage is unavailable.'); }
}
function removeTask(id) {
  try {
    const all = read(), removed = all.find(t => t.id === id);
    const remaining = active(all).filter(t => t.id !== id);
    write(remaining);
    render(remaining);
    if (removed) cancelTask(removed);
    buzz();
  } catch (_) { notify('Could not delete. Try again.'); }
}
function localInput(ms) {
  const d = new Date(ms), pad = n => String(n).padStart(2,'0');
  return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
function openComposer(id = null) {
  if (composer.open || closing) return;
  form.reset(); editingId = id;
  const current = id ? active(read()).find(t => t.id === id) : null;
  if (id && !current) return;
  $('composer-title').textContent = current ? 'Edit drop' : 'New drop';
  $('save-label').textContent = current ? 'Save changes' : 'Drop it';
  $('expiry-hint').textContent = current
    ? `This drop expires ${dateFormat.format(current.createdAt + TTL)}. Editing will not extend its lifetime.`
    : 'A notification will arrive at this time. Every drop disappears 24 hours after creation.';
  description.value = current?.description ?? '';
  due.value = localInput(current?.dueAt ?? Date.now() + HOUR);
  defaultDueValue = current ? '' : due.value;
  due.min = localInput(Date.now() + 60000);
  due.max = localInput(current ? current.createdAt + TTL - 60000 : Date.now() + 7 * 24 * HOUR);
  composer.showModal();
  description.focus({preventScroll:true});
}
function closeComposer() {
  if (!composer.open || closing) return;
  closing = true; composer.classList.add('closing');
  const delay = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 240;
  setTimeout(() => {
    composer.close(); composer.classList.remove('closing'); closing = false; editingId = null;
    $('add').focus({preventScroll:true});
  }, delay);
}
$('add').addEventListener('click', () => openComposer());
$('close').addEventListener('click', closeComposer);
composer.addEventListener('cancel', e => { e.preventDefault(); closeComposer(); });
composer.addEventListener('click', e => {
  if (e.target !== composer) return;
  const r = composer.getBoundingClientRect();
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) closeComposer();
});
form.addEventListener('submit', async e => {
  e.preventDefault();
  if (closing) return;
  const text = description.value.trim(), now = Date.now();
  const timestamp = !editingId && due.value === defaultDueValue ? now + HOUR : new Date(due.value).getTime();
  if (!text) { description.focus(); return; }
  if (!Number.isFinite(timestamp) || timestamp <= Date.now()) { due.focus(); notify('Choose a reminder time in the future.'); return; }
  try {
    const items = active(read(), now);
    const existing = editingId ? items.find(t => t.id === editingId) : null;
    if (editingId && !existing) { notify('This drop has expired.'); closeComposer(); refresh(); return; }
    if (existing && timestamp >= existing.createdAt + TTL) { due.focus(); notify('Choose a time before this drop expires.'); return; }
    const task = existing
      ? {...existing, description:text, dueAt:timestamp}
      : {id:globalThis.crypto?.randomUUID?.() ?? `${now}-${Math.random().toString(36).slice(2)}`, description:text, dueAt:timestamp, createdAt:now};
    const updated = existing ? items.map(t => t.id === task.id ? task : t) : [...items, task];
    write(updated); render(updated); await scheduleTask(task);
    closeComposer(); buzz();
  } catch (_) { notify('Could not save. Local storage may be full or disabled.'); }
});
window.addEventListener('storage', e => { if (e.key === KEY || e.key === null) refresh(); });
window.addEventListener('pageshow', refresh);
window.addEventListener('focus', refresh);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); });
setInterval(() => { if (!document.hidden) refresh(); }, 60000);
refresh();
initNotifications();
if ('serviceWorker' in navigator && !window.Capacitor?.isNativePlatform?.()) navigator.serviceWorker.register('./sw.js').catch(() => notify('Offline installation is unavailable.'));
