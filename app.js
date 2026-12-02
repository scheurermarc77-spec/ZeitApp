'use strict';
const el = id => document.getElementById(id);
const key = 'taktblitz-v1';
const colours = ['#d5fc55','#c8b7ff','#71ecfa','#ffad60','#ff92d2','#a2f7c1'];
const periods = ['Tag','Woche','Monat','Jahr'];
let data = {alias:'', areas:[], stamps:[]};
let page = 'clock', period = 0, offset = 0, selected = '', editing = null, readable = true;
const error = message => { el('error').textContent = message; el('error').hidden = !message; };
function load() {
  try {
    const saved = localStorage.getItem(key);
    data = saved ? JSON.parse(saved) : {alias:'',areas:[],stamps:[]};
    readable = true;
    error('');
  } catch {
    readable = false;
    error('Der lokale Speicher ist momentan nicht verfügbar.');
  }
}
function save(change) {
  load();
  if (!readable) return false;
  const next = structuredClone(data);
  if (change(next) === false) return false;
  try {
    localStorage.setItem(key, JSON.stringify(next));
    data = next;
    return true;
  } catch {
    error('Speichern fehlgeschlagen. Prüfe, ob dein Browser lokalen Speicher zulässt.');
    return false;
  }
}
const active = (state = data) => state.stamps.find(stamp => stamp.end === null);
const areaById = id => data.areas.find(area => area.id === id);
const time = (ms, clock = false) => {
  const seconds = Math.floor(Math.max(0,ms) / 1000);
  const h = Math.floor(seconds / 3600), m = Math.floor(seconds / 60) % 60;
  const pad = n => String(n).padStart(2,'0');
  return clock ? [h,m,seconds % 60].map(pad).join(':') : h + ' h ' + pad(m) + ' min';
};
function bounds(date, index, step = 0) {
  const y = date.getFullYear(), m = date.getMonth(), d = date.getDate();
  const monday = d - (date.getDay() + 6) % 7;
  switch (index) {
    case 0: return [+new Date(y,m,d+step), +new Date(y,m,d+step+1)];
    case 1: return [+new Date(y,m,monday+7*step), +new Date(y,m,monday+7*(step+1))];
    case 2: return [+new Date(y,m+step,1), +new Date(y,m+step+1,1)];
    default: return [+new Date(y+step,0,1), +new Date(y+step+1,0,1)];
  }
}
const overlap = (stamp, from, to, now) => Math.max(0,Math.min(stamp.end ?? now,to)-Math.max(stamp.start,from));
const date = (ms, options) => new Intl.DateTimeFormat('de-CH',options).format(ms);
const shortDate = {day:'numeric',month:'short',year:'numeric'};
const clockDate = {hour:'2-digit',minute:'2-digit'};
function node(tag, text, cls) {
  const element = document.createElement(tag);
  if (text != null) element.textContent = text;
  if (cls) element.className = cls;
  return element;
}
function label(area) {
  const text = node('span');
  const dot = node('span',null,'dot');
  dot.style.background = colours[area.colour];
  text.append(dot,area.name);
  return text;
}
function line(left, right) {
  const row = node('div',null,'line row');
  row.append(left,right);
  return row;
}
function renderClock() {
  const current = active();
  const options = data.areas.filter(area => !area.archived);
  el('greeting').textContent = 'Hoi, ' + data.alias + '!';
  el('status').textContent = current ? 'Eingestempelt' : 'Bereit zum Einstempeln';
  el('hero').classList.toggle('running',!!current);
  el('runningArea').textContent = current ? areaById(current.area)?.name + ' · seit ' + date(current.start,clockDate) : '';
  el('choose').hidden = !!current;
  areaPrompt.hidden = true;
  el('backdate').disabled = !!current;
  el('areaSelect').disabled = !!current;
  if (!options.some(area => area.id === selected)) selected = '';
  const placeholder = new Option('Bitte wählen','');
  placeholder.disabled = true;
  el('areaSelect').replaceChildren(placeholder, ...options.map(area => new Option(area.name,area.id)));
  el('areaSelect').value = selected;
  el('stamp').textContent = current ? 'Ausstempeln' : 'Einstempeln';
  el('stamp').classList.toggle('stop',!!current);
  tick();
}
function tick() {
  const now = Date.now();
  const current = active();
  const [from,to] = bounds(new Date(now),0);
  el('timer').textContent = time(current ? now-current.start : 0,true);
  el('today').textContent = time(data.stamps.reduce((sum, stamp) => sum+overlap(stamp,from,to,now),0));
}
function renderReport() {
  const now = Date.now();
  const [from,to] = bounds(new Date(now),period,offset);
  const entries = data.stamps.filter(s => s.start < to && s.start <= now && ((s.end ?? now) > from || s.start >= from)).sort((a,b) => b.start-a.start);
  const totals = new Map();
  for (const stamp of entries) totals.set(stamp.area,(totals.get(stamp.area) ?? 0)+overlap(stamp,from,to,now));
  el('periodLabel').textContent = [
    () => date(from,{...shortDate,weekday:'short'}),
    () => date(from,shortDate) + ' – ' + date(to-1,shortDate),
    () => date(from,{month:'long',year:'numeric'}),
    () => date(from,{year:'numeric'})
  ][period]();
  el('total').textContent = time([...totals.values()].reduce((a,b) => a+b,0));
  el('next').disabled = offset === 0;
  [...el('segments').children].forEach((button,i) => button.setAttribute('aria-pressed',String(i===period)));
  const target = el('report');
  if (!entries.length) {
    target.replaceChildren(node('p','Für diesen Zeitraum gibt es noch keine Stempelzeiten.'));
    return;
  }
  const summary = node('div',null,'card');
  const details = node('div',null,'card');
  for (const [id,ms] of totals) {
    const area = areaById(id);
    summary.append(line(area ? label(area) : node('span','Arbeitsbereich'),node('strong',time(ms))));
  }
  for (const stamp of entries) {
    const caption = node('span',areaById(stamp.area)?.name ?? 'Arbeitsbereich');
    const start = date(stamp.start,{...shortDate,...clockDate});
    const end = stamp.end === null ? 'läuft' : date(stamp.end,new Date(stamp.start).toDateString() === new Date(stamp.end).toDateString() ? clockDate : {...shortDate,...clockDate});
    caption.append(node('div',start+' – '+end,'note'));
    const actions = node('div',null,'line');
    const edit = node('button','Korrigieren');
    edit.setAttribute('aria-label','Stempelzeit vom ' + start + ' korrigieren');
    edit.onclick = () => openStampEditor('edit',stamp);
    actions.append(node('strong',time(overlap(stamp,from,to,now))),edit);
    details.append(line(caption,actions));
  }
  target.replaceChildren(node('h2','Nach Bereich'),summary,node('h2','Stempelzeiten'),details);
}
function renderAreas() {
  const target = el('areas');
  target.replaceChildren();
  if (!data.areas.length) target.append(node('p','Lege deinen ersten Arbeitsbereich an.'));
  for (const area of data.areas) {
    const name = label(area);
    if (area.archived) name.append(node('div','Archiviert','note'));
    const edit = node('button','Bearbeiten');
    edit.setAttribute('aria-label',area.name+' bearbeiten');
    edit.onclick = () => openEditor(area);
    const row = line(name,edit);
    row.className = 'card line';
    target.append(row);
  }
}
function render() {
  const ready = !!data.alias;
  el('welcome').hidden = ready;
  el('nav').hidden = !ready;
  for (const name of ['clock','report','areas']) el(name+'Page').hidden = !ready || page !== name;
  for (const button of el('nav').querySelectorAll('button')) button.setAttribute('aria-pressed',String(button.dataset.page===page));
  if (!ready) return;
  if (page === 'clock') renderClock();
  if (page === 'report') renderReport();
  if (page === 'areas') renderAreas();
}
function openEditor(area = null) {
  editing = area?.id ?? null;
  el('editorTitle').textContent = area ? 'Bereich bearbeiten' : 'Neuer Bereich';
  el('areaName').value = area?.name ?? '';
  el('colour').selectedIndex = area?.colour ?? data.areas.length % colours.length;
  el('archived').checked = !!area?.archived;
  el('archiveLabel').hidden = !area || active()?.area === area.id;
  el('editorError').hidden = true;
  el('editor').showModal();
  el('areaName').focus();
}
el('onboard').onsubmit = event => {
  event.preventDefault();
  const alias = el('alias').value.trim();
  if (alias && save(state => { state.alias = alias; })) render();
};
const areaPrompt = node('p',null,'error');
areaPrompt.setAttribute('role','alert');
areaPrompt.hidden = true;
el('areaSelect').after(areaPrompt);
el('areaSelect').addEventListener('invalid', event => {
  event.preventDefault();
  const hasAreas = data.areas.some(area => !area.archived);
  areaPrompt.textContent = hasAreas ? 'Wähle zuerst einen Arbeitsbereich.' : 'Füge zuerst einen Arbeitsbereich hinzu.';
  areaPrompt.hidden = false;
  el(hasAreas ? 'areaSelect' : 'addHere').focus();
});
el('areaSelect').onchange = event => {
  selected = event.target.value;
  areaPrompt.hidden = true;
};
el('stampForm').onsubmit = event => {
  event.preventDefault();
  const current = active();
  const now = Date.now();
  if (current && now < current.start) {
    error('Prüfe die Gerätezeit. Sie liegt vor dem Einstempelzeitpunkt.');
    return;
  }
  if (save(state => {
    const running = active(state);
    if (current && running?.id === current.id) running.end = now;
    else if (!current && !running && state.areas.some(a => a.id === selected && !a.archived)) {
      state.stamps.push({id:crypto.randomUUID(),area:selected,start:now,end:null});
    } else return false;
    return true;
  }) && current) selected = '';
  render();
};
el('areaForm').onsubmit = event => {
  event.preventDefault();
  const name = el('areaName').value.trim();
  if (!name) return;
  const id = editing ?? crypto.randomUUID();
  const showError = message => {
    el('editorError').textContent = message;
    el('editorError').hidden = false;
  };
  if (save(state => {
    if (state.areas.some(a => a.id !== id && name.localeCompare(a.name,'de-CH',{sensitivity:'accent'}) === 0)) {
      showError('Diesen Namen gibt es bereits.');
      return false;
    }
    const values = {id,name,colour:el('colour').selectedIndex,archived:el('archived').checked && active(state)?.area !== id};
    if (editing) Object.assign(state.areas.find(a => a.id === id),values);
    else state.areas.push(values);
  })) {
    if (!editing && page === 'clock') selected = '';
    el('editor').close();
    render();
  } else if (!el('error').hidden) showError(el('error').textContent);
};
let entryMode = 'manual', entryOriginal = null;

function dateTimeInput(ms) {
  const d = new Date(ms);
  const pad = n => String(n).padStart(2,'0');
  return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes());
}

function parseDateTime(value, original) {
  if (original != null && value === dateTimeInput(original)) return original;
  const ms = +new Date(value);
  return Number.isFinite(ms) && dateTimeInput(ms) === value ? ms : NaN;
}

function openStampEditor(mode, stamp = null) {
  entryMode = mode;
  entryOriginal = stamp;
  const backward = mode === 'backdate';
  const open = stamp?.end === null;
  const areaSelect = el('entryArea');
  const options = data.areas.filter(area => !area.archived || area.id === stamp?.area);
  const placeholder = new Option('Bitte wählen','');
  placeholder.disabled = true;
  areaSelect.replaceChildren(placeholder, ...options.map(a => new Option(a.name,a.id)));
  areaSelect.value = stamp?.area ?? '';
  el('stampTitle').textContent = backward ? 'Rückwirkend einstempeln' : stamp ? 'Stempelzeit korrigieren' : 'Arbeitszeit eintragen';
  el('stampHint').textContent = backward ? 'Die Stempeluhr läuft ab dem gewählten Beginn.' : open ? 'Ende leer lassen, um die Stempeluhr weiterlaufen zu lassen.' : '';
  el('stampHint').hidden = !el('stampHint').textContent;
  const now = Date.now();
  const max = dateTimeInput(now);
  el('entryStart').max = max;
  el('entryEnd').max = max;
  el('entryStart').value = stamp ? dateTimeInput(stamp.start) : '';
  el('entryEnd').value = stamp?.end != null ? dateTimeInput(stamp.end) : '';
  el('entryEndRow').hidden = backward;
  el('entryEnd').disabled = backward;
  el('entryEnd').required = !backward && !open;
  el('entryError').hidden = true;
  el('saveEntry').textContent = backward ? 'Einstempeln' : 'Speichern';
  if (!options.length) {
    error('Lege zuerst unter «Bereiche» einen Arbeitsbereich an.');
    return;
  }
  el('stampEditor').showModal();
}

function validateEntry(state, entry, original, now) {
  if (!state.areas.some(area => area.id === entry.area && (!area.archived || area.id === original?.area))) return 'Wähle einen Arbeitsbereich.';
  if (!Number.isFinite(entry.start) || entry.start > now) return 'Wähle einen gültigen Beginn bis jetzt.';
  if (entry.end !== null && (!Number.isFinite(entry.end) || entry.end <= entry.start || entry.end > now)) return 'Das Ende muss nach dem Beginn liegen und darf nicht in der Zukunft sein.';
  if (entry.end === null && state.stamps.some(s => s.id !== entry.id && s.end === null)) return 'Stemple zuerst die laufende Arbeitszeit aus.';
  const overlaps = state.stamps.some(s => s.id !== entry.id && s.start < (entry.end ?? Infinity) && (s.end ?? Infinity) > entry.start && (s.end === null || s.end > s.start));
  return overlaps ? 'Diese Zeit überschneidet sich mit einem bestehenden Eintrag.' : '';
}

el('entryForm').onsubmit = event => {
  event.preventDefault();
  const original = entryOriginal;
  const now = Date.now();
  const endValue = el('entryEnd').value;
  const entry = {
    id: original?.id ?? crypto.randomUUID(),
    area: el('entryArea').value,
    start: parseDateTime(el('entryStart').value,original?.start),
    end: endValue && entryMode !== 'backdate' ? parseDateTime(endValue,original?.end) : null
  };
  const showError = message => {
    el('entryError').textContent = message;
    el('entryError').hidden = false;
  };
  el('entryError').hidden = true;
  if (save(state => {
    const index = state.stamps.findIndex(s => s.id === entry.id);
    if (original && (index < 0 || state.stamps[index].start !== original.start || state.stamps[index].end !== original.end || state.stamps[index].area !== original.area)) {
      showError('Dieser Eintrag wurde inzwischen geändert. Öffne ihn erneut.');
      return false;
    }
    const problem = entry.end === null && entryMode === 'manual' ? 'Gib das Ende der Arbeitszeit ein.' : validateEntry(state,entry,original,now);
    if (problem) { showError(problem); return false; }
    if (index < 0) state.stamps.push(entry);
    else state.stamps[index] = entry;
  })) {
    el('stampEditor').close();
    render();
  } else if (!el('error').hidden) showError(el('error').textContent);
};
el('manualClock').onclick = el('manualReport').onclick = () => openStampEditor('manual');
el('backdate').onclick = () => openStampEditor('backdate');
el('cancelEntry').onclick = () => el('stampEditor').close();
el('add').onclick = el('addHere').onclick = () => openEditor();
el('cancel').onclick = () => el('editor').close();
el('prev').onclick = () => { offset--; renderReport(); };
el('next').onclick = () => { if (offset < 0) offset++; renderReport(); };
periods.forEach((name,index) => {
  const button = node('button',name);
  button.onclick = () => {
    if (period !== index) { period = index; offset = 0; }
    renderReport();
  };
  el('segments').append(button);
});
for (const button of el('nav').querySelectorAll('button')) {
  button.onclick = () => { page = button.dataset.page; render(); window.scrollTo(0,0); };
}
window.addEventListener('storage',event => { if (event.key === key || event.key === null) { load(); render(); } });
window.addEventListener('pageshow',() => { load(); render(); });
setInterval(() => {
  if (document.hidden || !data.alias) return;
  if (page === 'clock') tick();
  if (page === 'report' && active()) renderReport();
},1000);
load();
render();

if ('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(() => {});
