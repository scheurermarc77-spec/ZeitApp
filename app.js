'use strict';
const el = id => document.getElementById(id);
const key = 'taktblitz-v1';
const colours = ['#d5fc55','#c8b7ff','#71ecfa','#ffad60','#ff92d2','#a2f7c1'];
const periods = ['Tag','Woche','Monat','Jahr'];
let data = {alias:'', areas:[], stamps:[]};
let page = 'clock', period = 0, offset = 0, editing = null, readable = true;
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
  el('greeting').textContent = 'Hoi, ' + data.alias + '!';
  el('status').textContent = current ? 'Eingestempelt' : 'Bereit zum Einstempeln';
  el('hero').classList.toggle('running',!!current);
  el('runningArea').textContent = current ? areaById(current.area)?.name + ' · seit ' + date(current.start,clockDate) : '';
  el('backdate').disabled = !!current;
  el('addHere').hidden = !!current || data.areas.some(area => !area.archived);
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
let chartVisible = false;

function reportData() {
  const now = Date.now();
  const [from,to] = bounds(new Date(now),period,offset);
  const entries = data.stamps.filter(s => s.start < to && s.start <= now && ((s.end ?? now) > from || s.start >= from)).sort((a,b) => b.start-a.start);
  const totals = new Map();
  for (const stamp of entries) totals.set(stamp.area,(totals.get(stamp.area) ?? 0)+overlap(stamp,from,to,now));
  const title = [
    () => date(from,{...shortDate,weekday:'short'}),
    () => date(from,shortDate) + ' – ' + date(to-1,shortDate),
    () => date(from,{month:'long',year:'numeric'}),
    () => date(from,{year:'numeric'})
  ][period]();
  const areaTotals = [...totals].map(([id,ms]) => ({name:areaById(id)?.name ?? 'Arbeitsbereich',ms,id}));
  return {now,from,to,entries,areaTotals,title,total:areaTotals.reduce((sum,area) => sum+area.ms,0)};
}

function stampInterval(stamp) {
  const start = date(stamp.start,{...shortDate,...clockDate});
  const end = stamp.end === null ? 'läuft' : date(stamp.end,new Date(stamp.start).toDateString() === new Date(stamp.end).toDateString() ? clockDate : {...shortDate,...clockDate});
  return start + ' – ' + end;
}

function chartRows(report) {
  const {from,to,entries,now} = report;
  const rows = [];
  for (let start = from; start < to;) {
    const d = new Date(start);
    const y = d.getFullYear(), m = d.getMonth(), day = d.getDate();
    let next, label;
    if (period === 0) {
      next = start + 3600000;
      label = date(start,clockDate);
    } else if (period === 3) {
      next = +new Date(y,m+1,1);
      label = date(start,{month:'short'});
    } else {
      next = +new Date(y,m,day+(period === 1 ? 1 : 7));
      label = period === 1 ? date(start,{weekday:'short'}) : day + '–' + new Date(Math.min(next,to)-1).getDate() + '.';
    }
    const end = Math.min(next,to);
    rows.push({label,ms:entries.reduce((sum,stamp) => sum+overlap(stamp,start,end,now),0)});
    start = end;
  }
  return rows;
}

function renderChart(report) {
  const target = el('reportChart');
  target.hidden = !chartVisible;
  el('toggleChart').textContent = chartVisible ? 'Diagramm ausblenden' : 'Diagramm einblenden';
  el('toggleChart').setAttribute('aria-expanded',String(chartVisible));
  if (!chartVisible) return;
  const rows = chartRows(report);
  const max = Math.max(1,...rows.map(row => row.ms));
  target.replaceChildren(node('h2','Arbeitszeit im Verlauf'));
  for (const row of rows) {
    const holder = node('div',null,'chart-row');
    const track = node('div',null,'chart-track');
    track.setAttribute('aria-hidden','true');
    const bar = node('span');
    bar.style.width = (100 * row.ms / max) + '%';
    track.append(bar);
    holder.append(node('span',row.label),track,node('strong',time(row.ms)));
    target.append(holder);
  }
}

function renderReport() {
  const report = reportData();
  const {now,from,to,entries,areaTotals,title,total} = report;
  el('periodLabel').textContent = title;
  el('total').textContent = time(total);
  renderChart(report);
  el('next').disabled = offset === 0;
  [...el('segments').children].forEach((button,i) => button.setAttribute('aria-pressed',String(i===period)));
  const target = el('report');
  if (!entries.length) {
    target.replaceChildren(node('p','Für diesen Zeitraum gibt es noch keine Stempelzeiten.'));
    return;
  }
  const summary = node('div',null,'card');
  const details = node('div',null,'card');
  for (const {id,ms} of areaTotals) {
    const area = areaById(id);
    summary.append(line(area ? label(area) : node('span','Arbeitsbereich'),node('strong',time(ms))));
  }
  for (const stamp of entries) {
    const caption = node('span',areaById(stamp.area)?.name ?? 'Arbeitsbereich');
    caption.append(node('div',stampInterval(stamp),'note'));
    const actions = node('div',null,'line');
    const edit = node('button','Korrigieren');
    edit.setAttribute('aria-label','Stempelzeit vom ' + date(stamp.start,{...shortDate,...clockDate}) + ' korrigieren');
    edit.onclick = () => openStampEditor('edit',stamp);
    actions.append(node('strong',time(overlap(stamp,from,to,now))),edit);
    if (stamp.end !== null) {
      const remove = node('button','Löschen','danger');
      remove.setAttribute('aria-label','Stempelzeit vom ' + date(stamp.start,{...shortDate,...clockDate}) + ' löschen');
      remove.onclick = () => confirmDeletion(stamp);
      actions.append(remove);
    }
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
el('stampForm').onsubmit = event => {
  event.preventDefault();
  const current = active();
  if (!current) {
    openStampEditor('live');
    return;
  }
  const now = Date.now();
  if (now < current.start) {
    error('Prüfe die Gerätezeit. Sie liegt vor dem Einstempelzeitpunkt.');
    return;
  }
  save(state => {
    const running = active(state);
    if (running?.id !== current.id) return false;
    running.end = now;
  });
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
  const live = mode === 'live';
  const backward = mode === 'backdate';
  const starting = live || backward;
  const open = stamp?.end === null;
  const areaSelect = el('entryArea');
  const options = data.areas.filter(area => !area.archived || area.id === stamp?.area);
  const placeholder = new Option('Bitte wählen','');
  placeholder.disabled = true;
  areaSelect.replaceChildren(placeholder, ...options.map(a => new Option(a.name,a.id)));
  areaSelect.value = stamp?.area ?? '';
  el('stampTitle').textContent = live ? 'Arbeitsbereich wählen' : backward ? 'Rückwirkend einstempeln' : stamp ? 'Stempelzeit korrigieren' : 'Arbeitszeit eintragen';
  el('stampHint').textContent = backward ? 'Die Stempeluhr läuft ab dem gewählten Beginn.' : open ? 'Ende leer lassen, um die Stempeluhr weiterlaufen zu lassen.' : '';
  el('stampHint').hidden = !el('stampHint').textContent;
  const now = Date.now();
  const max = dateTimeInput(now);
  el('entryStartRow').hidden = live;
  el('entryStart').disabled = live;
  el('entryStart').max = max;
  el('entryEnd').max = max;
  el('entryStart').value = stamp ? dateTimeInput(stamp.start) : '';
  el('entryEnd').value = stamp?.end != null ? dateTimeInput(stamp.end) : '';
  el('entryEndRow').hidden = starting;
  el('entryEnd').disabled = starting;
  el('entryEnd').required = !starting && !open;
  el('entryError').hidden = true;
  el('deleteEntry').hidden = !stamp || stamp.end === null;
  el('saveEntry').textContent = starting ? 'Einstempeln' : 'Speichern';
  if (!options.length) {
    error('Füge zuerst einen Arbeitsbereich hinzu.');
    if (page === 'clock') el('addHere').focus();
    return;
  }
  el('stampEditor').showModal();
  areaSelect.focus();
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
    start: entryMode === 'live' ? now : parseDateTime(el('entryStart').value,original?.start),
    end: endValue ? parseDateTime(endValue,original?.end) : null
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
let pendingDeletion = null;
function confirmDeletion(stamp) {
  if (!stamp || stamp.end === null) return;
  pendingDeletion = stamp;
  el('deleteDetails').textContent = (areaById(stamp.area)?.name ?? 'Arbeitsbereich') + ' · ' + stampInterval(stamp);
  el('deleteError').hidden = true;
  el('deleteDialog').showModal();
}
el('deleteEntry').onclick = () => confirmDeletion(entryOriginal);
el('keepEntry').onclick = () => el('deleteDialog').close();
el('deleteForm').onsubmit = event => {
  event.preventDefault();
  const original = pendingDeletion;
  if (!original) return;
  if (save(state => {
    const index = state.stamps.findIndex(s => s.id === original.id);
    const current = state.stamps[index];
    if (!current || current.end !== original.end || current.area !== original.area || current.start !== original.start) return false;
    state.stamps.splice(index,1);
  })) {
    el('deleteDialog').close();
    if (el('stampEditor').open) el('stampEditor').close();
    render();
  } else {
    el('deleteError').textContent = el('error').hidden ? 'Der Eintrag wurde inzwischen geändert. Öffne die Übersicht erneut.' : el('error').textContent;
    el('deleteError').hidden = false;
  }
};
el('toggleChart').onclick = () => {
  chartVisible = !chartVisible;
  renderChart(reportData());
};
el('savePdf').onclick = () => {
  const report = reportData();
  const pdf = makeReportPdf({
    period:periods[period], title:report.title, alias:data.alias, total:time(report.total),
    areas:report.areaTotals.map(area => [area.name,time(area.ms)]),
    entries:report.entries.map(stamp => [
      areaById(stamp.area)?.name ?? 'Arbeitsbereich',
      stampInterval(stamp),
      time(overlap(stamp,report.from,report.to,report.now))
    ]),
    chart:chartVisible ? chartRows(report).map(row => ({...row,duration:time(row.ms)})) : []
  });
  const url = URL.createObjectURL(pdf);
  const link = node('a');
  link.href = url;
  link.download = 'TaktBlitz-' + periods[period] + '-' + dateTimeInput(report.from).slice(0,10) + '.pdf';
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url),60000);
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
