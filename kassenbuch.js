// Kassenbuch und Sparbuch: jedes Buch ist eine JSON-Datei im privaten Daten-Repo (Standard: bntysx/kassabuchdaten).
// Jede Änderung ist ein Commit. Änderungen werden als Liste von Schritten (anlegen, stornieren, löschen …)
// auf den Stand von GitHub angewendet. So lassen sich PC und iPhone ohne Datenverlust zusammenführen.

import { Repo } from './js/github.js';

const $ = (s) => document.querySelector(s);
const MON = ['Jänner', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const EMPTY = { version: 1, firma: '', start: null, betrag: 0, entries: [], notes: {} };
const DEVICE = /iPhone|iPad|iPod/.test(navigator.userAgent) ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Handy' : 'PC';

const store = {
  get(k, f, prefix = 'kb.') {
    try { const v = localStorage.getItem(prefix + k); return v === null ? f : JSON.parse(v); } catch { return f; }
  },
  set(k, v) { try { localStorage.setItem('kb.' + k, JSON.stringify(v)); } catch { /* ohne Zwischenspeicher weiter */ } },
  del(k) { try { localStorage.removeItem('kb.' + k); } catch {} },
};

/* ---------- Hilfen ---------- */

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const pad = (n) => String(n).padStart(2, '0');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const ymOf = (d) => d.slice(0, 7);
const ymAdd = (ym, k) => { let [y, m] = ym.split('-').map(Number); m += k; while (m > 12) { m -= 12; y++; } while (m < 1) { m += 12; y--; } return `${y}-${pad(m)}`; };
const ymName = (ym) => { const [y, m] = ym.split('-'); return `${MON[+m - 1]} ${y}`; };
const dShort = (d) => `${d.slice(8, 10)}.${d.slice(5, 7)}.`;
const dLong = (d) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`;
const clone = (o) => JSON.parse(JSON.stringify(o));
const yearOf = (d) => d.slice(0, 4);
const newId = () => 'e' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function money(c) {
  if (c == null) return '';
  const neg = c < 0; c = Math.abs(c);
  return (neg ? '−' : '') + String(Math.floor(c / 100)).replace(/\B(?=(\d{3})+(?!\d))/g, '.') + ',' + pad(c % 100);
}
function parseMoney(s) {
  s = String(s || '').trim().replace(/\s|€/g, '');
  if (!s) return NaN;
  if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, ''); // 12.000 = zwölftausend
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return NaN;
  return Math.round(parseFloat(s) * 100);
}

function errorText(e) {
  switch (e && e.status) {
    case 0: return 'Keine Verbindung zum Internet.';
    case 401: return 'Der Token ist ungültig oder abgelaufen. Erstelle auf GitHub einen neuen Token und verbinde dich damit.';
    case 403: return 'Der Token hat dafür keine Berechtigung (nötig: Contents – Lesen und Schreiben).';
    case 404: return 'Repo nicht gefunden. Stimmen Konto und Repo-Name, und darf der Token darauf zugreifen?';
    default: return (e && e.message) || 'Unbekannter Fehler.';
  }
}

/* ---------- Daten ---------- */

let repo = null;
// Die Bücher: gleiche Logik, eigene Datei, eigene Beschriftung
const BOOKS = {
  kassenbuch: {
    id: 'kassenbuch', path: '.kassenbuch/kassenbuch.json', title: 'Kassenbuch', titleGen: 'Kassenbuchs',
    owner: 'Unternehmen', ein: 'Einnahmen', aus: 'Ausgaben', einS: 'Einnahme', ausS: 'Ausgabe', stand: 'Kassastand',
    startL: 'Anfangsbestand Kassa in €', defArt: 'aus', ph: 'z. B. Briefmarken',
    firstQ: 'Einmal einrichten: Ab welchem Monat führst du das Kassenbuch, und wie viel Bargeld liegt zu Beginn in der Kassa?',
    neg: 'Eine Kassa kann nicht unter null fallen, bitte Buchungen oder Anfangsbestand prüfen.',
  },
  sparbuch: {
    id: 'sparbuch', path: '.kassenbuch/sparbuch.json', title: 'Sparbuch', titleGen: 'Sparbuchs',
    owner: 'Inhaber', ein: 'Einzahlungen', aus: 'Abhebungen', einS: 'Einzahlung', ausS: 'Abhebung', stand: 'Guthaben',
    startL: 'Anfangsguthaben in €', defArt: 'ein', einK: 'Einzahl.', ausK: 'Abheb.', ph: 'z. B. Monatssparen',
    firstQ: 'Einmal einrichten: Ab welchem Monat führst du das Sparbuch, und wie hoch ist das Guthaben zu Beginn?',
    neg: 'Ein Sparbuch kann nicht unter null fallen, bitte Buchungen oder Anfangsguthaben prüfen.',
  },
};
let book = BOOKS[store.get('book', 'kassenbuch')] || BOOKS.kassenbuch;
// Zwischenspeicher je Buch; das Kassenbuch behält die bisherigen Schlüssel
const bkey = (k, b = book) => (b.id === 'kassenbuch' ? k : `${k}:${b.id}`);

let remote = store.get(bkey('remote'), null); // { data, sha } – letzter bekannter Stand auf GitHub
let pending = store.get(bkey('pending'), []); // Änderungen, die noch nicht auf GitHub sind
let S = clone(EMPTY); // was angezeigt wird: remote + pending
let view = ymOf(today());

// Belegnummern werden nicht gespeichert, sondern immer aus der Reihenfolge nach Datum berechnet:
// pro Jahr fortlaufend ab 1. Wird eine Buchung nachgetragen oder gelöscht, rücken die Nummern nach.
const byDate = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.created - b.created);
function belegMap(entries) {
  const map = new Map(), count = {};
  for (const e of [...entries].sort(byDate)) {
    const y = yearOf(e.date);
    count[y] = (count[y] || 0) + 1;
    map.set(e.id, count[y]);
  }
  return map;
}

// Wendet Änderungen auf einen Stand an. Doppelte oder nicht mehr gültige Änderungen werden übersprungen.
function applyOps(base, ops) {
  let d = clone(base);
  d.entries = d.entries || [];
  d.notes = d.notes || {};
  for (const op of ops) {
    if (op.t === 'add') {
      if (d.start && ymOf(op.e.date) >= d.start && !d.entries.some((e) => e.id === op.e.id)) {
        d.entries.push(op.e);
      }
    } else if (op.t === 'storno') {
      const orig = d.entries.some((e) => e.id === op.e.stornoOf);
      const done = d.entries.some((e) => e.stornoOf === op.e.stornoOf);
      if (orig && !done) d.entries.push(op.e);
    } else if (op.t === 'del') {
      d.entries = d.entries.filter((e) => e.id !== op.id);
    } else if (op.t === 'reset') {
      d = clone(EMPTY);
    } else if (op.t === 'edit') {
      const e = d.entries.find((x) => x.id === op.id);
      if (e && d.start && ymOf(op.e.date) >= d.start) Object.assign(e, { date: op.e.date, text: op.e.text, ein: op.e.ein, aus: op.e.aus, edited: op.e.edited, editedOn: op.e.editedOn });
    } else if (op.t === 'set') {
      d.firma = op.firma;
      if (op.start && !d.entries.some((e) => ymOf(e.date) < op.start)) d.start = op.start;
      if (op.betrag != null && d.start) d.betrag = op.betrag;
    } else if (op.t === 'note') {
      if (op.text) d.notes[op.ym] = op.text; else delete d.notes[op.ym];
    }
  }
  return d;
}

function recompute() {
  S = applyOps(remote ? remote.data : EMPTY, pending);
  if (S.start && view < S.start) view = S.start;
  render();
}

function addOp(op) {
  pending.push(op);
  store.set(bkey('pending'), pending);
  recompute();
  sync();
}

function commitMessage(ops) {
  const pre = book.id === 'kassenbuch' ? '' : book.title + ': ';
  return pre + baseMessage(ops);
}
function baseMessage(ops) {
  if (ops.length > 1) return `${ops.length} Änderungen im ${book.title} (${DEVICE})`;
  const op = ops[0];
  const e = op.e;
  if (op.t === 'add') return `Buchung ${dLong(e.date)}: ${e.text} ${e.ein ? '+' + money(e.ein) : '−' + money(e.aus)} € (${DEVICE})`;
  if (op.t === 'edit') return `Buchung geändert ${dLong(e.date)}: ${e.text} ${e.ein ? '+' + money(e.ein) : '−' + money(e.aus)} € (${DEVICE})`;
  if (op.t === 'del') return `Buchung gelöscht: ${op.beleg ? 'Beleg ' + op.beleg + ', ' : ''}${dLong(op.date)} ${op.text} ${op.betrag} € (${DEVICE})`;
  if (op.t === 'reset') return `${book.title} geleert (${DEVICE})`;
  if (op.t === 'storno') return `${e.text} ${e.ein ? '+' + money(e.ein) : '−' + money(e.aus)} € (${DEVICE})`;
  if (op.t === 'note') return `Notiz ${ymName(op.ym)} (${DEVICE})`;
  return `${book.title}-Einstellungen (${DEVICE})`;
}

async function getRemote() {
  try {
    const f = await repo.getFile(book.path);
    return { data: JSON.parse(f.content), sha: f.sha };
  } catch (e) {
    if (e.status === 404) return { data: clone(EMPTY), sha: null };
    throw e;
  }
}

function setRemote(r) { remote = r; store.set(bkey('remote'), r); }

let syncing = null;
let again = false;
function sync() {
  if (!repo) return Promise.resolve();
  if (syncing) { again = true; return syncing; }
  syncing = doSync().finally(() => {
    syncing = null;
    if (again) { again = false; sync(); }
  });
  return syncing;
}

async function doSync() {
  if (pending.length) status('Speichert …');
  try {
    let fresh = !remote;
    if (!pending.length || fresh) { setRemote(await getRemote()); fresh = true; }
    for (let attempt = 0; pending.length && attempt < 4; attempt++) {
      const ops = pending.slice();
      const next = applyOps(remote.data, ops);
      try {
        const res = await repo.putFile(book.path, JSON.stringify(next, null, 1) + '\n', remote.sha, commitMessage(ops));
        setRemote({ data: next, sha: res.sha });
        pending = pending.slice(ops.length);
        store.set(bkey('pending'), pending);
      } catch (e) {
        if (!e.conflict) throw e;
        setRemote(await getRemote()); // anderes Gerät war schneller: neu laden und eigene Änderungen darauf anwenden
      }
    }
    recompute();
    checkExpiry();
    status(pending.length ? `${pending.length} Änderung(en) warten auf Speicherung` : 'Auf GitHub gespeichert', !!pending.length);
    if (!S.start && !document.querySelector('dialog[open]')) openSet(true);
  } catch (e) {
    recompute();
    if (e.status === 401) { needSetup(errorText(e)); return; }
    status(errorText(e) + (pending.length ? ` ${pending.length} Änderung(en) warten.` : ''), true);
  }
}

/* ---------- Anzeige ---------- */

let stT;
function status(t, bad = false) {
  const s = $('#status');
  s.textContent = t;
  s.classList.toggle('bad', bad);
  clearTimeout(stT);
  if (!bad) stT = setTimeout(() => { s.textContent = ''; }, 5000);
}

const sorted = () => [...S.entries].sort(byDate);
function vortrag(ym) { let v = S.betrag || 0; for (const e of S.entries) if (ymOf(e.date) < ym) v += e.ein - e.aus; return v; }

function render() {
  $('#mon').textContent = ymName(view);
  $('#prev').disabled = !S.start || view <= S.start;
  $('#firma').textContent = S.firma || '—';
  $('#zeit').textContent = ymName(view);
  const waiting = new Set(pending.filter((o) => o.e).map((o) => o.e.id));
  const stornoed = new Set(S.entries.filter((e) => e.stornoOf).map((e) => e.stornoOf));
  const list = sorted().filter((e) => ymOf(e.date) === view);
  const nums = belegMap(S.entries);
  let sal = S.start ? vortrag(view) : 0, ein = 0, aus = 0, firstNeg = null;

  let h = `<tr class="v"><td class="n"></td><td colspan="4" class="l">${S.start ? 'Vortrag:' : 'Noch nicht eingerichtet'}</td><td class="m hwc">${S.start ? money(sal) : ''}</td></tr>`;
  list.forEach((e) => {
    sal += e.ein - e.aus; ein += e.ein; aus += e.aus;
    if (sal < 0 && !firstNeg) firstNeg = e.date;
    let tag = '';
    if (stornoed.has(e.id)) tag = '<span class="tag">storniert</span>';
    if (waiting.has(e.id)) tag += '<span class="tag">noch nicht gespeichert</span>';
    const bel = String(nums.get(e.id) || '');
    h += `<tr class="e${waiting.has(e.id) ? ' wait' : ''}" data-id="${esc(e.id)}"><td class="n hwc">${esc(bel)}</td><td class="dt hwc">${dShort(e.date)}</td>`
      + `<td class="bz"><span class="hwc">${esc(e.text)}</span>${tag}</td>`
      + `<td class="m hwc">${e.ein ? money(e.ein) : ''}</td><td class="m hwc">${e.aus ? money(e.aus) : ''}</td>`
      + `<td class="m hwc${sal < 0 ? ' neg' : ''}">${money(sal)}</td></tr>`;
  });
  const empty = Math.max(3, 22 - list.length);
  // Druck: Zeilenhöhe so wählen, dass das Blatt immer auf eine A4-Seite passt
  const rowsTotal = list.length + empty + 1;
  const budget = document.documentElement.dataset.style === 'cyber' ? 196 : 200; // mm für die Tabellenzeilen auf A4
  const prow = Math.max(3.6, Math.min(8.6, budget / rowsTotal));
  const page = $('#page');
  page.style.setProperty('--prow', prow.toFixed(2) + 'mm');
  page.style.setProperty('--pz', Math.min(1, (budget + 75) / (rowsTotal * prow + 75)).toFixed(3));
  page.style.setProperty('--pfs', Math.max(6, Math.min(11.5, prow * 1.4)).toFixed(1) + 'pt');
  for (let i = 0; i < empty; i++) h += '<tr class="x"><td class="n"></td><td></td><td></td><td></td><td></td><td></td></tr>';
  $('#rows').innerHTML = h;

  $('#sEin').textContent = S.start ? money(ein) : '';
  $('#sAus').textContent = S.start ? money(aus) : '';
  $('#sSal').textContent = S.start ? money(sal) : '';
  $('#sSal').classList.toggle('neg', sal < 0);

  const w = $('#warn');
  w.hidden = !firstNeg;
  if (firstNeg) w.textContent = `${book.stand} wird am ${dLong(firstNeg)} negativ. ${book.neg}`;

  const notes = $('#notes');
  if (document.activeElement !== notes) notes.value = S.notes[view] || '';
  $('#notesP').textContent = S.notes[view] || '';
  renderOverview();
  fitCells($('#page'));

  if (S.start) { let n = 1, y = S.start; while (y < view) { y = ymAdd(y, 1); n++; } $('#pg').textContent = 'Seite ' + n; }
  else $('#pg').textContent = '';
}

// Zahlen, Datum und Belegnummer passen immer ins Kästchen: zu lange Inhalte werden schrittweise kleiner
function fitCells(root = document) {
  for (const td of root.querySelectorAll('td.m, td.n, #rows td.dt')) {
    td.style.fontSize = '';
    if (!td.textContent || td.scrollWidth <= td.clientWidth) continue;
    let size = parseFloat(getComputedStyle(td).fontSize);
    while (td.scrollWidth > td.clientWidth && size > 8) {
      size -= 0.5;
      td.style.fontSize = size + 'px';
    }
  }
}
let fitTimer;
window.addEventListener('resize', () => { clearTimeout(fitTimer); fitTimer = setTimeout(() => fitCells(), 100); });
if (document.fonts) document.fonts.ready.then(() => fitCells());

/* ---------- Übersicht ---------- */

let mode = 'month';
function setMode(m) {
  mode = m;
  $('#page').hidden = m !== 'month';
  $('#ovPage').hidden = m !== 'overview';
  $('#prev').hidden = $('#next').hidden = m !== 'month';
  $('#ov').textContent = m === 'month' ? 'Übersicht' : 'Monatsblatt';
  $('#mon').textContent = m === 'month' ? ymName(view) : 'Übersicht';
  if (m === 'month') render(); else renderOverview();
  fitCells();
}

function renderOverview() {
  $('#oFirmaV').textContent = S.firma || '—';
  if (mode === 'overview') $('#mon').textContent = 'Übersicht';
  const body = $('#ovRows');
  if (!S.start) { body.innerHTML = '<tr><td colspan="5" class="l">Noch nicht eingerichtet</td></tr>'; $('#oStand').textContent = ''; return; }
  let last = ymOf(today());
  for (const e of S.entries) if (ymOf(e.date) > last) last = ymOf(e.date);
  const months = [];
  for (let ym = S.start; ym <= last; ym = ymAdd(ym, 1)) months.push(ym);
  let sal = S.betrag || 0, h = '', year = null, yEin = 0, yAus = 0, yN = 0;
  const yearRow = () => `<tr class="ys"><td>Summe ${year}</td><td class="m">${yN}</td><td class="m hwc">${money(yEin)}</td><td class="m hwc">${money(yAus)}</td><td class="m hwc${sal < 0 ? ' neg' : ''}">${money(sal)}</td></tr>`;
  h += `<tr class="v"><td colspan="4" class="l">Anfangsbestand ${ymName(S.start)}:</td><td class="m hwc">${money(S.betrag || 0)}</td></tr>`;
  for (const ym of months) {
    const y = ym.slice(0, 4);
    if (year && y !== year) { h += yearRow(); yEin = yAus = yN = 0; }
    year = y;
    let ein = 0, aus = 0, n = 0;
    for (const e of S.entries) if (ymOf(e.date) === ym) { ein += e.ein; aus += e.aus; n++; }
    sal += ein - aus; yEin += ein; yAus += aus; yN += n;
    h += `<tr class="o${ym === view ? ' cur' : ''}" data-ym="${ym}"><td class="hwc">${ymName(ym)}</td><td class="m">${n || ''}</td>`
      + `<td class="m hwc">${ein ? money(ein) : ''}</td><td class="m hwc">${aus ? money(aus) : ''}</td><td class="m hwc${sal < 0 ? ' neg' : ''}">${money(sal)}</td></tr>`;
  }
  if (year) h += yearRow();
  body.innerHTML = h;
  $('#oStand').textContent = money(sal) + ' €';
  if (mode === 'overview') fitCells($('#ovPage'));
}

$('#ov').addEventListener('click', () => setMode(mode === 'month' ? 'overview' : 'month'));
$('#ovRows').addEventListener('click', (ev) => {
  const tr = ev.target.closest('tr.o');
  if (!tr) return;
  view = tr.dataset.ym;
  setMode('month');
});
for (const id of ['#oFirma', '#oZeit']) $(id).addEventListener('click', () => openSet(!S.start));

// Umblättern wie im Buch: vorwärts klappt das alte Blatt weg, zurück klappt das vorige Blatt herein
const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
function turn(k) {
  if (mode !== 'month') return;
  const n = ymAdd(view, k);
  if (k < 0 && S.start && n < S.start) return;
  const page = $('#page');
  if (calm()) { view = n; render(); return; }
  for (const g of document.querySelectorAll('.ghost')) g.remove();
  const ghost = page.cloneNode(true);
  ghost.removeAttribute('id');
  for (const el of ghost.querySelectorAll('[id]')) el.removeAttribute('id');
  const gn = ghost.querySelector('textarea');
  if (gn) gn.value = $('#notes').value;
  ghost.classList.add('ghost');
  Object.assign(ghost.style, { top: page.offsetTop + 'px', left: page.offsetLeft + 'px', width: page.offsetWidth + 'px', height: page.offsetHeight + 'px' });
  view = n;
  if (k > 0) {
    ghost.classList.add('out');
    $('#book').append(ghost);
    render();
  } else {
    ghost.classList.add('under');
    $('#book').append(ghost);
    render();
    page.classList.remove('in');
    void page.offsetWidth;
    page.classList.add('in');
    page.addEventListener('animationend', () => page.classList.remove('in'), { once: true });
  }
  ghost.addEventListener('animationend', () => ghost.remove(), { once: true });
  setTimeout(() => ghost.remove(), 900);
}

/* ---------- Bedienung ---------- */

$('#prev').addEventListener('click', () => turn(-1));
$('#next').addEventListener('click', () => turn(1));
document.addEventListener('keydown', (e) => {
  if (document.querySelector('dialog[open]') || /INPUT|TEXTAREA/.test(e.target.tagName)) return;
  if (e.key === 'ArrowLeft') turn(-1);
  if (e.key === 'ArrowRight') turn(1);
});
for (const b of document.querySelectorAll('[data-close]')) b.addEventListener('click', () => b.closest('dialog').close());

// Neue Buchung
let editId = null;
function openNew() {
  if (!S.start) { openSet(true); return; }
  editId = null;
  $('#eTitle').textContent = 'Buchung eintragen';
  $('#eSave').textContent = 'Eintragen';
  const t = today();
  $('#eDat').value = ymOf(t) === view ? t : view + '-01';
  $('#eDat').min = S.start + '-01';
  $('#fE').art.value = book.defArt;
  $('#eBet').value = ''; $('#eTxt').value = ''; $('#eErr').textContent = '';
  belegHint();
  renderSug();
  $('#dE').showModal();
  $('#eTxt').focus();
}
$('#add').addEventListener('click', openNew);
function belegHint() {
  const d = $('#eDat').value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) { $('#eBel').textContent = ''; return; }
  if (editId) { $('#eBel').textContent = 'Die Belegnummer richtet sich nach dem Datum und passt sich beim Speichern an.'; return; }
  const same = S.entries.filter((e) => yearOf(e.date) === yearOf(d));
  const nr = same.filter((e) => e.date <= d).length + 1;
  const later = same.some((e) => e.date > d);
  $('#eBel').textContent = `Beleg-Nr. ${nr}` + (later ? '. Die Belege danach rücken um eins weiter.' : ' wird automatisch vergeben.');
}
$('#eDat').addEventListener('input', belegHint);

// Vorschläge: alle Bezeichnungen, die in diesem Buch schon vorkommen, nach Häufigkeit und zuletzt verwendet.
// Tippen filtert, ein Tipp auf einen Vorschlag setzt die Bezeichnung und, wenn noch leer, Betrag und Art von zuletzt.
function knownTexts() {
  const map = new Map();
  for (const e of [...S.entries].sort(byDate)) {
    if (e.stornoOf || !e.text) continue;
    const key = e.text.trim().toLowerCase();
    const cur = map.get(key) || { text: e.text.trim(), n: 0, last: '' };
    cur.n++; cur.last = e.date; cur.text = e.text.trim(); cur.ein = e.ein; cur.aus = e.aus;
    map.set(key, cur);
  }
  return [...map.values()];
}
function renderSug() {
  const box = $('#eSug');
  const q = $('#eTxt').value.trim().toLowerCase();
  let list = knownTexts().filter((k) => k.text.toLowerCase() !== q);
  if (q) list = list.filter((k) => k.text.toLowerCase().includes(q));
  list.sort((a, b) => {
    if (q) {
      const pa = a.text.toLowerCase().startsWith(q), pb = b.text.toLowerCase().startsWith(q);
      if (pa !== pb) return pa ? -1 : 1;
    }
    return b.n - a.n || (a.last < b.last ? 1 : -1);
  });
  list = list.slice(0, 8);
  box.hidden = !list.length;
  box.innerHTML = list.map((k, i) => `<button type="button" class="chip" data-i="${i}">${esc(k.text)}</button>`).join('');
  box._list = list;
}
$('#eTxt').addEventListener('input', renderSug);
$('#eSug').addEventListener('click', (ev) => {
  const b = ev.target.closest('.chip');
  if (!b) return;
  const k = $('#eSug')._list[+b.dataset.i];
  $('#eTxt').value = k.text;
  if (!$('#eBet').value.trim()) {
    $('#eBet').value = money(k.ein || k.aus);
    $('#fE').art.value = k.ein ? 'ein' : 'aus';
  }
  renderSug();
  $('#eBet').focus();
  $('#eBet').select();
});
$('#fE').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const d = $('#eDat').value, b = parseMoney($('#eBet').value), t = $('#eTxt').value.trim(), art = $('#fE').art.value;
  let err = '';
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) err = 'Bitte ein Datum wählen.';
  else if (ymOf(d) < S.start) err = `Das Datum liegt vor dem ersten Monat des ${book.titleGen}.`;
  else if (!(b > 0)) err = 'Bitte einen Betrag größer 0 eingeben, z. B. 12,50.';
  else if (!t) err = 'Bitte eine Bezeichnung eingeben.';
  if (err) { $('#eErr').textContent = err; return; }
  if (editId) {
    const e = { id: editId, date: d, text: t, ein: art === 'ein' ? b : 0, aus: art === 'aus' ? b : 0, edited: Date.now(), editedOn: DEVICE };
    view = ymOf(d);
    $('#dE').close();
    addOp({ t: 'edit', id: editId, e });
    editId = null;
    return;
  }
  const e = { id: newId(), date: d, text: t, beleg: '', ein: art === 'ein' ? b : 0, aus: art === 'aus' ? b : 0, created: Date.now(), device: DEVICE };
  view = ymOf(d);
  $('#dE').close();
  addOp({ t: 'add', e });
});

// Details und Storno
let cur = null, armed = false, delArmed = false;
$('#rows').addEventListener('click', (ev) => {
  const tr = ev.target.closest('tr');
  if (!tr) return;
  if (tr.classList.contains('x')) { openNew(); return; }
  if (!tr.dataset.id) return;
  cur = S.entries.find((x) => x.id === tr.dataset.id);
  if (!cur) return;
  const ref = cur.stornoOf && S.entries.find((x) => x.id === cur.stornoOf);
  const done = S.entries.some((x) => x.stornoOf === cur.id);
  $('#sTit').textContent = cur.text;
  const rows = [
    ['Datum', dLong(cur.date)],
    ['Art', cur.ein ? book.einS : book.ausS],
    ['Betrag', money(cur.ein || cur.aus) + ' €'],
    ['Beleg-Nr.', `${belegMap(S.entries).get(cur.id)} (${yearOf(cur.date)})`],
    ['Erfasst am', new Date(cur.created).toLocaleString('de-AT') + (cur.device ? ` (${cur.device})` : '')],
  ];
  if (cur.edited) rows.push(['Geändert am', new Date(cur.edited).toLocaleString('de-AT') + (cur.editedOn ? ` (${cur.editedOn})` : '')]);
  $('#sDl').innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join('');
  $('#sInfo').textContent = cur.stornoOf
    ? `Gegenbuchung zu „${ref ? ref.text : '?'}“ vom ${ref ? dLong(ref.date) : '?'}.`
    : done ? 'Diese Buchung wurde bereits storniert.' : 'Stornieren legt eine Gegenbuchung mit heutigem Datum an. Das Original bleibt stehen.';
  const s = $('#sSto');
  s.hidden = !!cur.stornoOf || done;
  s.textContent = 'Stornieren';
  $('#sDel').textContent = 'Löschen';
  armed = false; delArmed = false;
  $('#dS').showModal();
});
$('#sSto').addEventListener('click', () => {
  if (!armed) { armed = true; $('#sSto').textContent = 'Wirklich stornieren?'; return; }
  let d = today();
  if (d < cur.date) d = cur.date;
  const e = { id: newId(), date: d, text: `Storno: ${cur.text} vom ${dShort(cur.date)}`, beleg: '', ein: cur.aus, aus: cur.ein, stornoOf: cur.id, created: Date.now(), device: DEVICE };
  view = ymOf(d);
  $('#dS').close();
  addOp({ t: 'storno', e });
});

$('#sEdit').addEventListener('click', () => {
  if (!cur) return;
  $('#dS').close();
  editId = cur.id;
  $('#eTitle').textContent = 'Buchung bearbeiten';
  $('#eSave').textContent = 'Speichern';
  $('#eDat').value = cur.date;
  $('#eDat').min = S.start + '-01';
  $('#fE').art.value = cur.ein ? 'ein' : 'aus';
  $('#eBet').value = money(cur.ein || cur.aus);
  $('#eTxt').value = cur.text;
  $('#eErr').textContent = '';
  belegHint();
  renderSug();
  $('#dE').showModal();
  $('#eTxt').focus();
});
$('#sDel').addEventListener('click', () => {
  if (!delArmed) { delArmed = true; $('#sDel').textContent = 'Wirklich löschen?'; return; }
  $('#dS').close();
  addOp({ t: 'del', id: cur.id, text: cur.text, beleg: String(belegMap(S.entries).get(cur.id) || ''), date: cur.date, betrag: (cur.ein ? '+' : '−') + money(cur.ein || cur.aus) });
});

// Einstellungen
function openSet(first) {
  const has = S.entries.length > 0;
  $('#cFirma').value = S.firma || '';
  $('#cStart').value = S.start || ymOf(today());
  $('#cBet').value = S.start ? money(S.betrag).replace('−', '-') : '';
  $('#cStart').disabled = false;
  $('#cBet').disabled = false;
  $('#cLock').textContent = has
    ? 'Anfangsbestand und erster Monat lassen sich ändern. Der erste Monat kann nicht nach der ältesten Buchung liegen.'
    : first ? book.firstQ : '';
  $('#cErr').textContent = '';
  $('#cReset').textContent = 'Alle Buchungen löschen';
  $('#cReset').hidden = !has;
  resetArmed = false;
  $('#cExp').value = tokenExpiry();
  $('#cExpInfo').textContent = tokenExpiry() ? '30 Tage vorher erscheint oben ein Hinweis.' : 'Ablaufdatum vom Token eintragen, dann erinnert dich das Kassenbuch rechtzeitig.';
  $('#cConn').textContent = repo ? `Gespeichert in ${repo.owner}/${repo.repo}, Datei ${book.path}` : '';
  if (!$('#dC').open) $('#dC').showModal();
}
for (const id of ['#set', '#hFirma', '#hZeit']) $(id).addEventListener('click', () => openSet(!S.start));
$('#fC').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const op = { t: 'set', firma: $('#cFirma').value.trim() };
  const st = $('#cStart').value, raw = $('#cBet').value.trim(), b = raw ? parseMoney(raw) : 0;
  if (!/^\d{4}-\d{2}$/.test(st)) { $('#cErr').textContent = 'Bitte den ersten Monat wählen.'; return; }
  if (isNaN(b)) { $('#cErr').textContent = 'Anfangsbestand bitte als Betrag eingeben, z. B. 250,00.'; return; }
  const oldest = sorted()[0];
  if (oldest && ymOf(oldest.date) < st) { $('#cErr').textContent = `Es gibt Buchungen vor ${ymName(st)}. Der erste Monat kann höchstens ${ymName(ymOf(oldest.date))} sein.`; return; }
  op.start = st; op.betrag = b;
  if (view < st) view = st;
  $('#dC').close();
  addOp(op);
});
$('#cPin').addEventListener('click', () => {
  showLock('set', () => { $('#app').hidden = false; status('Neue PIN gespeichert'); });
});
let resetArmed = false;
$('#cReset').addEventListener('click', () => {
  if (!resetArmed) { resetArmed = true; $('#cReset').textContent = 'Wirklich alles löschen?'; return; }
  $('#dC').close();
  view = ymOf(today());
  addOp({ t: 'reset' });
});
$('#cOff').addEventListener('click', () => {
  if (pending.length) { $('#cErr').textContent = 'Es warten noch Änderungen auf die Speicherung. Erst wieder verbinden lassen, dann trennen.'; return; }
  store.del('cfg'); for (const b of Object.values(BOOKS)) { store.del(bkey('remote', b)); store.del(bkey('pending', b)); } store.set('noshare', true);
  repo = null; remote = null;
  $('#dC').close();
  needSetup('');
});

// Notizen
$('#notes').addEventListener('change', () => {
  const v = $('#notes').value.trim();
  if ((S.notes[view] || '') === v) return;
  addOp({ t: 'note', ym: view, text: v });
});

// CSV
$('#csv').addEventListener('click', () => {
  const q = (s) => { s = String(s); return /[;"\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const list = sorted().filter((e) => ymOf(e.date) === view);
  let sal = S.start ? vortrag(view) : 0;
  const nums = belegMap(S.entries);
  const lines = [`Beleg-Nr.;Datum;Bezeichnung;${book.ein};${book.aus};Saldo;Erfasst`, ';;Vortrag;;;' + money(sal) + ';'];
  list.forEach((e) => {
    sal += e.ein - e.aus;
    lines.push([nums.get(e.id), dLong(e.date), q(e.text), e.ein ? money(e.ein) : '', e.aus ? money(e.aus) : '', money(sal), new Date(e.created).toLocaleString('de-AT')].join(';'));
  });
  const txt = lines.join('\r\n').replace(/−/g, '-');
  try {
    const url = URL.createObjectURL(new Blob(['﻿' + txt], { type: 'text/csv;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url; a.download = `${book.title}_${view}.csv`;
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    status('CSV für ' + ymName(view) + ' erstellt');
  } catch {
    $('#xTxt').value = txt; $('#dX').showModal(); $('#xTxt').select();
  }
});

$('#print').addEventListener('click', () => window.print());

/* ---------- Aussehen: Cyberpunk (Standard) oder Buch ---------- */

function applyLook(look) {
  document.documentElement.dataset.style = look;
  const meta = document.querySelector('meta[name=theme-color]');
  if (meta) meta.content = look === 'cyber' ? '#07090b' : '#555a5f';
  for (const r of document.querySelectorAll('input[name=look]')) r.checked = r.value === look;
}
applyLook(store.get('look', 'cyber'));
for (const r of document.querySelectorAll('input[name=look]')) {
  r.addEventListener('change', () => { store.set('look', r.value); applyLook(r.value); render(); });
}

/* ---------- Ablauf des GitHub-Tokens ---------- */
// Das Datum kommt von GitHub (wenn mitgeschickt) oder wird unter Einstellungen eingetragen.
// 30 Tage vorher erscheint oben ein Hinweis.

function tokenExpiry() {
  const manual = store.get('tokenExp', '');
  if (manual) return manual;
  const fromGh = repo && repo.tokenExpires ? String(repo.tokenExpires).slice(0, 10) : '';
  return /^\d{4}-\d{2}-\d{2}$/.test(fromGh) ? fromGh : '';
}
function checkExpiry() {
  const el = $('#tokWarn');
  const exp = tokenExpiry();
  if (!exp) { el.hidden = true; return; }
  const days = Math.ceil((new Date(exp + 'T00:00:00') - new Date(today() + 'T00:00:00')) / 86400000);
  if (days > 30) { el.hidden = true; return; }
  el.hidden = false;
  el.textContent = days > 0
    ? `Dein GitHub-Token läuft am ${dLong(exp)} ab (noch ${days} ${days === 1 ? 'Tag' : 'Tage'}). Auf GitHub unter Settings → Developer settings → Fine-grained tokens beim Token „Regenerate token“ wählen, dann hier Einstellungen → Verbindung trennen und mit dem neuen Token verbinden.`
    : `Dein GitHub-Token ist am ${dLong(exp)} abgelaufen. Erstelle auf GitHub einen neuen Token und verbinde dich damit neu.`;
}
$('#cExp').addEventListener('change', () => {
  const v = $('#cExp').value;
  if (v) store.set('tokenExp', v); else store.del('tokenExp');
  checkExpiry();
  $('#cExpInfo').textContent = v ? '30 Tage vorher erscheint oben ein Hinweis.' : '';
});

/* ---------- Bücher wählen ---------- */

function applyLabels() {
  const narrow = window.matchMedia('(max-width: 600px)').matches;
  for (const el of document.querySelectorAll('[data-l]')) {
    const k = el.dataset.l;
    el.textContent = (narrow && el.tagName === 'TH' && book[k + 'K']) || book[k];
  }
  document.title = book.title;
  document.documentElement.dataset.book = book.id;
  $('#eTxt').placeholder = book.ph;
  for (const t of document.querySelectorAll('.tab')) t.setAttribute('aria-selected', String(t.dataset.book === book.id));
}

function historyLink() {
  if (!repo) return;
  $('#history').href = `https://github.com/${encodeURIComponent(repo.owner)}/${encodeURIComponent(repo.repo)}/commits/${encodeURIComponent(repo.branch || 'main')}/${book.path}`;
}

async function switchBook(id) {
  if (!BOOKS[id] || id === book.id) return;
  if (syncing) { status('Speichert noch …'); try { await syncing; } catch { /* Fehler zeigt sync selbst */ } }
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  book = BOOKS[id];
  store.set('book', id);
  remote = store.get(bkey('remote'), null);
  pending = store.get(bkey('pending'), []);
  view = ymOf(today());
  applyLabels();
  historyLink();
  if (mode !== 'month') setMode('month');
  recompute();
  sync();
}
for (const t of document.querySelectorAll('.tab')) t.addEventListener('click', () => switchBook(t.dataset.book));
window.matchMedia('(max-width: 600px)').addEventListener('change', applyLabels);
applyLabels();

/* ---------- PIN-Sperre ---------- */
// Die PIN liegt nur als Prüfsumme auf diesem Gerät, nie im öffentlichen Programmcode und nicht auf GitHub.

const pinBoxes = [...document.querySelectorAll('#pins .pin')];
let lockMode = 'enter', firstPin = null, afterUnlock = null, fails = 0, blockedUntil = 0, forgotArmed = false;

async function hashPin(pin, salt) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':' + pin));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const pinValue = () => pinBoxes.map((b) => b.value).join('');
function clearPins() { for (const b of pinBoxes) b.value = ''; pinBoxes[0].focus(); }

function showLock(m, then) {
  lockMode = m; firstPin = null; afterUnlock = then; forgotArmed = false;
  for (const d of document.querySelectorAll('dialog[open]')) d.close();
  $('#app').hidden = true; $('#setup').hidden = true; $('#lock').hidden = false;
  $('#lock').querySelector('.cover').classList.remove('open');
  $('#lock-owner').textContent = (remote && remote.data && remote.data.firma) || '';
  $('#lock-label').textContent = m === 'set' ? 'Neue PIN festlegen (4 Zeichen)' : 'PIN eingeben';
  $('#lock-submit').textContent = m === 'set' ? 'Weiter' : 'Öffnen';
  $('#lock-forgot').hidden = m === 'set';
  $('#lock-forgot').textContent = 'PIN vergessen?';
  $('#lock-error').textContent = '';
  clearPins();
}

function unlock() {
  fails = 0;
  const cover = $('#lock').querySelector('.cover');
  const done = () => { $('#lock').hidden = true; const f = afterUnlock; afterUnlock = null; if (f) f(); };
  if (calm()) return done();
  cover.classList.add('open');
  setTimeout(done, 520);
}

pinBoxes.forEach((box, i) => {
  box.addEventListener('input', () => {
    const v = box.value;
    if (v.length > 1) { // eingefügt oder automatisch ausgefüllt
      [...v].slice(0, 4 - i).forEach((c, j) => { pinBoxes[i + j].value = c; });
    }
    const next = pinBoxes.findIndex((b) => !b.value);
    if (next === -1) $('#lock-form').requestSubmit(); else if (box.value) pinBoxes[next].focus();
  });
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Backspace' && !box.value && i > 0) { pinBoxes[i - 1].value = ''; pinBoxes[i - 1].focus(); e.preventDefault(); }
  });
  box.addEventListener('focus', () => box.select());
});

$('#lock-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const v = pinValue();
  const err = $('#lock-error');
  if (v.length !== 4) { err.textContent = 'Die PIN hat 4 Zeichen.'; return; }
  if (lockMode === 'set') {
    if (!firstPin) { firstPin = v; $('#lock-label').textContent = 'PIN wiederholen'; err.textContent = ''; clearPins(); return; }
    if (v !== firstPin) { firstPin = null; $('#lock-label').textContent = 'Neue PIN festlegen (4 Zeichen)'; err.textContent = 'Die beiden Eingaben stimmen nicht überein. Bitte neu festlegen.'; clearPins(); return; }
    const salt = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
    store.set('pin', { salt, hash: await hashPin(v, salt) });
    unlock();
    return;
  }
  if (Date.now() < blockedUntil) { err.textContent = 'Zu viele Versuche. Bitte kurz warten.'; clearPins(); return; }
  const p = store.get('pin', null);
  if (p && (await hashPin(v, p.salt)) === p.hash) { err.textContent = ''; unlock(); return; }
  fails++;
  if (fails >= 5) { blockedUntil = Date.now() + 30000; fails = 0; err.textContent = 'Zu viele Versuche. Bitte 30 Sekunden warten.'; }
  else err.textContent = 'Falsche PIN.';
  clearPins();
});

$('#lock-forgot').addEventListener('click', () => {
  if (!forgotArmed) {
    forgotArmed = true;
    $('#lock-forgot').textContent = 'Nochmal tippen: Verbindung und PIN auf diesem Gerät löschen';
    $('#lock-error').textContent = pending.length ? `Achtung: ${pending.length} Änderung(en) sind noch nicht auf GitHub gespeichert und gehen verloren.` : 'Deine Buchungen bleiben auf GitHub. Danach neu verbinden und eine neue PIN festlegen.';
    return;
  }
  for (const k of ['cfg', 'pin']) store.del(k);
  for (const b of Object.values(BOOKS)) { store.del(bkey('remote', b)); store.del(bkey('pending', b)); }
  repo = null; remote = null; pending = [];
  $('#lock').hidden = true;
  needSetup('Neu verbinden, danach legst du eine neue PIN fest.');
});

// Nach einer Minute im Hintergrund sperrt sich das Buch wieder
let hiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { hiddenAt = Date.now(); return; }
  const locked = !$('#lock').hidden;
  if (!locked && repo && store.get('pin', null) && hiddenAt && Date.now() - hiddenAt > 60000) {
    showLock('enter', () => { $('#app').hidden = false; sync(); });
    return;
  }
  if (!locked) sync();
});

/* ---------- Verbindung ---------- */

function needSetup(message) {
  $('#app').hidden = true;
  $('#lock').hidden = true;
  $('#setup').hidden = false;
  $('#setup-hint').textContent = 'Token mit Zugriff auf das Daten-Repo, Recht „Contents: Read and write“.';
  $('#setup-error').textContent = message || '';
}

$('#setup-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const cfg = {
    owner: $('#setup-owner').value.trim(),
    repo: $('#setup-repo').value.trim(),
    token: $('#setup-token').value.trim(),
  };
  if (!cfg.owner || !cfg.repo || !cfg.token) { $('#setup-error').textContent = 'Bitte Konto, Repo und Token eintragen.'; return; }
  const btn = $('#setup-submit');
  btn.disabled = true; btn.textContent = 'Wird verbunden …';
  $('#setup-error').textContent = '';
  const r = new Repo(cfg);
  try {
    await r.init();
    store.set('cfg', cfg);
    store.del('noshare');
    $('#setup-token').value = '';
    if (store.get('pin', null)) connect(r);
    else showLock('set', () => connect(r));
  } catch (e) {
    $('#setup-error').textContent = errorText(e);
  } finally {
    btn.disabled = false; btn.textContent = 'Verbinden';
  }
});

function connect(r) {
  repo = r;
  $('#setup').hidden = true;
  $('#app').hidden = false;
  historyLink();
  recompute();
  sync();
}

async function start() {
  let cfg = store.get('cfg', null);
  if (!cfg || !cfg.token) return needSetup('');
  showLock(store.get('pin', null) ? 'enter' : 'set', () => boot(cfg));
}

async function boot(cfg) {
  const r = new Repo(cfg);
  repo = r;
  $('#setup').hidden = true;
  $('#app').hidden = false;
  recompute();
  try {
    await r.init();
  } catch (e) {
    if (e.status === 401 || e.status === 404) return needSetup(errorText(e));
    status(errorText(e) + ' Du siehst den zuletzt geladenen Stand.', true);
    return;
  }
  connect(r);
}

window.addEventListener('online', () => sync());
setInterval(() => { if (!document.hidden && !document.querySelector('dialog[open]')) sync(); }, 60000);
window.addEventListener('beforeunload', (ev) => { if (pending.length) { ev.preventDefault(); ev.returnValue = ''; } });

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}

start();
