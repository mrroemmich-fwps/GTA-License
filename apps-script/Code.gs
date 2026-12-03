/**
 * G.T.A. — Gaining Traffic Awareness · Class tracker
 * ---------------------------------------------------
 * A Google Apps Script that lives inside its own Google Sheet ("G.T.A. Tracker").
 * It is separate from Avalanche HQ and Basecamp: its own students, PINs and data.
 *
 * Setup (full steps in README.md):
 *   1. Make a new Google Sheet. Extensions → Apps Script. Paste this whole file. Save.
 *   2. Run setup() once (approve the permissions). It makes the tabs and the G.T.A. menu.
 *   3. Deploy → New deployment → Web app · Execute as: Me · Who has access: Anyone.
 *   4. Copy the web app URL into API_URL at the top of index.html.
 *
 * Tabs it makes:
 *   Students  – one row per student: nickname, PIN, class, active, role (student / teacher)
 *   Settings  – tick "Open to students" to open a district on the site
 *   Log       – every attempt: what, score, time, missed questions, confidence, reading tools
 *   Summary   – one row per student (G.T.A. menu → Refresh reports; also refreshes every hour)
 *   Questions – which questions the class misses most
 */

const TOKEN_HOURS = 6;          // how long a sign-in lasts
const MAX_PIN_TRIES = 5;        // wrong PINs before a 5-minute wait
const PASS_RATE = 25 / 30;      // Registry Run pass mark

const TABS = {
  students: ['Student ID', 'Nickname', 'PIN', 'Class', 'Active', 'Role', 'Real test passed', 'Notes'],
  settings: ['District ID', 'District', 'Open to students', 'Notes'],
  log: ['Timestamp', 'Client time', 'Student ID', 'Nickname', 'Class', 'Type', 'Activity', 'District', 'Score', 'Out of', '%', 'Seconds', 'Mode', 'Confidence', 'Reading tools', 'Asked', 'Missed'],
  qtext: ['Question ID', 'Question']
};
const NAMES = { students: 'Students', settings: 'Settings', log: 'Log', summary: 'Summary', questions: 'Questions', qtext: 'Question Text' };
const DISTRICTS = [
  ['licensing', 'Licensing District', true],
  ['sign-street', 'Sign Street', false],
  ['intersections', 'Intersection Plaza', false],
  ['highway', 'Highway Run', false],
  ['share', 'Share the Road', false],
  ['breakdown', 'Breakdown Bay', false],
  ['mock-test', 'Final Mission: Registry Run', false]
];
const CHECKS = [['licensing', 'Licensing'], ['sign-street', 'Sign Street'], ['intersections', 'Intersections'], ['highway', 'Highway'], ['share', 'Share the Road'], ['breakdown', 'Breakdown Bay']];

/* ================= Web app ================= */
function doGet() { return json_({ ok: true, data: 'G.T.A. tracker is running.' }); }

function doPost(e) {
  try {
    const b = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    return json_({ ok: true, data: route_(b) });
  } catch (err) {
    return json_({ ok: false, error: err.message, code: err.code || '' });
  }
}

function route_(b) {
  switch (b.action) {
    case 'config': return { open: openList_() };
    case 'nicknames': return nicknames_();
    case 'login': return login_(b.studentId, b.pin);
    case 'me': { const u = auth_(b.token); return session_(u); }
    case 'record': return record_(auth_(b.token), b);
    case 'confidence': return confidence_(auth_(b.token), b);
    case 'logout': CacheService.getScriptCache().remove('t_' + b.token); return true;
    default: throw err_('Unknown request.');
  }
}

/* ================= Students and sign-in ================= */
function students_() {
  const sh = sheet_('students'), v = sh.getDataRange().getValues(), h = v.shift();
  const c = name => h.indexOf(name);
  return v.map((r, i) => ({
    row: i + 2, id: String(r[c('Student ID')]).trim(), nickname: String(r[c('Nickname')]).trim(), pin: String(r[c('PIN')]).trim(),
    cls: String(r[c('Class')] || '').trim(), active: r[c('Active')] === true || String(r[c('Active')]).toUpperCase() === 'TRUE',
    role: String(r[c('Role')] || 'student').trim().toLowerCase() || 'student', passed: r[c('Real test passed')]
  })).filter(s => s.id && s.nickname);
}

function nicknames_() {
  return students_().filter(s => s.active).map(s => ({ id: s.id, nickname: s.nickname, cls: s.role === 'teacher' ? 'Teachers' : s.cls }));
}

function login_(id, pin) {
  id = String(id || '').trim(); pin = String(pin || '').trim();
  const cache = CacheService.getScriptCache(), fk = 'f_' + id;
  const fails = Number(cache.get(fk) || 0);
  if (fails >= MAX_PIN_TRIES) throw err_('Too many wrong PINs. Wait 5 minutes or ask your teacher.');
  const s = students_().find(x => x.id === id);
  if (!s || !s.active) throw err_('That nickname isn\'t active. Ask your teacher.');
  if (!pin || s.pin !== pin) {
    cache.put(fk, String(fails + 1), 300);
    throw err_('That PIN doesn\'t match. Try again.');
  }
  cache.remove(fk);
  const token = Utilities.getUuid();
  const u = { id: s.id, nickname: s.nickname, cls: s.cls, role: s.role === 'teacher' ? 'teacher' : 'student' };
  cache.put('t_' + token, JSON.stringify(u), TOKEN_HOURS * 3600);
  return Object.assign({ token }, session_(u));
}

function auth_(token) {
  const raw = token && CacheService.getScriptCache().get('t_' + token);
  if (!raw) throw err_('Please sign in again.', 'signin');
  CacheService.getScriptCache().put('t_' + token, raw, TOKEN_HOURS * 3600); // keep it alive while they work
  return JSON.parse(raw);
}

function session_(u) {
  const p = progress_(u.id);
  return { me: { id: u.id, nickname: u.nickname, role: u.role }, open: openList_(), progress: p.progress, history: p.history };
}

function openList_() {
  const v = sheet_('settings').getDataRange().getValues(); v.shift();
  return v.filter(r => r[0] && (r[2] === true || String(r[2]).toUpperCase() === 'TRUE')).map(r => String(r[0]).trim());
}

/* ================= Recording ================= */
function record_(u, b) {
  if (u.role === 'teacher') return { skipped: true };       // teacher previews aren't saved
  const type = clean_(b.type, 20), activity = clean_(b.activity, 60);
  if (!type || !activity) throw err_('Missing activity.');
  const num = x => (x === null || x === undefined || x === '' || isNaN(Number(x))) ? '' : Number(x);
  const score = num(b.score), total = num(b.total);
  const pct = (score !== '' && total) ? Math.round(score / total * 100) : '';
  const list = a => Array.isArray(a) ? a.map(x => clean_(x, 80)).join(', ') : '';
  const row = [new Date(), clean_(b.at, 40), u.id, u.nickname, u.cls || '', type, activity, clean_(b.district, 40),
    score, total, pct, num(b.secs), clean_(b.mode, 20), num(b.confidence), clean_(b.tools, 120), list(b.asked), list(b.missed)];
  const lock = LockService.getScriptLock(); lock.waitLock(10000);
  try {
    sheet_('log').appendRow(row);
    if (b.qtext && typeof b.qtext === 'object') saveQuestionText_(b.qtext);
  } finally { lock.releaseLock(); }
  return { saved: true };
}

function confidence_(u, b) {
  if (u.role === 'teacher') return { skipped: true };
  const sh = sheet_('log'), last = sh.getLastRow(); if (last < 2) return { saved: false };
  const from = Math.max(2, last - 300), v = sh.getRange(from, 1, last - from + 1, TABS.log.length).getValues();
  const cAt = TABS.log.indexOf('Client time'), cId = TABS.log.indexOf('Student ID'), cAct = TABS.log.indexOf('Activity'), cConf = TABS.log.indexOf('Confidence');
  for (let i = v.length - 1; i >= 0; i--) {
    if (String(v[i][cAt]) === String(b.at) && String(v[i][cId]) === u.id && String(v[i][cAct]) === String(b.activity)) {
      sh.getRange(from + i, cConf + 1).setValue(Number(b.confidence) || '');
      return { saved: true };
    }
  }
  return { saved: false };
}

function saveQuestionText_(map) {
  const sh = sheet_('qtext'), have = new Set(sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 1).getValues().map(r => String(r[0])) : []);
  const add = Object.keys(map).filter(k => !have.has(k)).map(k => [clean_(k, 40), clean_(map[k], 300)]);
  if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, 2).setValues(add);
}

/* ================= Progress sent back to the site ================= */
function progress_(id) {
  const rows = logRows_().filter(r => r.id === id);
  const progress = {}, history = [];
  rows.forEach(r => {
    const p = progress[r.activity] || (progress[r.activity] = { attempts: 0, best: null, bestTotal: 0, last: null, secs: 0 });
    p.attempts++; p.last = r.time;
    if (r.type === 'view') p.secs += Number(r.secs) || 0;
    if (r.score !== '' && r.total) {
      if (p.best === null || r.score / r.total > p.best / (p.bestTotal || 1)) { p.best = r.score; p.bestTotal = r.total; }
    }
    if (r.type === 'check' || r.type === 'test') history.push({ activity: r.activity, score: r.score, total: r.total, at: r.time });
  });
  history.reverse();
  return { progress, history: history.slice(0, 40) };
}

function logRows_() {
  const sh = sheet_('log'); if (sh.getLastRow() < 2) return [];
  const v = sh.getRange(2, 1, sh.getLastRow() - 1, TABS.log.length).getValues(), c = n => TABS.log.indexOf(n);
  return v.map(r => ({
    time: r[c('Timestamp')] instanceof Date ? r[c('Timestamp')].toISOString() : String(r[c('Timestamp')]),
    date: r[c('Timestamp')], id: String(r[c('Student ID')]), nickname: r[c('Nickname')], cls: r[c('Class')], type: String(r[c('Type')]),
    activity: String(r[c('Activity')]), district: String(r[c('District')]), score: r[c('Score')] === '' ? '' : Number(r[c('Score')]),
    total: Number(r[c('Out of')]) || 0, secs: r[c('Seconds')], confidence: r[c('Confidence')], tools: String(r[c('Reading tools')] || ''),
    asked: String(r[c('Asked')] || ''), missed: String(r[c('Missed')] || ''), mode: String(r[c('Mode')] || '')
  }));
}

/* ================= Teacher reports ================= */
function refreshReports() {
  const rows = logRows_(), studs = students_().filter(s => s.role !== 'teacher');
  const ss = SpreadsheetApp.getActive();

  // ---- Summary: one row per student
  const head = ['Nickname', 'Class', 'Last active', 'Minutes on site', 'Activities tried']
    .concat(CHECKS.map(c => c[1] + ' check (best %)'))
    .concat(['Registry Runs', 'Registry best', 'Last 2 runs passed', 'Avg confidence (1–4)', 'Reading tools used', 'Real test passed']);
  const out = studs.map(s => {
    const mine = rows.filter(r => r.id === s.id);
    const last = mine.length ? mine[mine.length - 1].date : '';
    const mins = Math.round(mine.reduce((a, r) => a + (Number(r.secs) || 0), 0) / 60);
    const tried = new Set(mine.filter(r => r.type !== 'view').map(r => r.activity)).size;
    const best = act => { const m = mine.filter(r => r.activity === act && r.total); return m.length ? Math.max.apply(null, m.map(r => Math.round(r.score / r.total * 100))) : ''; };
    const runs = mine.filter(r => r.activity === 'mock-test' && r.total);
    const tests = runs.filter(r => r.mode === 'test');
    const last2 = tests.slice(-2);
    const ready = last2.length === 2 && last2.every(r => r.score >= Math.ceil(r.total * PASS_RATE)) ? '✔ Ready' : (tests.length ? 'Not yet' : '');
    const confs = mine.map(r => Number(r.confidence)).filter(x => x > 0);
    const tools = Array.from(new Set(mine.map(r => r.tools).join(', ').split(',').map(t => t.trim()).filter(Boolean))).join(', ');
    return [s.nickname, s.cls, last, mins, tried]
      .concat(CHECKS.map(c => best(c[0] + ':check')))
      .concat([runs.length, runs.length ? (b => b.score + ' / ' + b.total)(runs.reduce((a, r) => r.score / r.total > a.score / a.total ? r : a)) : '', ready,
        confs.length ? Math.round(confs.reduce((a, b) => a + b, 0) / confs.length * 10) / 10 : '', tools, s.passed || '']);
  });
  writeReport_(ss, NAMES.summary, head, out, 'Updated ' + new Date().toLocaleString() + ' · "Last 2 runs passed" counts Registry Runs in Test mode only.');

  // ---- Questions: which ones the class misses most
  const text = {};
  const qt = sheet_('qtext'); if (qt.getLastRow() > 1) qt.getRange(2, 1, qt.getLastRow() - 1, 2).getValues().forEach(r => text[r[0]] = r[1]);
  const asked = {}, missed = {};
  rows.forEach(r => {
    r.asked.split(',').map(x => x.trim()).filter(Boolean).forEach(q => asked[q] = (asked[q] || 0) + 1);
    if (r.type === 'check' || r.type === 'test') r.missed.split(',').map(x => x.trim()).filter(Boolean).forEach(q => missed[q] = (missed[q] || 0) + 1);
  });
  const qs = Object.keys(asked).map(q => [q, q.split('-')[0], text[q] || '', asked[q], missed[q] || 0, Math.round((missed[q] || 0) / asked[q] * 100)])
    .sort((a, b) => b[5] - a[5] || b[3] - a[3]);
  writeReport_(ss, NAMES.questions, ['Question ID', 'Group', 'Question', 'Times asked', 'Times missed', '% missed'], qs, 'Most-missed first — good candidates to reteach.');
}

function writeReport_(ss, name, head, rows, note) {
  const sh = ss.getSheetByName(name) || ss.insertSheet(name);
  sh.clear();
  sh.getRange(1, 1, 1, head.length).setValues([head]).setFontWeight('bold').setBackground('#2b0d4f').setFontColor('#ffffff').setWrap(true);
  if (rows.length) sh.getRange(2, 1, rows.length, head.length).setValues(rows);
  sh.getRange(rows.length + 3, 1).setValue(note).setFontStyle('italic').setFontColor('#666666');
  sh.setFrozenRows(1); sh.setFrozenColumns(1);
}

/* ================= Setup and menu ================= */
function onOpen() {
  SpreadsheetApp.getUi().createMenu('G.T.A.')
    .addItem('Refresh reports', 'refreshReports')
    .addItem('Fill in missing IDs and PINs', 'fillIdsAndPins')
    .addSeparator()
    .addItem('Set up / repair the sheet', 'setup')
    .addToUi();
}

function setup() {
  const ss = SpreadsheetApp.getActive();
  ['students', 'settings', 'log', 'qtext'].forEach(k => {
    let sh = ss.getSheetByName(NAMES[k]);
    if (!sh) sh = ss.insertSheet(NAMES[k]);
    if (sh.getLastRow() === 0) sh.getRange(1, 1, 1, TABS[k].length).setValues([TABS[k]]);
    sh.getRange(1, 1, 1, TABS[k].length).setFontWeight('bold').setBackground('#2b0d4f').setFontColor('#ffffff');
    sh.setFrozenRows(1);
  });
  const st = sheet_('students');
  if (st.getLastRow() < 2) {
    st.getRange(2, 1, 3, 8).setValues([
      ['T01', 'Teacher', '0000', '', true, 'teacher', '', 'Your own sign-in: sees every district, nothing saved. Change the PIN!'],
      ['S001', 'NeonRider', '', 'Period 1', true, 'student', '', 'Example — replace with your students'],
      ['S002', 'SunsetCruiser', '', 'Period 1', true, 'student', '', 'Example']
    ]);
  }
  st.getRange('E2:E500').insertCheckboxes();
  st.getRange('F2:F500').setDataValidation(SpreadsheetApp.newDataValidation().requireValueInList(['student', 'teacher'], true).build());
  st.getRange('C2:C500').setNumberFormat('@');   // keep PINs like 0420 as typed
  const se = sheet_('settings');
  if (se.getLastRow() < 2) se.getRange(2, 1, DISTRICTS.length, 3).setValues(DISTRICTS);
  se.getRange(2, 3, DISTRICTS.length, 1).insertCheckboxes();
  se.getRange(2, 4).setValue('Tick a box to open that district for students. Changes show up the next time a student loads the site.');
  sheet_('log').getRange('A:A').setNumberFormat('yyyy-mm-dd hh:mm');
  ss.setActiveSheet(st);
  fillIdsAndPins();
  // refresh the reports every hour
  ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'refreshReports').forEach(t => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('refreshReports').timeBased().everyHours(1).create();
  refreshReports();
  onOpen();
}

function fillIdsAndPins() {
  const sh = sheet_('students'); if (sh.getLastRow() < 2) return;
  const r = sh.getRange(2, 1, sh.getLastRow() - 1, 5), v = r.getValues();
  const used = new Set(v.map(x => String(x[0])));
  let n = 1;
  v.forEach(x => {
    if (!x[1]) return;                                   // no nickname, skip
    const isNew = !x[0];
    if (isNew) { while (used.has('S' + ('00' + n).slice(-3))) n++; x[0] = 'S' + ('00' + n).slice(-3); used.add(x[0]); }
    if (!x[2]) x[2] = String(Math.floor(1000 + Math.random() * 9000));
    if (isNew || x[4] === '') x[4] = true;              // new students start active (empty checkboxes read as unticked)
  });
  r.setValues(v);
}

/* ================= Helpers ================= */
function sheet_(k) {
  const sh = SpreadsheetApp.getActive().getSheetByName(NAMES[k]);
  if (!sh) throw err_('The tracker sheet isn\'t set up yet. Your teacher needs to run setup.');
  return sh;
}
function clean_(x, max) { return String(x === undefined || x === null ? '' : x).replace(/^[=+\-@]/, "'$&").slice(0, max || 200); }
function err_(msg, code) { const e = new Error(msg); e.code = code || ''; return e; }
function json_(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
