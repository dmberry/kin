/*
 * app.js - the explorer's page: the tab row, the views, and the address (#tab=…&p=…&side=…).
 * Reads window.KIN_DATA (data/family.js, written by tools/export_data.py) through engine.js.
 * A view is a function that returns HTML for <main>; clicks are handled once, on the document.
 */
(function () {
  'use strict';
  var main = document.getElementById('view');

  // A family's records are written in one language (`records:` in kin.yaml) and may carry the same text in others:
  // sections named "Story (en)", a table "Translations (en)" for the wording of facts, title_en on a source, and
  // the family's own list of recurring words (family/translations/en.json). A section may also exist only in a
  // language of its own ("Story (sv)", for text kept as its source has it). A visitor is shown each piece in their
  // language where the record has it, and otherwise as written; `asWritten` notes which language that is.
  function inLanguage(D) {
    var view = window.KinLang ? window.KinLang.code : 'en', from = D.records || 'en';
    var words = view === from ? {} : (D.words || {})[view] || {};
    Object.keys(D.people).forEach(function (id) {
      var p = D.people[id], all = p.tr || {}, own = view === from ? {} : all[view] || {}, map = own.map || {};
      function put(s) { return s == null ? s : map[s] || words[s] || s; }
      p.asWritten = {};
      ['story', 'findings', 'open'].forEach(function (k) {
        if (own[k]) { p[k] = own[k]; return; }
        if (p[k]) { if (view !== from) p.asWritten[k] = from; return; }
        var other = Object.keys(all).filter(function (c) { return all[c][k]; })[0];      // only in a language of its own
        if (other) { p[k] = all[other][k]; if (other !== view) p.asWritten[k] = other; }
      });
      if (view === from) return;
      p.occ = put(p.occ); p.notable = put(p.notable); p.rel = put(p.rel);
      (p.facts || []).forEach(function (f) { f[1] = put(f[1]); f[4] = put(f[4]); });
    });
    if (view === from) return;
    Object.keys(D.sources || {}).forEach(function (sid) { var s = D.sources[sid], own = (s.tr || {})[view] || {}; if (own.title) s.title = own.title; });
    (D.groups || []).forEach(function (g) { g.title = words[g.title] || g.title; g.note = words[g.note] || g.note; });
  }
  function start(D) {
  if (window.KinLang && window.KinLang.add) window.KinLang.add((D.words || {})[window.KinLang.code]);
  inLanguage(D);
  var K = window.KinEngine(D), P = K.people, S = K.sources, TREE_ROOT = K.root && P[K.root] ? K.root : K.ids[0], START = D.start && P[D.start] ? D.start : TREE_ROOT;
  // ROOT is the person relationships are stated from: the one the viewer picked with "This is me" (kept in this
  // browser), or the tree's own root. KNOWN says whether a viewer has picked. Until then nobody is taken to be
  // "you" and the person is named in full: "Eve Stone's great-uncle".
  var picked = null;
  try { picked = localStorage.getItem('kin.me'); } catch (err) { /* private browsing */ }
  var ROOT = picked && P[picked] ? picked : TREE_ROOT, KNOWN = !!(picked && P[picked]);
  D.root = ROOT; D.known = KNOWN;
  var st = { tab: 'overview', p: START, side: 'all', gens: null, sibs: localStorage.getItem('kin.sibs') === '1', q: '', sort: 'name', dir: 1, direct: false, mk: 'bp', g0: null, g1: null, a: ROOT, b: '', folded: {} };
  // A wife whose maiden name was never found goes by her husband's surname, marked as such. Her record is not changed.
  K.ids.forEach(function (id) {
    var p = P[id], h = !p.surname && p.sex === 'F' && K.spouses(id).filter(function (x) { return P[x].surname; })[0];
    if (h) { p.name += ' ' + P[h].surname; p.married = P[h].surname; }
  });
  var rootAnc = K.ancestors(ROOT), CHECKS = K.checks(), HOUSES = K.households();
  // The menu: six sections, and a second row for a section with more than one page. [section, [[tab, label], ...]]
  var MENU = [['Tree', [['pedigree', 'Tree'], ['fan', 'Fan'], ['relation', 'Relationship']]], ['Person', [['person', 'Person']]],
    ['People', [['people', 'Everyone'], ['surnames', 'Surnames'], ['households', 'Households']]], ['Places', [['map', 'Map'], ['places', 'Places of birth'], ['burials', 'Burials']]],
    ['Pictures', [['photos', 'Pictures']]], ['Research', [['research', 'To look up'], ['checks', 'Checks'], ['sources', 'Sources'], ['overview', 'Overview']]]];

  // ---------- helpers ----------
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function yr(s) { var m = /(\d{4})/.exec(String(s || '')); return m ? (/^~/.test(s) ? 'c. ' : '') + m[1] : ''; }
  function life(id) { var p = P[id], b = yr(p.b), d = yr(p.d); return b || d ? (b || '?') + '–' + (d || (p.living ? '' : '?')) : ''; }
  // The town of a birthplace for a box or a list: a hospital or a street address is passed over for the town after it.
  function town(s) {
    var parts = String(s || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean), i = 0;
    while (i < parts.length - 1 && /^\d|\b(hospital|infirmary|maternity|nursing home|workhouse|road|street|lane|avenue|close|crescent|terrace)\b/i.test(parts[i])) i++;
    return parts[i] || '';
  }
  function occ(id) {
    if (P[id].occ) return P[id].occ;
    var f = (P[id].facts || []).filter(function (x) { return x[0] === 'Occupation'; }).pop();
    return f ? f[1].split(',')[0] : '';
  }
  function href(o) { var s = Object.assign({ tab: st.tab, p: st.p, side: st.side }, o), q = 'tab=' + s.tab + '&p=' + encodeURIComponent(s.p); return '#' + q + (s.side !== 'all' ? '&side=' + s.side : ''); }
  function link(id, text) { return P[id] ? '<a href="' + href({ tab: 'person', p: id }) + '">' + esc(text || P[id].name) + '</a>' : esc(text || id); }
  // Names in running text become links to the person's page. A name is read in the setting of the person
  // whose record the text belongs to: their relatives out to three steps, the nearest first, so that
  // "Ben Stone" on Cal's page is his own grandfather and not another of the name.
  var nameCache = {};
  function nameKeys(pid) {
    var p = P[pid], parts = p.name.split(/\s+/), keys = [p.name];
    if (parts.length > 2) { keys.push(parts[0] + ' ' + parts[parts.length - 1]); keys.push(parts.slice(0, -1).join(' ')); }
    if (p.sex === 'F') K.spouses(pid).forEach(function (h) { var hs = P[h].name.split(/\s+/).pop(); keys.push(parts[0] + ' ' + hs); if (parts.length > 2) keys.push(parts.slice(0, -1).join(' ') + ' ' + hs); });
    return keys.filter(function (k) { return k.indexOf(' ') > 0 && k.length > 6; });
  }
  function nameIndex(id) {
    if (nameCache[id]) return nameCache[id];
    var seen = {}, order = [], level = [id], map = {}, near = [];
    seen[id] = 1;
    for (var d = 0; d < 3; d++) {
      var next = [];
      level.forEach(function (x) { K.parents(x).concat(K.spouses(x), K.children(x)).forEach(function (y) { if (y && P[y] && !seen[y]) { seen[y] = 1; order.push(y); next.push(y); } }); });
      level = next;
      if (d === 1) near = order.slice();
    }
    order.forEach(function (pid) { nameKeys(pid).forEach(function (k) { if (!map[k]) map[k] = pid; }); });
    var firsts = {};                                               // a first name alone, where only one close relative has it
    near.forEach(function (pid) { var f = first(pid); (firsts[f] = firsts[f] || []).push(pid); });
    Object.keys(firsts).forEach(function (f) { if (firsts[f].length === 1 && f.length > 3 && f !== first(id) && !map[f]) map[f] = firsts[f][0]; });
    nameKeys(id).forEach(function (k) { delete map[k]; });          // not the person themself
    var keys = Object.keys(map).sort(function (a, b) { return b.length - a.length; });
    var body = keys.map(function (k) { return esc(k).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|'), re = null;
    if (keys.length) {      // a name ends where the letters end, in any alphabet: "Bjørn" is not found inside a longer word
      try { re = new RegExp('(^|[^\\p{L}])(' + body + ')(?![\\p{L}])', 'gu'); } catch (e) { re = new RegExp('(^|[^A-Za-z])(' + body + ')(?![A-Za-z])', 'g'); }
    }
    return (nameCache[id] = { map: map, re: re });
  }
  function linkNames(html, id) {
    var ix = id && P[id] ? nameIndex(id) : null, inA = 0;
    if (!ix || !ix.re || !html) return html || '';
    return html.split(/(<[^>]+>)/).map(function (seg) {
      if (seg.charAt(0) === '<') { if (/^<a[\s>]/i.test(seg)) inA++; else if (/^<\/a>/i.test(seg)) inA = Math.max(0, inA - 1); return seg; }
      if (inA) return seg;
      return seg.replace(ix.re, function (m, pre, name, at, whole) {
        if (name.indexOf(' ') < 0 && /^\s+[A-Z]/.test(whole.slice(at + m.length))) return m;      // a first name that begins a longer name is left alone
        if (name.indexOf(' ') < 0 && /\b(?:St|Saint)\.?\s*$/.test(whole.slice(0, at) + pre)) return m;      // and so is a saint: St Paul's Church
        var pid = ix.map[name.replace(/&#39;/g, "'").replace(/&amp;/g, '&')] || ix.map[name]; if (!pid) return m;
        var all = P[pid].name.split(/\s+/), shown = name.indexOf(' ') < 0 && all.length > 1 ? esc(name + ' ' + all.pop()) : name;      // a first name alone is shown with the surname, if the person has one
        return pre + '<a class="nm-link" href="' + href({ tab: 'person', p: pid }) + '">' + shown + '</a>'; });
    }).join('');
  }
  // Religion: what the record states, else what a baptism shows. A baptism in a parish church is given as
  // Church of England; a chapel or a Catholic church by its own name. Nothing is guessed for the living.
  var FAITHS = [[/\bR\.?C\.?\b|Roman Catholic|Catholic/i, 'Roman Catholic'], [/Wesleyan|Methodist/i, 'Methodist'], [/Baptist (chapel|church|meeting)/i, 'Baptist'],
    [/Congregational|Independent (chapel|church|meeting)/i, 'Congregational'], [/Quaker|Society of Friends|Friends'? Meeting/i, 'Quaker'], [/Presbyterian/i, 'Presbyterian'], [/Unitarian/i, 'Unitarian'], [/Salvation Army/i, 'Salvation Army'], [/Synagogue|Jewish/i, 'Jewish']];
  function faith(id) {
    var p = P[id];
    if (p.rel) return { text: String(p.rel), how: '' };
    if (p.living) return null;
    var bap = (p.facts || []).filter(function (f) { return /^(Baptised|Christened|Confirmed)$/.test(f[0]); });
    for (var i = 0; i < bap.length; i++) for (var j = 0; j < FAITHS.length; j++) if (FAITHS[j][0].test(bap[i][1])) return { text: FAITHS[j][1], how: 'baptised' };
    if (bap.length) return { text: 'Church of England', how: 'baptised' };
    return p.living ? null : { text: 'not known', how: '', none: true };
  }
  function faithHTML(id) { var f = faith(id); return !f ? '' : f.none ? '<span class="dim">not known</span>' : esc(f.text) + (f.how ? ' <span class="dim small">' + f.how + '</span>' : ''); }
  // A person with a recording of their own carries a small loudspeaker wherever their name stands in a list or a box.
  function audioOf(id) { return (P[id].src || []).filter(function (s) { return S[s] && S[s].audio && S[s].who === id; })[0] || null; }
  function sndIcon(id) {
    return !P[id] || !audioOf(id) ? '' : '<svg class="snd" data-play="' + esc(audioOf(id)) + '" role="button" tabindex="0" viewBox="0 0 16 16" width="12" height="12"><title>Play the recording of ' + esc(first(id)) + '. Click again to stop</title>' +
      '<path d="M2 6h2.500L8 3v10L4.500 10H2z"/><path class="line" d="M10.300 5.700a3.200 3.200 0 0 1 0 4.600M12.200 3.900a6 6 0 0 1 0 8.200"/></svg>';
  }
  function linkLife(id) { var l = life(id); return link(id) + sndIcon(id) + (l ? ' <span class="dim small">' + l + '</span>' : ''); }
  function scope() { return K.side(ROOT, st.side); }
  function inScope(id) { var s = scope(); return !s || s.has(id); }
  function sideWord() { return st.side === 'father' ? "father's side" : st.side === 'mother' ? "mother's side" : 'both sides'; }
  function relTo(id) { if (id === ROOT) return KNOWN ? 'you' : ''; var r = K.relationship(ROOT, id); return r ? (KNOWN ? r.text : r.say) : ''; }
  function first(id) { return P[id].name.split(' ')[0]; }
  function twoNames(id) { var n = P[id].name.split(/\s+/); return n.length > 1 ? n[0] + ' ' + n[n.length - 1] : n[0]; }
  function relPhrase(id) { if (id === ROOT) return relTo(id); var r = K.relationship(ROOT, id); return r ? r.say : ''; }
  function setMe(id) {
    ROOT = id && P[id] ? id : TREE_ROOT; KNOWN = !!(id && P[id]);
    D.root = ROOT; D.known = KNOWN;
    try { if (id && P[id]) localStorage.setItem('kin.me', id); else localStorage.removeItem('kin.me'); } catch (err) { /* not kept */ }
    rootAnc = K.ancestors(ROOT);
    render();
  }
  function meButton(id) {      // on a person: say this is you, or take it back
    var kept = null;
    try { kept = localStorage.getItem('kin.me'); } catch (err) { /* none */ }
    if (kept === id) return '<button class="btn" data-me="">Not me</button>';
    return KNOWN && id === ROOT ? '' : '<button class="btn" data-me="' + esc(id) + '">This is me</button>';
  }
  // How sure a fact is. The dot says so when the pointer rests on it, or when it is tapped; the help page explains all four.
  var GRADES = { D: ['Documented', 'read in a record'], P: ['Probable', 'strong evidence, not read in a record'], F: ['Family information', 'what the family or a family tree says'], H: ['Possible', 'some evidence, not proved'] };
  function grade(g) { var w = GRADES[g] || GRADES.F; return '<i class="grade ' + esc(GRADES[g] ? g : 'F') + '" tabindex="0" role="img" aria-label="' + w[0] + ': ' + w[1] + '" data-tip="' + w[0] + ': ' + w[1] + '"></i>'; }
  function standingChip(id) {
    var s = K.standing(id);
    return s === 'record' ? '<span class="chip record" title="At least one citation is to a record set">cites records</span>'
      : s === 'trees' ? '<span class="chip trees" title="Every citation is to a family tree">trees only</span>' : '<span class="chip">no citation</span>';
  }
  function md(text) {
    var out = [], list = false;
    String(text || '').split('\n').forEach(function (ln) {
      var t = esc(ln).replace(/&lt;(https?:\/\/[^\s&]+(?:&amp;[^\s&]+)*)&gt;/g, function (_, u) { return '<a href="' + u + '" target="_blank" rel="noopener noreferrer">record on Ancestry</a>'; })
        .replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\b(S\d{3})\b/g, function (_, s) { return S[s] ? '<span title="' + esc(S[s].title) + '">' + s + '</span>' : s; });
      if (/^\s*- /.test(ln)) { if (!list) { out.push('<ul>'); list = true; } out.push('<li>' + t.replace(/^\s*- /, '') + '</li>'); return; }
      if (list) { out.push('</ul>'); list = false; }
      if (/^###\s/.test(ln)) out.push('<h4>' + t.replace(/^###\s*/, '') + '</h4>');
      else if (ln.trim()) out.push('<p>' + t + '</p>');
    });
    if (list) out.push('</ul>');
    return out.join('');
  }

  // ---------- boxes (pedigree and family strips) ----------
  // The (i) on a box: hovering it shows the person's card, a click holds the card open. Stronger where something is still to look up.
  function infoMark(id) { var n = todos(id).length; return '<b class="todo-i' + (n ? ' has' : '') + '" title="About ' + esc(first(id)) + (n ? ': ' + n + ' to look up' : '') + '">i</b>'; }
  function box(id, cls, style) {
    var p = P[id], o = occ(id), meta = [life(id), town(p.bp)].filter(Boolean).join(' · ');
    var thumb = avatar(id);
    var snd = sndIcon(id), marks = 1 + (p.notable ? 1 : 0) + (snd ? 1 : 0);     // room at the top right: the (i) on every box, then the other marks
    return '<a class="pbox ' + sexClass(id) + ' ' + (K.standing(id) === 'trees' ? 'trees ' : '') + (marks ? 'm' + marks + ' ' : '') + (cls || '') + '" style="' + (style || '') + '" href="' + href({ p: id }) + '" data-card="' + esc(id) + '">' +
      thumb + infoMark(id) + (p.notable ? mark(p.notable, true) : '') + (snd ? snd.replace('class="snd"', 'class="snd at' + (1 + (p.notable ? 1 : 0)) + '"') : '') + '<span class="txt"><span class="nm">' + esc(p.name) + '</span>' + (o ? '<span class="oc">' + esc(o.toLowerCase()) + '</span>' : child(id) ? '' : '<span class="oc unk">job: unknown</span>') + '<span class="dt">' + esc(meta) + '</span></span></a>';
  }
  var MON = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  function longDate(s) {
    s = String(s || '');
    var m = /^(~)?(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?$/.exec(s);
    if (!m) return s;
    return (m[1] ? 'about ' : '') + (m[4] ? +m[4] + ' ' : '') + (m[3] ? MON[+m[3] - 1] + ' ' : '') + m[2];
  }
  // the card shown while the pointer is over a box in the tree
  function cardHTML(id) {
    var p = P[id], rel = relTo(id), o = occ(id), sp = K.spouses(id), kids = K.children(id), rows = '';
    function row(label, text) { if (text) rows += '<dt>' + label + '</dt><dd>' + text + '</dd>'; }
    row('Born', esc([longDate(p.b), p.bp].filter(Boolean).join(', ')));
    row('Died', esc([longDate(p.d), p.dp].filter(Boolean).join(', ')) || (p.living ? 'living' : ''));
    row('Work', esc(o) || (child(id) ? '' : '<span class="dim">unknown</span>'));
    row('Religion', faithHTML(id));
    row('Married', sp.map(function (x) { return link(x); }).join(', '));
    row('Children', kids.length ? kids.length + ': ' + kids.map(function (x) { return link(x, shortName(x, id)); }).join(', ') : '');
    var rec = audioOf(id);
    return '<div class="hc-side">' + avatar(id, 'hc-photo') + (rec ? '<button class="hc-play" data-play="' + esc(rec) + '" title="Play the recording of ' + esc(first(id)) + '" aria-label="Play the recording">▶</button><span class="hc-time"></span>' : '') + '</div>' +
      '<div class="hc-name ' + sexClass(id) + '">' + esc(p.name) + '</div>' + (rel ? '<div class="hc-rel">' + esc(relPhrase(id)) + '</div>' : '') +
      (p.notable ? '<div class="hc-notable">' + mark(p.notable) + ' ' + esc(p.notable) + '</div>' : '') + '<dl>' + rows + '</dl>' + (todos(id).length ? '<div class="hc-todo"><b class="todo-i">i</b> To look up<ul>' + todos(id).slice(0, 3).map(function (x) { return '<li>' + linkNames(esc(x.length > 230 ? x.slice(0, 228) + '…' : x), id) + '</li>'; }).join('') + '</ul>' + (todos(id).length > 3 ? '<span class="dim">and ' + (todos(id).length - 3) + ' more on the person page</span>' : '') + '</div>' : '') + '<div class="hc-foot">' + standingChip(id) + '<span class="dim">' + (p.facts || []).length + ' facts</span></div>';
  }
  // a person's picture, or a blank head and shoulders in the colour of their sex where there is none
  function avatar(id, cls) {
    var p = P[id];
    if (p.photo) return '<img class="thumb ' + (cls || '') + '" src="' + esc(p.photo) + '" alt="">';
    var f = (p.sex || '')[0] === 'F';
    return '<svg class="thumb stub ' + sexClass(id) + ' ' + (cls || '') + '" viewBox="0 0 32 32" aria-hidden="true"><circle class="bg" cx="16" cy="16" r="16"/>' +
      (f ? '<path class="hair" d="M8.6 20.5V12.6C8.6 8 11.8 5 16 5s7.4 3 7.4 7.6v7.9z"/>' : '') +
      '<circle cx="16" cy="12.4" r="5.4"/><path d="M4.5 32c0-7.6 5-12 11.500-12s11.5 4.400 11.5 12z"/></svg>';
  }
  function child(id) {        // died before 14, or is under 14 now: no job to be unknown
    var b = K.year(id), d = K.deathYear(id);
    return !!b && ((d && d - b < 14) || (!d && new Date().getFullYear() - b < 14));
  }
  function todos(id) {        // the bullets of a person's "Open questions"
    return String(P[id].open || '').split('\n').filter(function (l) { return /^\s*- /.test(l); }).map(function (l) { return l.replace(/^\s*- /, '').trim(); });
  }
  // Places and churches the records name, linked to a page about them (family/places.json)
  var PLACE = {}, PLACE_RE = null;
  (D.places || []).forEach(function (pl) { (pl.match || []).forEach(function (m) { PLACE[m.toLowerCase()] = pl; }); });
  if (Object.keys(PLACE).length) {
    PLACE_RE = new RegExp('\\b(' + Object.keys(PLACE).sort(function (a, b) { return b.length - a.length; }).map(function (m) { return m.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }).join('|') + ')\\b', 'gi');
  }
  function placed(text) {       // text made safe, with the places in it as links that open in a new tab
    text = String(text == null ? '' : text);
    if (!PLACE_RE) return esc(text);
    return text.split(PLACE_RE).map(function (part, i) {
      var pl = i % 2 ? PLACE[part.toLowerCase()] : null;
      return pl ? '<a class="pl" href="' + esc(pl.url) + '" target="_blank" rel="noopener noreferrer" title="' + esc(pl.title) + ': opens in a new tab">' + esc(part) + '</a>' : esc(part);
    }).join('');
  }
  // the mark for a notable person: a mortarboard where the note is about learning, a star otherwise
  function mark(note, withTitle) {
    var t = withTitle ? ' title="' + esc(note) + '"' : '';
    if (/universit|college|school|cambridge|oxford|degree|professor|scholar|graduate/i.test(note || '')) {
      return '<svg class="star cap"' + (withTitle ? '' : ' aria-hidden="true"') + ' viewBox="0 0 16 16" width="13" height="13">' + (withTitle ? '<title>' + esc(note) + '</title>' : '') +
        '<path d="M1 6l7-3.500 7 3.500-7 3.500z"/><path class="line" d="M4 7.800v3c0 1 1.800 1.900 4 1.900s4-.9 4-1.900v-3M15 6v4"/></svg>';
    }
    return '<b class="star"' + t + '>★</b>';
  }
  // What is known of a surname (family/surnames.json): the short form for a person's page, the full entry for the Surnames tab
  var NAMES = D.surnames || {};
  function nameLine(id) {
    var n = P[id].surname, d = n && NAMES[n];
    return d ? '<p class="name-def"><b>' + esc(n) + '</b> ' + esc(d.summary) + ' <a href="' + href({ tab: 'surnames' }) + '">More on the name</a></p>' : '';
  }
  function nameEntry(n) {
    var d = NAMES[n];
    function src(x) { return '<span class="dim small"> ' + esc(x.source) + (x.seen ? '; ' + esc(x.seen) : '') + '.</span>'; }
    return '<section class="name-entry"><h3>' + esc(n) + (d.variants && d.variants.length ? ' <span class="dim small">also ' + esc(d.variants.join(', ')) + '</span>' : '') + '</h3>' +
      '<p>' + esc(d.summary) + '</p>' +
      (d.says && d.says.length ? '<h4>What the dictionaries say</h4><ul>' + d.says.map(function (x) { return '<li>' + esc(x.text) + src(x) + '</li>'; }).join('') + '</ul>' : '') +
      (d.where ? '<h4>Where the name was found</h4><ul><li>' + esc(d.where.text) + src(d.where) + '</li></ul>' : '') +
      (d.locally && d.locally.length ? '<h4>Near the family\'s villages</h4><ul>' + d.locally.map(function (x) { return '<li>' + placed(x.text) + src(x) + '</li>'; }).join('') + '</ul>' : '') +
      (d.family ? '<h4>In this tree</h4><p>' + placed(d.family) + '</p>' : '') + '</section>';
  }
  function sexClass(id) { var x = (P[id].sex || '')[0]; return x === 'M' ? 'sx-m' : x === 'F' ? 'sx-f' : ''; }
  function shortName(id, beside) {      // given names only, where the surname is the same as the person's beside them
    var p = P[id], sn = p.surname || '';
    return sn && sn === (P[beside].surname || '') && p.name.slice(-sn.length) === sn ? p.name.slice(0, -sn.length).trim() || p.name : p.name;
  }
  // one generation younger: the child on the line down to the root, or the eldest child; older: the father, or the mother
  function younger(id) { var c = K.children(id); return c.filter(function (x) { return x === ROOT || rootAnc.has(x); })[0] || c[0] || null; }
  function older(id) { var p = P[id]; return (p.f && P[p.f] ? p.f : null) || (p.m && P[p.m] ? p.m : null); }
  function chartStart() {       // with a side chosen and the root in focus, the chart starts from that parent
    if (st.p !== ROOT || st.side === 'all') return st.p;
    return P[ROOT][st.side === 'father' ? 'f' : 'm'] || st.p;
  }

  // ---------- the toolbar under the tab row ----------
  var ICONS = {
    left: 'M10 3 5 8l5 5', right: 'M6 3l5 5-5 5', minus: 'M4 8h8', plus: 'M4 8h8M8 4v8',
    home: 'M2.5 8 8 3l5.5 5M4 7v6h8V7',
    sibs: 'M5.5 6.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM10.8 7a1.7 1.7 0 1 0 0-3.4 1.7 1.7 0 0 0 0 3.4zM2 13c0-2.2 1.6-3.6 3.5-3.6S9 10.8 9 13M10 9.6c2 0 3.6 1.2 3.6 3.4',
    card: 'M2.5 3.5h11v9h-11zM5.5 8.2a1.3 1.3 0 1 0 0-2.6 1.3 1.3 0 0 0 0 2.6zM3.8 11c.2-1.1.9-1.7 1.7-1.7s1.5.6 1.7 1.7M9.5 6.5h2.5M9.5 9h2.5',
    fan: 'M2 12a6 6 0 0 1 12 0zM8 12V6M8 12 3.8 7.8M8 12l4.2-4.2',
    tree: 'M1.5 6.5h3v3h-3zM4.5 8h2M6.5 4v8M6.5 4h2.5M6.5 12h2.5M9 2.5h5v3H9zM9 10.5h5v3H9z'
  };
  function ico(name) { return '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="' + ICONS[name] + '"/></svg>'; }
  function tbtn(icon, tip, attrs, on) { return '<button class="tbtn' + (on ? ' on' : '') + '" title="' + esc(tip) + '" aria-label="' + esc(tip) + '" ' + attrs + '>' + ico(icon) + '</button>'; }
  function tlink(icon, tip, to) { return to ? '<a class="tbtn" title="' + esc(tip) + '" aria-label="' + esc(tip) + '" href="' + to + '">' + ico(icon) + '</a>' : '<span class="tbtn off" title="' + esc(tip) + '">' + ico(icon) + '</span>'; }
  function sideSeg() {
    return '<span class="seg" role="group" aria-label="Side of the family">' + [['all', 'All', 'Both sides of the family'], ['father', 'Father', "Father's side"], ['mother', 'Mother', "Mother's side"]].map(function (o) {
      return '<button data-side="' + o[0] + '" title="' + o[2] + '"' + (st.side === o[0] ? ' class="on"' : '') + '>' + o[1] + '</button>'; }).join('') + '</span>';
  }
  function personTitle(id) { return '<h2>' + esc(P[id].name) + '</h2><span class="dim">' + esc(life(id)) + '</span>' + (relTo(id) ? '<span class="chip rel">' + esc(KNOWN ? relTo(id) : relPhrase(id)) + '</span>' : ''); }
  var SIDED = { map: 1, overview: 1, pedigree: 1, fan: 1, people: 1, checks: 1, households: 1, places: 1, surnames: 1 };
  var tb = { title: '', items: '' };

  var V = {};
  // The help page: what each mark on the site means. Reached by the ? in the top bar.
  V.help = function () {
    function dot(g) { return '<tr><td>' + grade(g) + '<b>' + GRADES[g][0] + '</b></td><td>' + GRADES[g][1] + '</td></tr>'; }
    function key(style, text) { return '<tr><td><i class="key" style="' + style + '"></i></td><td>' + text + '</td></tr>'; }
    return '<h2>What the marks mean</h2>' +
      '<h3>How sure a fact is</h3><p class="lede">Every fact carries a dot. Rest the pointer on a dot, or tap it, to see its meaning.</p>' +
      '<table class="help"><tbody>' + dot('D') + dot('P') + dot('F') + dot('H') + '</tbody></table>' +
      '<p class="small dim">A fact becomes documented only when the record has been seen. Where the evidence allows more than one answer, each is given, the likeliest first. Possible facts are left off the maps.</p>' +
      '<h3>The boxes in the tree</h3><table class="help"><tbody>' +
      key('background:var(--male-soft);border-left:3px solid var(--male)', 'a man') + key('background:var(--female-soft);border-left:3px solid var(--female)', 'a woman') +
      key('border-bottom:3px solid var(--maple)', 'what is known of this person comes only from family trees') +
      key('border-right:3px solid var(--ultra)', 'the line goes further back: click to follow it') + key('border-right:3px dotted var(--verm)', 'the line stops here: no parents are known') +
      key('border:1px dashed var(--grey)', 'a possible parent, not proved') +
      '<tr><td><b class="fold-key">−</b> <b class="fold-key">+</b></td><td>hide a branch of the tree, and bring it back</td></tr>' +
      '<tr><td><b class="todo-i">i</b></td><td>the person\'s card: rest the pointer on it, or click to hold it open. Stronger where something is still to be looked up</td></tr>' +
      '<tr><td><b class="star">★</b></td><td>someone marked as notable</td></tr></tbody></table>' +
      '<h3>Beside a person\'s name</h3><table class="help"><tbody>' +
      '<tr><td><span class="chip record">cites records</span></td><td>at least one fact rests on a record</td></tr>' +
      '<tr><td><span class="chip trees">trees only</span></td><td>every fact rests on family trees</td></tr>' +
      '<tr><td><span class="chip">no citation</span></td><td>nothing is cited yet</td></tr></tbody></table>' +
      '<h3>Who you are</h3><p>Relationships are counted from one person. Press <b>Who are you?</b> and choose yourself, and the site speaks of "your grandmother". Until then it names the person it counts from. The choice is kept in your browser.</p>' +
      '<h3>Places and maps</h3><p>The map shows where people were born, lived or died, keeping to the parts of the world the family lived in. Places further off are counted in words, and <b>Show all</b> brings them in.</p>';
  };

  V.overview = function () {
    var sc = scope(), list = K.ids.filter(inScope);
    var anc = Array.from(rootAnc.keys()).filter(function (id) { return st.side === 'all' || isOnSide(id); });
    var years = anc.map(K.year).filter(Boolean), stand = { record: 0, trees: 0, none: 0 };
    anc.forEach(function (id) { stand[K.standing(id)]++; });
    var rows = K.completeness(ROOT, 10, st.side).filter(function (r, i, a) { return r.found || (a[i - 1] && a[i - 1].found); });
    var names = ['Parents', 'Grandparents', 'Great-grandparents'];
    var bars = rows.map(function (r) {
      var label = st.side === 'all' ? (names[r.gen - 1] || (r.gen - 2) + '× great-grandparents') : (r.gen === 1 ? (st.side === 'father' ? 'Father' : 'Mother') : names[r.gen - 1] || (r.gen - 2) + '× great-grandparents');
      return '<div class="bar-row"><span>' + label + '</span><span class="meter"><i style="width:' + (100 * r.found / r.possible) + '%"></i></span><span>' + r.found + ' of ' + r.possible + '</span></div>';
    }).join('');
    function lineHTML(r) { return '<ol class="line">' + K.line(ROOT, r).map(function (id) { return '<li>' + linkLife(id) + (town(P[id].bp) ? ' <span class="dim small">' + esc(town(P[id].bp)) + '</span>' : '') + '</li>'; }).join('') + '</ol>'; }
    var chk = CHECKS.filter(function (c) { return inScope(c.id); });
    return '<h2>' + esc(D.project) + '</h2><p class="lede">' + (KNOWN ? 'You are ' + esc(P[ROOT].name) + '.' : 'Relationships are given from ' + esc(P[ROOT].name) + ' until you say who you are.') + ' Showing ' + sideWord() + '. Data exported ' + esc(String(D.made).replace('T', ' ')) + '.</p>' +
      '<div class="tiles">' +
      tile(list.length, sc ? 'people on this side' : 'people') + tile(anc.length, 'direct ancestors') + tile(years.length ? Math.min.apply(null, years) : '–', 'earliest birth year') +
      tile(stand.record, 'ancestors citing a record') + tile(stand.trees, 'ancestors resting on trees only') + tile(chk.length, 'checks raised') + '</div>' +
      '<div class="cols"><div><h3>Ancestors found</h3>' + bars + '</div>' +
      '<div><h3>' + (st.side === 'mother' ? 'Mother to mother' : 'Father to father') + '</h3>' + lineHTML(st.side === 'mother' ? 'm' : 'f') +
      (st.side === 'all' ? '<h3>Mother to mother</h3>' + lineHTML('m') : '') + '</div></div>' +
      (function () {
        var marked = K.ids.filter(function (id) { return P[id].notable && inScope(id); }).sort(function (a, b) { return (K.year(a) || 0) - (K.year(b) || 0); });
        return marked.length ? '<h3>Marked as notable</h3><table><tbody>' + marked.map(function (id) {
          return '<tr><td style="white-space:nowrap">' + mark(P[id].notable) + ' ' + linkLife(id) + '</td><td class="dim" style="white-space:nowrap">' + esc(relPhrase(id) || 'related by marriage') + '</td><td>' + esc(P[id].notable) + '</td></tr>'; }).join('') + '</tbody></table>' : '';
      })() +
      '<h3>Surnames among direct ancestors</h3><div class="chips">' + K.surnames(anc).slice(0, 40).map(function (s) { return '<a class="chip" href="' + href({ tab: 'people' }) + '" data-q="' + esc(s.name) + '">' + esc(s.name) + ' ' + s.ids.length + '</a>'; }).join('') + '</div>';
  };
  function tile(n, label) { return '<div class="tile"><b>' + n + '</b><span>' + label + '</span></div>'; }
  function isOnSide(id) {
    var par = P[ROOT][st.side === 'father' ? 'f' : 'm'];
    if (!par) return false;
    return id === par || K.ancestors(par).has(id);
  }

  // The pedigree as a tidy tree: a row for each person at the end of a line, parents centred on
  // their own parents, so a line that stops takes one row and the chart is as tall as the lines
  // that are known. Column width is fitted to the window.
  // The tree's size, kept in this browser: the buttons beside the generations, or two fingers on a touch screen.
  var ZOOM = Math.max(0.5, Math.min(2.5, +localStorage.getItem('kin.zoom') || 1));
  function zoomTo(z, redraw) {
    ZOOM = Math.max(0.5, Math.min(2.5, Math.round(z * 20) / 20));
    try { localStorage.setItem('kin.zoom', ZOOM); } catch (e) { /* not kept */ }
    var ped = main.querySelector('.ped');
    if (redraw) render(true); else if (ped) ped.style.zoom = ZOOM;
  }
  var pinch = null;
  function spread(e) { return Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); }
  main.addEventListener('touchstart', function (e) { pinch = e.touches.length === 2 && e.target.closest && e.target.closest('.ped-wrap') ? { d: spread(e), z: ZOOM } : null; }, { passive: true });
  main.addEventListener('touchmove', function (e) { if (pinch && e.touches.length === 2) { e.preventDefault(); zoomTo(pinch.z * spread(e) / pinch.d); } }, { passive: false });
  main.addEventListener('touchend', function () { if (pinch) { pinch = null; render(true); } });
  V.pedigree = function () {
    var start = chartStart(), depth = 1;
    K.ancestors(start).forEach(function (e) { if (e.gen + 1 > depth) depth = e.gen + 1; });   // how far back this person's lines go
    var small = main.clientWidth < 700;      // a phone: four generations to begin with, and more by the + beside the number
    var gens = st.gens == null ? (small ? Math.min(depth, 4) : depth) : Math.max(1, Math.min(st.gens, depth)), BH = 54, SH = 21, STUB = 18, VG = 5, GAP = 14;
    var avail = Math.max(320, main.clientWidth - 40);
    // A box is as wide as the window allows, and never narrower than the family's names need on two lines: where names
    // run long (a patronymic and a farm) the chart scrolls sideways before it cuts them.
    var lens = K.ids.map(function (id) { return (P[id].name || '').length; }).sort(function (x, y) { return x - y; });
    var need = Math.max(104, Math.min(190, 66 + 3.1 * (lens[Math.floor(lens.length * 0.9)] || 0)));
    var long = (lens[Math.floor(lens.length * 0.9)] || 0) >= 26;      // long names get a third line, in a taller box
    if (long) BH = 66;
    var W = Math.max(need, Math.min(240, Math.floor((avail - (gens - 1) * GAP) / gens)));
    var nodes = [], deepest = 0;
    // each node's height: its own box with its brothers and sisters under it, or its parents' two blocks, whichever is taller
    function measure(id, g) {
      var p = P[id], n = { id: id, g: g }, f = p.f && P[p.f] ? p.f : null, m = p.m && P[p.m] ? p.m : null;
      if (g > deepest) deepest = g;
      n.sibs = st.sibs ? K.siblings(id) : [];
      n.own = BH + VG + n.sibs.length * (SH + 3) + (n.sibs.length ? 4 : 0);
      if (g < gens - 1 && (f || m) && !st.folded[id]) {
        n.up = [f ? measure(f, g + 1) : { stub: 'father not known', g: g + 1, h: STUB + VG }, m ? measure(m, g + 1) : { stub: 'mother not known', g: g + 1, h: STUB + VG }];
        if (p.fg === 'H') n.up[0].maybe = true;          // a possible parent: drawn dashed
        if (p.mg === 'H') n.up[1].maybe = true;
        n.upH = n.up[0].h + n.up[1].h;
      } else {
        n.folded = !!st.folded[id] && !!(f || m) && g < gens - 1;      // this person's ancestors are put away
        n.more = !!(f || m) && !n.folded; n.end = !(f || m); n.upH = 0;
      }
      n.h = Math.max(n.own, n.upH);
      return n;
    }
    function assign(n, top) {
      nodes.push(n);
      if (n.stub) { n.y = top + STUB / 2; return; }
      var cy = top + BH / 2;
      if (n.up) {
        var t = top + (n.h - n.upH) / 2;
        assign(n.up[0], t); assign(n.up[1], t + n.up[0].h);
        cy = (n.up[0].y + n.up[1].y) / 2;
      }
      n.y = Math.max(top + BH / 2, Math.min(cy, top + n.h - n.own + BH / 2));   // room for the siblings under the box
    }
    var rootNode = measure(start, 0);
    assign(rootNode, 0);
    var cols = deepest + 1, width = cols * W + (cols - 1) * GAP, height = rootNode.h, html = '', paths = '', right = 0;
    nodes.forEach(function (n) {
      var x = n.g * (W + GAP);
      if (n.stub) { html += '<span class="pbox empty" style="left:' + x + 'px;top:' + (n.y - STUB / 2) + 'px;width:' + W + 'px;height:' + STUB + 'px">' + n.stub + '</span>'; return; }
      html += box(n.id, (n.id === st.p ? 'focus ' : '') + (n.more ? 'more ' : '') + (n.end ? 'end ' : '') + (n.maybe ? 'maybe' : ''), 'left:' + x + 'px;top:' + (n.y - BH / 2) + 'px;width:' + W + 'px;height:' + BH + 'px;');
      // bottom right of a box with ancestors showing: put them away. In their place, a dashed line and a plus.
      if (n.up) html += '<button class="fold" data-fold="' + esc(n.id) + '" title="Hide the ancestors of ' + esc(P[n.id].name) + '" aria-label="Hide ancestors" style="left:' + (x + W - 15) + 'px;top:' + (n.y + BH / 2 - 15) + 'px">−</button>';
      if (n.folded) {
        paths += '<path class="folded" d="M' + (x + W) + ' ' + n.y + ' H' + (x + W + 30) + '"/>';
        html += '<button class="fold plus" data-fold="' + esc(n.id) + '" title="Show the ancestors of ' + esc(P[n.id].name) + '" aria-label="Show ancestors" style="left:' + (x + W + 30) + 'px;top:' + (n.y - 8) + 'px">+</button>';
        right = Math.max(right, x + W + 48);
      }
      n.sibs.forEach(function (sid, i) {
        var sy = n.y + BH / 2 + 4 + i * (SH + 3);
        html += '<a class="pbox sib ' + sexClass(sid) + '" style="left:' + (x + 8) + 'px;top:' + sy + 'px;width:' + (W - 8) + 'px;height:' + SH + 'px" href="' + href({ p: sid }) + '" data-card="' + esc(sid) + '">' +
          avatar(sid) + infoMark(sid) + '<span class="nm">' + esc(shortName(sid, n.id)) + '</span><span class="dt">' + esc(yr(P[sid].b)) + '</span></a>';
      });
      if (n.sibs.length) paths += '<path class="sibline" d="M' + (x + 3) + ' ' + (n.y + BH / 2) + ' V' + (n.y + BH / 2 + 4 + (n.sibs.length - 1) * (SH + 3) + SH / 2) + '"/>';
      (n.up || []).forEach(function (u) { paths += '<path' + (u.maybe ? ' class="maybe"' : '') + ' d="M' + (x + W) + ' ' + n.y + ' H' + (x + W + GAP / 2) + ' V' + u.y + ' H' + (x + W + GAP) + '"/>'; });
    });
    var kids = K.children(st.p), sibs = K.siblings(st.p), sp = K.spouses(st.p);
    function strip(label, list) { return list.length ? '<div class="strip"><span class="strip-l">' + label + '</span>' + list.map(function (id) { return '<a class="chip" href="' + href({ p: id }) + '">' + esc(P[id].name) + ' <span class="dim">' + esc(life(id)) + '</span></a>'; }).join('') + '</div>' : ''; }
    var note = start !== st.p ? ' Father\'s or mother\'s side starts from ' + esc(P[start].name) + '.' : '';
    var y = younger(st.p), o = older(st.p);
    tb.title = personTitle(st.p);
    tb.items = '<span class="tgroup">' + tlink('left', y ? 'A generation younger: ' + P[y].name + ' (←)' : 'No one younger in the tree', y && href({ p: y })) +
      tlink('right', o ? 'A generation older: ' + P[o].name + ' (→)' : 'No parents in the tree', o && href({ p: o })) + '</span>' +
      '<span class="tgroup stepper" title="Generations shown, of ' + depth + ' in the tree">' + tbtn('minus', 'Fewer generations', 'data-act="gens-" data-n="' + gens + '"' + (gens <= 1 ? ' disabled' : '')) + '<b>' + (gens >= depth ? 'all' : gens) + '</b>' + tbtn('plus', 'More generations', 'data-act="gens+" data-n="' + gens + '" data-max="' + depth + '"' + (gens >= depth ? ' disabled' : '')) + '</span>' +
      '<span class="tgroup stepper" title="Size of the tree">' + tbtn('minus', 'Smaller', 'data-act="zoom-"' + (ZOOM <= 0.5 ? ' disabled' : '')) + '<b>' + Math.round(ZOOM * 100) + '%</b>' + tbtn('plus', 'Larger', 'data-act="zoom+"' + (ZOOM >= 2.5 ? ' disabled' : '')) + '</span>' +
      tbtn('sibs', st.sibs ? 'Hide brothers and sisters' : 'Show brothers and sisters', 'data-act="sibs"', st.sibs) +
      tlink('home', 'Back to ' + P[START].name, st.p !== START && href({ p: START })) +
      tlink('fan', 'Fan chart of this person', href({ tab: 'fan' })) + tlink('card', 'Open this person', href({ tab: 'person' }));
    return (note ? '<p class="dim small">' + note.trim() + '</p>' : '') +
      strip('Children', kids) + (st.sibs ? '' : strip('Brothers and sisters', sibs)) + strip('Married', sp) +
      '<div class="ped-wrap"><div class="ped' + (W < 135 ? ' narrow' : '') + (long ? ' long' : '') + '" style="zoom:' + ZOOM + ';width:' + Math.max(width, right) + 'px;height:' + height + 'px"><svg width="' + Math.max(width, right) + '" height="' + height + '">' + paths + '</svg>' + html + '</div></div>' +
      '<div class="legend"><span><i style="background:var(--male-soft);border-left:3px solid var(--male)"></i>male</span><span><i style="background:var(--female-soft);border-left:3px solid var(--female)"></i>female</span>' +
      '<span><i style="border-bottom:3px solid var(--maple)"></i>cites only family trees</span>' +
      '<span><i style="border-right:3px solid var(--ultra)"></i>line continues, click to follow</span><span><i style="border-right:3px dotted var(--verm)"></i>line stops here</span><span><i style="border:1px dashed var(--grey)"></i>possible parent, not proved</span><span><b class="fold-key">−</b> hide a branch, <b class="fold-key">+</b> bring it back</span><span><b class="todo-i">i</b> hover for details, click to hold them open</span>' +
      (st.sibs ? '<span><i style="opacity:0.6"></i>brother or sister</span>' : '') + '</div>';
  };

  function fanFace(id, x, y, r) {
    var p = P[id], box = 'x="' + (x - r).toFixed(1) + '" y="' + (y - r).toFixed(1) + '" width="' + 2 * r + '" height="' + 2 * r + '"';
    if (p.photo) return '<g class="face"><image href="' + esc(p.photo) + '" ' + box + ' clip-path="url(#fan-face)" preserveAspectRatio="xMidYMid slice"/><circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="' + r + '"/></g>';
    return '<g class="face">' + avatar(id).replace('<svg ', '<svg ' + box + ' ') + '</g>';
  }
  V.fan = function () {
    var start = chartStart(), gens = 7, tab = K.ahnentafel(start, gens), cx = 505, cy = 505, rings = [0, 60, 132, 208, 284, 368, 448, 476, 502], out = '', faces = '';
    function pt(r, a) { return (cx + r * Math.cos(a)).toFixed(1) + ' ' + (cy + r * Math.sin(a)).toFixed(1); }
    for (var n = 2; n < Math.pow(2, gens + 1); n++) {
      var g = Math.floor(Math.log2(n)), i = n - Math.pow(2, g), span = Math.PI / Math.pow(2, g);
      var a0 = Math.PI + i * span, a1 = a0 + span, ri = rings[g], ro = rings[g + 1], id = tab[n];
      if (!id && !tab[Math.floor(n / 2)]) continue;
      var d = 'M' + pt(ri, a0) + ' A' + ri + ' ' + ri + ' 0 0 1 ' + pt(ri, a1) + ' L' + pt(ro, a1) + ' A' + ro + ' ' + ro + ' 0 0 0 ' + pt(ro, a0) + ' Z';
      if (!id) { out += '<path class="none" d="' + d + '"><title>' + (n % 2 ? 'Mother' : 'Father') + ' of ' + esc(P[tab[Math.floor(n / 2)]].name) + ': not in the tree</title></path>'; continue; }
      var s = K.standing(id);
      out += '<path class="' + (s === 'none' ? 'nosrc' : s) + '" data-p="' + esc(id) + '" d="' + d + '"><title>' + esc(P[id].name + ' ' + life(id) + (relTo(id) ? ' · ' + relTo(id) : '')) + '</title></path>';
      if (g <= 5) {
        // a face sits in the outer part of the segment, upright, with the name inside it; further out, only where a photograph is held
        var am = (a0 + a1) / 2, deg = am * 180 / Math.PI, face = g <= 3 || !!P[id].photo, fr = g <= 2 ? 19 : g === 3 ? 18 : g === 4 ? 15 : 12;
        var rf = ro - fr - 4, rm = g <= 3 ? ri + 19 : (face ? (ri + rf - fr) / 2 : (ri + ro) / 2);
        var x = cx + rm * Math.cos(am), y = cy + rm * Math.sin(am);
        if (face) faces += fanFace(id, cx + rf * Math.cos(am), cy + rf * Math.sin(am), fr);
        var rot = g <= 3 ? deg + 90 : (deg > 270 ? deg : deg + 180);
        var name = P[id].name.split(' '), label = g <= 3 ? [name.slice(0, -1).join(' '), name[name.length - 1] + ' ' + (yr(P[id].b) || '')] : [(name[0][0] || '') + ' ' + name[name.length - 1]];
        out += '<text transform="translate(' + x.toFixed(1) + ' ' + y.toFixed(1) + ') rotate(' + rot.toFixed(1) + ')">' + label.map(function (t, k) { return '<tspan x="0" dy="' + (k ? 11 : (label.length > 1 ? -2 : 3)) + '">' + esc(t.length > 22 ? t.slice(0, 21) + '…' : t) + '</tspan>'; }).join('') + '</text>';
      }
    }
    out += faces + fanFace(start, cx, cy - 40, 16);
    var nm = P[start].name.split(' ');
    out += '<text class="c" x="' + cx + '" y="' + (cy - 12) + '">' + esc(nm.slice(0, -1).join(' ')) + '</text><text class="c" x="' + cx + '" y="' + (cy + 1) + '">' + esc(nm[nm.length - 1]) + '</text>';
    tb.title = personTitle(st.p);
    tb.items = tlink('home', 'Back to ' + P[START].name, st.p !== START && href({ p: START })) + tlink('tree', 'Tree of this person', href({ tab: 'pedigree' })) + tlink('card', 'Open this person', href({ tab: 'person' }));
    return '<p class="dim small">Seven generations. The father\'s line is on the left of each pair. Click a segment to move the fan to that person, double click to open their page.</p>' +
      '<svg class="fan" viewBox="0 0 1010 515" style="max-width:1180px;width:100%"><defs><clipPath id="fan-face" clipPathUnits="objectBoundingBox"><circle cx=".5" cy=".5" r=".5"/></clipPath></defs>' + out + '</svg>' +
      '<div class="legend"><span><i style="background:var(--ultra-soft)"></i>cites at least one record set</span><span><i style="background:var(--maple-soft)"></i>every citation is to a family tree</span><span><i style="border-style:dashed"></i>not in the tree</span></div>';
  };

  // The documents held for a list of sources: a row of thumbnails, each opening the full image over the page.
  // The player for a recording on a person's page: play, steps back and forward, a bar to drag, the speed,
  // and the transcript, where a click on a line goes to that moment.
  function player(s) {
    var src = S[s], lines = src.lines || [];
    return '<div class="player" data-player="' + esc(s) + '"><div class="pl-deck" title="The sound as it plays: its wave, and its spectrum from 50 Hz to 10 kHz. Click the right-hand panel to switch between bars and a spectrogram"><canvas class="pl-scope" aria-hidden="true"></canvas><canvas class="pl-spec" aria-hidden="true"></canvas></div><div class="pl-row">' +
      '<button class="pl-btn" data-play="' + esc(s) + '" title="Play or pause" aria-label="Play or pause">▶</button>' +
      '<button class="pl-step" data-skip="-10" title="Back 10 seconds">−10s</button><button class="pl-step" data-skip="10" title="Forward 10 seconds">+10s</button><button class="pl-step" data-skip="60" title="Forward a minute">+1m</button>' +
      '<input class="pl-seek" type="range" min="0" max="1000" value="0" step="1" aria-label="Position in the recording">' +
      '<span class="pl-time">0:00 / ' + clock(src.dur) + '</span>' +
      '<select class="pl-rate" title="Speed" aria-label="Speed">' + [0.75, 1, 1.25, 1.5, 2].map(function (r) { return '<option value="' + r + '"' + (r === soundRate ? ' selected' : '') + '>' + r + '×</option>'; }).join('') + '</select></div>' +
      (lines.length ? '<details class="pl-script"><summary>Transcript <span class="dim">' + lines.length + ' lines, made by machine and corrected in part by ear; click a line to hear it</span></summary><div class="pl-lines">' +
        lines.map(function (l, i) { return '<p data-at="' + l[0] + '" data-i="' + i + '"><span class="tc">' + clock(l[0]) + '</span>' + esc(l[1]) + '</p>'; }).join('') + '</div></details>' : '') + '</div>';
  }
  // Documents are listed by kind, in this order, and oldest first within each kind.
  var KINDS = ['Birth', 'Marriage', 'Census', 'Death', 'Other'];
  function docKind(s) {
    var t = (S[s].type || '') + ' ' + (S[s].title || '');
    return /census|1939 register/i.test(t) ? 2 : /birth|bapti/i.test(S[s].title) ? 0 : /marriage|banns/i.test(S[s].title) ? 1 : /death|probate|burial/i.test(t) ? 3 : 4;
  }
  function docDate(s) { var m = /\b1[5-9]\d\d|\b20\d\d/.exec(S[s].title || ''); return String(S[s].date || (m ? m[0] : '9999')); }
  function docsHTML(srcs) {
    var have = srcs.filter(function (s) { return S[s].img; });
    var heard = srcs.filter(function (s) { return S[s].audio; });
    var sound = heard.length ? '<h3>Recordings</h3>' + heard.map(function (s) {
      return '<div class="rec"><div>' + esc(S[s].title) + '</div>' + player(s) + '</div>';
    }).join('') : '';
    return sound + (have.length ? '<h3>Documents</h3><div class="dockinds">' + KINDS.map(function (name, k) {
      var mine = have.filter(function (s) { return docKind(s) === k; }).sort(function (a, b) { return docDate(a) < docDate(b) ? -1 : docDate(a) > docDate(b) ? 1 : 0; });
      return mine.length ? '<div><h4>' + name + '</h4><div class="docs">' + mine.map(function (s) {
        return '<a class="doc" href="#" data-doc="' + esc(s) + '" title="' + esc(S[s].title) + '"><img src="' + esc(S[s].thumb || S[s].img) + '" alt="" loading="lazy"><span>' + esc(S[s].title) + '</span></a>';
      }).join('') + '</div></div>' : '';
    }).join('') + '</div>' : '');
  }
  // One recording plays at a time, whichever control started it: the loudspeaker beside a name, the button in
  // a card, or the player on a person's page. On the shared page the sound is its own locked file, fetched and opened when first asked for.
  var sound = null, soundUrls = {}, soundRate = 1;
  function soundUrl(s) {
    if (soundUrls[s]) return Promise.resolve(soundUrls[s]);
    if (!/\.enc$/.test(S[s].audio)) {        // unlocked, on this computer: taken whole, because a plain local server gives no byte ranges and the bar could not move
      return fetch(S[s].audio).then(function (r) { if (!r.ok) throw new Error('missing'); return r.blob(); }).then(function (bl) { return (soundUrls[s] = URL.createObjectURL(new Blob([bl], { type: /\.m4a$/i.test(S[s].audio) ? 'audio/mp4' : 'audio/mpeg' }))); });
    }
    var pass = null;
    try { pass = sessionStorage.getItem('kin.pass'); } catch (err) { /* none kept */ }
    if (!pass) return Promise.reject(new Error('locked'));
    return fetch(S[s].audio).then(function (r) { if (!r.ok) throw new Error('missing'); return r.arrayBuffer(); })
      .then(function (buf) { return unlock(buf, pass); })
      .then(function (plain) { return (soundUrls[s] = URL.createObjectURL(new Blob([plain], { type: S[s].audioType || 'audio/mpeg' }))); });
  }
  function clock(n) { n = Math.floor(n || 0); return Math.floor(n / 60) + ':' + ('0' + n % 60).slice(-2); }
  // the recording for s, made ready (and the one before it stopped); resolves with its audio element
  function soundFor(s, fromCard) {
    if (sound && sound.sid === s && sound.ready) return sound.ready;
    soundStop();
    var mine = sound = { sid: s, loading: true, audio: null, card: !!fromCard, ready: null };
    mine.ready = soundUrl(s).then(function (url) {
      var a = mine.audio = new Audio(url);
      a.playbackRate = soundRate;
      mine.loading = false;
      ['play', 'pause', 'timeupdate', 'ended', 'loadedmetadata', 'seeked', 'ratechange'].forEach(function (ev) { a.addEventListener(ev, soundShow); });
      a.addEventListener('playing', function () { tap(a); deckStart(); });
      return new Promise(function (ok) { if (a.readyState >= 1) ok(a); else a.addEventListener('loadedmetadata', function () { ok(a); }, { once: true }); });
    });
    mine.ready.catch(function () { if (sound === mine) sound = null; soundShow(); });
    soundShow();
    return mine.ready;
  }
  function soundStop() { if (sound && sound.audio) sound.audio.pause(); }
  function soundShow() {
    [].forEach.call(document.querySelectorAll('svg.snd[data-play]'), function (i) { i.classList.toggle('on', !!(sound && sound.sid === i.getAttribute('data-play') && (sound.loading || (sound.audio && !sound.audio.paused)))); });
    function glyph(s) { var mine = sound && sound.sid === s; return mine && sound.loading ? '…' : mine && sound.audio && !sound.audio.paused ? '❚❚' : '▶'; }
    var b = document.querySelector('.hc-play'), tm = document.querySelector('.hc-time');
    if (b) {
      var mineC = sound && sound.sid === b.getAttribute('data-play');
      b.textContent = glyph(b.getAttribute('data-play'));
      if (tm) tm.textContent = mineC && sound.audio && (sound.audio.currentTime || !sound.audio.paused) ? clock(sound.audio.currentTime) + ' / ' + clock(sound.audio.duration) : '';
    }
    [].forEach.call(document.querySelectorAll('.player[data-player]'), function (pl) {
      var s = pl.getAttribute('data-player'), mine = sound && sound.sid === s && sound.audio, a = mine ? sound.audio : null;
      pl.querySelector('.pl-btn').textContent = glyph(s);
      var dur = a && isFinite(a.duration) ? a.duration : S[s].dur || 0, at = a ? a.currentTime : 0, seek = pl.querySelector('.pl-seek');
      if (!seek.matches(':active')) seek.value = dur ? Math.round(at / dur * 1000) : 0;
      pl.querySelector('.pl-time').textContent = clock(at) + ' / ' + clock(dur);
      var lines = S[s].lines || [], box = pl.querySelector('.pl-lines');
      if (!box || !lines.length) return;
      var k = -1;
      if (a && (at || !a.paused)) { var lo = 0, hi = lines.length - 1; while (lo <= hi) { var mid = (lo + hi) >> 1; if (lines[mid][0] <= at + 0.05) { k = mid; lo = mid + 1; } else hi = mid - 1; } }
      var was = box.querySelector('p.now'), now = k >= 0 ? box.children[k] : null;
      if (was === now) return;
      if (was) was.classList.remove('now');
      if (now) { now.classList.add('now'); if (pl.querySelector('.pl-script').open && !a.paused) { var top = now.offsetTop - box.offsetTop; if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - 40) box.scrollTop = Math.max(0, top - 40); } }
    });
  }
  // The analysers beside the player, after the ones on the Abliterator site: a phosphor trace of the wave, and the
  // spectrum as bars with falling peak marks or, after a click, as a spectrogram scrolling from the right.
  // They listen to a copy of what the audio element plays (captureStream) where the browser offers one, so the
  // sound itself never passes through Web Audio; elsewhere the element is routed through the analyser.
  var actx = null, analyser = null, tbuf = null, fbuf = null, tapped = null, tapNode = null, routed = [], deckOn = false, peaksHold = [], gram = null, gramLut = null;
  var deckView = 'bars', scopeGain = 1;
  try { if (localStorage.getItem('kin.deck') === 'gram') deckView = 'gram'; } catch (e) { /* private window */ }
  var F0 = 50, FR = 200;                        // 50 Hz to 10 kHz on a log axis: the range of a voice
  function tap(a) {
    try {
      if (!actx) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return;
        actx = new AC();
        analyser = actx.createAnalyser(); analyser.fftSize = 2048; analyser.smoothingTimeConstant = 0.72;
        tbuf = new Float32Array(analyser.fftSize); fbuf = new Float32Array(analyser.frequencyBinCount);
      }
      if (actx.state === 'suspended') actx.resume();
      var cap = a.captureStream || a.mozCaptureStream;
      if (cap) {
        var tracks = cap.call(a).getAudioTracks();
        if (tracks.length && tracks[0] !== tapped) {
          if (tapNode) try { tapNode.disconnect(); } catch (e) { /* already gone */ }
          tapped = tracks[0];
          tapNode = actx.createMediaStreamSource(new MediaStream([tapped]));
          tapNode.connect(analyser);
        }
      } else if (routed.indexOf(a) < 0) {
        routed.push(a);
        var src = actx.createMediaElementSource(a);
        src.connect(analyser); analyser.connect(actx.destination);
      }
    } catch (e) { /* no analyser: the panels stay at rest and the sound plays as before */ }
  }
  function fitCanvas(cv) {
    var dpr = Math.min(window.devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
    var g = cv.getContext('2d'); g.setTransform(dpr, 0, 0, dpr, 0, 0); return { g: g, w: w, h: h };
  }
  function lut() {
    var st = [[0, [7, 9, 12]], [0.3, [32, 30, 92]], [0.55, [123, 47, 190]], [0.78, [227, 164, 60]], [1, [255, 248, 228]]], out = new Uint8ClampedArray(256 * 3);
    for (var v = 0; v < 256; v++) {
      var x = v / 255, i = 1; while (i < st.length - 1 && x > st[i][0]) i++;
      var a = st[i - 1], b = st[i], k = Math.max(0, Math.min(1, (x - a[0]) / (b[0] - a[0])));
      for (var c = 0; c < 3; c++) out[v * 3 + c] = a[1][c] + k * (b[1][c] - a[1][c]);
    }
    return out;
  }
  function level(f0, f1) {                      // the loudest bin between two frequencies, as 0 to 1
    var sr = actx.sampleRate, bins = analyser.frequencyBinCount, k0 = Math.floor(f0 / (sr / 2) * bins), k1 = Math.max(k0 + 1, Math.ceil(f1 / (sr / 2) * bins)), m = -200;
    for (var k = k0; k < k1 && k < bins; k++) m = Math.max(m, fbuf[k]);
    return Math.max(0, Math.min(1, (m + 100) / 75));
  }
  function deckDraw(t) {
    var deck = document.querySelector('.pl-deck');
    if (!deck) return false;
    var pl = deck.closest('.player'), live = !!(analyser && sound && sound.audio && !sound.audio.paused && pl && sound.sid === pl.getAttribute('data-player'));
    var AMBER = '#e3a43c', BLUE = '#5b9cf0', DIM = '#5d6472';
    // the wave
    var s = fitCanvas(deck.querySelector('.pl-scope')), g = s.g, W = s.w, H = s.h;
    g.fillStyle = 'rgba(10, 12, 17, ' + (live ? 0.42 : 1) + ')'; g.fillRect(0, 0, W, H);        // a short afterglow while it plays
    g.strokeStyle = 'rgba(230, 232, 238, 0.10)'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, H / 2 + 0.5); g.lineTo(W, H / 2 + 0.5); g.stroke();
    g.beginPath();
    if (live) {
      analyser.getFloatTimeDomainData(tbuf);
      var n = tbuf.length, start = 0;
      for (var i = 1; i < n / 2; i++) if (tbuf[i - 1] < 0 && tbuf[i] >= 0) { start = i; break; }      // hold the trace still on a rising edge
      var span = n / 2, peak = 0.02;
      for (var j = 0; j < n; j++) peak = Math.max(peak, Math.abs(tbuf[j]));
      scopeGain += (Math.min(12, 0.8 / peak) - scopeGain) * 0.08;                   // a quiet voice still fills the panel; the gain eases so the trace does not pump
      for (var x = 0; x <= W; x++) { var v = tbuf[start + Math.floor(x / W * span)] || 0, y = H / 2 - Math.max(-1, Math.min(1, v * scopeGain)) * H * 0.46; if (x) g.lineTo(x, y); else g.moveTo(x, y); }
    } else {
      for (var x2 = 0; x2 <= W; x2++) { var y2 = H / 2 + Math.sin(x2 / 9 + t / 500) * 1.2; if (x2) g.lineTo(x2, y2); else g.moveTo(x2, y2); }
    }
    g.strokeStyle = AMBER; g.lineWidth = 1.4; g.shadowColor = AMBER; g.shadowBlur = live ? 7 : 2; g.globalAlpha = live ? 1 : 0.45; g.stroke();
    g.shadowBlur = 0; g.globalAlpha = 1;
    // the spectrum
    var cv = deck.querySelector('.pl-spec'), s2 = fitCanvas(cv), h = s2.g, SW = s2.w, SH = s2.h;
    if (live) analyser.getFloatFrequencyData(fbuf);
    if (deckView === 'gram') {
      if (!gramLut) gramLut = lut();
      var dpr = cv.width / Math.max(1, SW), GW = cv.width, GH = cv.height;
      if (!gram || gram.width !== GW || gram.height !== GH) { gram = document.createElement('canvas'); gram.width = GW; gram.height = GH; var g0 = gram.getContext('2d'); g0.fillStyle = '#07090c'; g0.fillRect(0, 0, GW, GH); }
      var gg = gram.getContext('2d');
      if (live) {
        var col = Math.max(1, Math.round(dpr));
        gg.drawImage(gram, -col, 0);
        var img = gg.createImageData(col, GH);
        for (var yy = 0; yy < GH; yy++) {
          var lv = Math.round(level(F0 * Math.pow(FR, 1 - (yy + 1) / GH), F0 * Math.pow(FR, 1 - yy / GH)) * 255);
          for (var xx = 0; xx < col; xx++) { var o = (yy * col + xx) * 4; img.data[o] = gramLut[lv * 3]; img.data[o + 1] = gramLut[lv * 3 + 1]; img.data[o + 2] = gramLut[lv * 3 + 2]; img.data[o + 3] = 255; }
        }
        gg.putImageData(img, GW - col, 0);
      }
      h.save(); h.setTransform(1, 0, 0, 1, 0, 0); h.drawImage(gram, 0, 0); h.restore();
      h.fillStyle = DIM; h.font = '8px ui-monospace, Menlo, monospace';
      [100, 1000].forEach(function (f) { var y3 = (1 - Math.log(f / F0) / Math.log(FR)) * SH; h.fillRect(0, y3, 7, 1); h.fillText(f >= 1000 ? f / 1000 + 'k' : f, 9, y3 + 3); });
    } else {
      h.fillStyle = '#0a0c11'; h.fillRect(0, 0, SW, SH);
      var nb = Math.max(24, Math.min(56, Math.floor(SW / 6))), bw = SW / nb;
      for (var b = 0; b < nb; b++) {
        var l2 = live ? level(F0 * Math.pow(FR, b / nb), F0 * Math.pow(FR, (b + 1) / nb)) : 0.03 + 0.02 * (1 + Math.sin(b * 0.7 + t / 400));
        peaksHold[b] = Math.max(l2, (peaksHold[b] || 0) - 0.01);
        var bh = l2 * (SH - 6), grad = h.createLinearGradient(0, SH, 0, SH - Math.max(1, bh));
        grad.addColorStop(0, BLUE); grad.addColorStop(1, AMBER);
        h.fillStyle = grad; h.globalAlpha = live ? 0.92 : 0.35; h.fillRect(b * bw + 0.5, SH - bh, Math.max(1, bw - 1.5), bh);
        h.globalAlpha = 0.9; h.fillStyle = AMBER; h.fillRect(b * bw + 0.5, SH - peaksHold[b] * (SH - 6) - 2, Math.max(1, bw - 1.5), 1.2);
      }
      h.globalAlpha = 1; h.fillStyle = DIM; h.font = '8px ui-monospace, Menlo, monospace';
      [100, 1000].forEach(function (f) { var x3 = Math.log(f / F0) / Math.log(FR) * SW; h.fillRect(x3, 0, 1, 9); h.fillText(f >= 1000 ? f / 1000 + 'k' : f, x3 + 3, 8); });
    }
    return live;
  }
  function deckStart() {
    if (deckOn) return;
    deckOn = true;
    (function frame(t) {
      var live = deckDraw(t);
      if (live || (document.querySelector('.pl-deck') && sound && sound.audio && !sound.audio.paused)) requestAnimationFrame(frame);
      else { deckOn = false; }
    })(performance.now());
  }
  document.addEventListener('click', function (e) {
    if (!e.target.matches || !e.target.matches('.pl-spec')) return;
    deckView = deckView === 'gram' ? 'bars' : 'gram';
    try { localStorage.setItem('kin.deck', deckView); } catch (err) { /* private window */ }
    deckDraw(performance.now());
  });
  new MutationObserver(function () { if (document.querySelector('.pl-deck canvas') && !deckOn) deckDraw(performance.now()); }).observe(document.body, { childList: true, subtree: true });
  function failed(el) { if (el) el.title = 'Could not open the recording. Reload the page and try again'; }
  document.addEventListener('click', function (e) {
    var el = e.target.closest ? e.target.closest('[data-play], [data-skip], .pl-lines p[data-at]') : null;
    if (!el) return;
    e.preventDefault();
    var pl = el.closest('.player'), s = el.getAttribute('data-play') || (pl && pl.getAttribute('data-player'));
    if (!s || !S[s]) return;
    var mine = sound && sound.sid === s && sound.audio;
    if (el.hasAttribute('data-play')) {
      if (mine) { if (sound.audio.paused) sound.audio.play(); else sound.audio.pause(); return soundShow(); }
      return soundFor(s, !!el.closest('.hovercard')).then(function (a) { return a.play(); }).catch(function () { failed(el); });
    }
    soundFor(s).then(function (a) {
      if (el.hasAttribute('data-skip')) a.currentTime = Math.max(0, Math.min((a.duration || 0) - 0.2, a.currentTime + (+el.getAttribute('data-skip'))));
      else { a.currentTime = +el.getAttribute('data-at'); if (a.paused) a.play(); }
      soundShow();
    }).catch(function () { failed(el); });
  });
  document.addEventListener('input', function (e) {          // dragging the bar
    if (!e.target.matches || !e.target.matches('.pl-seek')) return;
    var s = e.target.closest('.player').getAttribute('data-player'), frac = e.target.value / 1000;
    soundFor(s).then(function (a) { a.currentTime = frac * (a.duration || 0); soundShow(); }).catch(function () { failed(e.target); });
  });
  document.addEventListener('change', function (e) {
    if (!e.target.matches || !e.target.matches('.pl-rate')) return;
    soundRate = +e.target.value || 1;
    if (sound && sound.audio) sound.audio.playbackRate = soundRate;
  });
  document.addEventListener('keydown', function (e) { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('svg.snd[data-play]')) { e.preventDefault(); e.target.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true })); } });
  // On the shared page a scan is its own locked file: the thumbnail shows at once and the scan replaces it when it has been opened.
  function showDoc(s) {
    var caption = esc(s) + ' · ' + esc(S[s].title), v = showPicture(S[s].thumb || S[s].img, caption), im = v.querySelector('img');
    if (!S[s].thumb) return;
    v.classList.add('waiting');
    Promise.resolve(picUrl(S[s])).then(function (u) { im.src = u; v.classList.remove('waiting'); }).catch(function () { v.classList.remove('waiting'); v.querySelector('.dim').textContent = ' · the full scan could not be opened'; });
  }
  // Group photographs: who is in each, in order, with links; shown on the page of everyone in the picture.
  var GROUPS = (D.groups || []).filter(function (g) { return g.img; }), picUrls = {};
  function groupCaption(g) {
    var who = (g.people || []).map(function (x) { return P[x] ? link(x) : esc(x); }), all = who.concat(g.others ? [esc(g.others)] : []).join(', ');
    return '<b>' + esc(g.title || 'Picture') + '</b>' + (g.date ? ', ' + esc(g.date) : '') + (g.where ? ', ' + esc(g.where) : '') +
      (all ? '. ' + (g.place ? 'Connected with' : g.order ? esc(g.order.charAt(0).toUpperCase() + g.order.slice(1)) : 'In the picture') + ': ' + all : '') +
      (g.by && P[g.by] ? '. Taken' + (g.byNote ? ', ' + esc(g.byNote) + ',' : '') + ' by ' + link(g.by) : '') + '.' + (g.note ? ' ' + esc(g.note) : '');
  }
  // A photograph's address: the file itself on this computer; on the shared page its own locked file, fetched and opened when first shown.
  function picUrl(g) {
    if (picUrls[g.img]) return Promise.resolve(picUrls[g.img]);
    if (!/\.enc$/.test(g.img)) return Promise.resolve(picUrls[g.img] = g.img);
    var pass = null;
    try { pass = sessionStorage.getItem('kin.pass'); } catch (err) { /* none kept */ }
    if (!pass) return Promise.reject(new Error('locked'));
    var job = fetch(g.img).then(function (r) { if (!r.ok) throw new Error('missing'); return r.arrayBuffer(); })
      .then(function (buf) { return unlock(buf, pass); }).then(function (plain) { return URL.createObjectURL(new Blob([plain], { type: 'image/jpeg' })); });
    return (picUrls[g.img] = job).then(function (u) { return (picUrls[g.img] = u); });
  }
  function figureHTML(g) {
    return '<figure class="photo"><a href="#" data-group="' + GROUPS.indexOf(g) + '"><img data-pic="' + GROUPS.indexOf(g) + '" alt="' + esc(g.title || '') + '"></a><figcaption>' + groupCaption(g) + '</figcaption></figure>';
  }
  function fillPicture(im) {
    var g = GROUPS[+im.getAttribute('data-pic')];
    if (!g || im.dataset.wait) return;
    im.dataset.wait = '1';
    Promise.resolve(picUrl(g)).then(function (u) { im.src = u; }).catch(function () { im.alt = 'This picture could not be opened'; });
  }
  var near = window.IntersectionObserver ? new IntersectionObserver(function (seen) {
    seen.forEach(function (x) { if (x.isIntersecting) { near.unobserve(x.target); fillPicture(x.target); } });
  }, { rootMargin: '500px' }) : null;
  function fillPictures() {      // a picture is fetched as it comes near the screen
    [].forEach.call(document.querySelectorAll('img[data-pic]:not([src]):not([data-seen])'), function (im) { im.dataset.seen = '1'; if (near) near.observe(im); else fillPicture(im); });
  }
  new MutationObserver(fillPictures).observe(document.body, { childList: true, subtree: true });
  function photosHTML(id) {
    var mine = GROUPS.filter(function (g) { return (g.people || []).indexOf(id) >= 0 || g.by === id; });
    return mine.length ? '<h3>Pictures</h3><div class="docs photos">' + mine.map(figureHTML).join('') + '</div>' : '';
  }
  // The Pictures tab (photographs, and pictures of places, documents and newspapers): grouped by theme, in the order of
  // the family's list. Three filters narrow it: the kind of picture (`kind:` in groups.json, or a place for `place: true`),
  // a theme, and words found in the caption or the names of the people in it.
  var KINDS = [['photo', 'Photographs'], ['place', 'Places'], ['newspaper', 'Newspapers'], ['document', 'Documents']];
  function kindOf(g) { return g.kind || (g.place ? 'place' : 'photo'); }
  function picWords(g) {
    return [g.title, g.date, g.where, g.note, g.others, g.theme, g.by && !P[g.by] ? g.by : ''].concat((g.people || []).map(function (x) { return P[x] ? P[x].name : x; }))
      .join(' ').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  }
  V.photos = function () {
    var themes = [], at = {}, kinds = {};
    GROUPS.forEach(function (g) { var t = g.theme || 'Others'; if (!at[t]) themes.push(at[t] = { name: t, list: [] }); at[t].list.push(g); kinds[kindOf(g)] = (kinds[kindOf(g)] || 0) + 1; });
    var q = (st.pq || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().split(/\s+/).filter(Boolean);
    function shown(g) { return (!st.pk || kindOf(g) === st.pk) && (st.pt == null || (g.theme || 'Others') === st.pt) && q.every(function (w) { return picWords(g).indexOf(w) >= 0; }); }
    var list = themes.map(function (t) { return { name: t.name, all: t.list.length, list: t.list.filter(shown) }; }), n = list.reduce(function (s, t) { return s + t.list.length; }, 0);
    var many = KINDS.filter(function (k) { return kinds[k[0]]; });
    return '<h2>Pictures</h2><p class="lede">' + GROUPS.length + ' held. A picture also appears on the page of each person named in it.</p>' +
      (GROUPS.length > 1 ? '<div class="tools pic-tools">' +
        (many.length > 1 ? '<span class="seg" role="group" aria-label="Kind of picture"><button data-pk=""' + (!st.pk ? ' class="on"' : '') + '>All</button>' +
          many.map(function (k) { return '<button data-pk="' + k[0] + '"' + (st.pk === k[0] ? ' class="on"' : '') + '>' + k[1] + ' <span class="count">' + kinds[k[0]] + '</span></button>'; }).join('') + '</span>' : '') +
        '<input type="search" id="pq" placeholder="Name, place or words" value="' + esc(st.pq || '') + '" size="22">' +
        (n < GROUPS.length ? '<span>' + n + ' of ' + GROUPS.length + ' shown</span>' : '') + '</div>' : '') +
      (themes.length > 1 ? '<p class="themes">' + list.map(function (t) {
        var on = st.pt === t.name;
        return '<a class="chip record' + (on ? ' on' : '') + (t.list.length ? '' : ' none') + '" href="#" data-ptheme="' + esc(t.name) + '">' + esc(t.name) + ' <span class="dim">' + (t.list.length === t.all ? t.all : t.list.length + ' / ' + t.all) + '</span></a>';
      }).join('') + '</p>' : '') +
      (list.filter(function (t) { return t.list.length; }).map(function (t) {
        return '<h3 class="theme">' + esc(t.name) + ' <span class="dim">' + t.list.length + '</span></h3><div class="docs photos gallery">' + t.list.map(figureHTML).join('') + '</div>';
      }).join('') || '<p class="empty-note">' + (GROUPS.length ? 'No picture fits.' : 'None yet.') + '</p>');
  };
  document.addEventListener('click', function (e) {
    var k = e.target.closest && e.target.closest('[data-pk]'), th = e.target.closest && e.target.closest('[data-ptheme]');
    if (k) { st.pk = k.getAttribute('data-pk') || null; render(true); }
    else if (th) { e.preventDefault(); var name = th.getAttribute('data-ptheme'); st.pt = st.pt === name ? null : name; render(true); }
  });
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-group]');
    if (!a || !GROUPS[+a.getAttribute('data-group')]) return;
    e.preventDefault();
    var g = GROUPS[+a.getAttribute('data-group')];
    Promise.resolve(picUrl(g)).then(function (u) { showPicture(u, groupCaption(g)); }).catch(function () { /* stays closed */ });
  });
  function showPicture(src, captionHTML) {
    var v = document.createElement('div');
    v.className = 'docview';
    v.innerHTML = '<figure><img src="' + esc(src) + '" alt=""><figcaption>' + captionHTML + '<span class="dim"> · click to zoom, Esc or the edge to close</span></figcaption></figure>';
    v.addEventListener('click', function (e) { if (e.target.tagName === 'IMG') v.classList.toggle('zoom'); else if (!e.target.closest('a')) v.remove(); else v.remove(); });
    document.body.appendChild(v);
    return v;
  }
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('[data-doc]');
    if (a && S[a.getAttribute('data-doc')]) { e.preventDefault(); showDoc(a.getAttribute('data-doc')); }
  });
  document.addEventListener('keydown', function (e) { var v = document.querySelector('.docview'); if (v && e.key === 'Escape') v.remove(); });

  // The person page, most wanted first: who they were and when, their family, the story, what is held,
  // then the life in date order, what is still to find, and the working notes folded away at the foot.
  var FACT_ORDER = { Born: 0, Baptised: 1, Died: 8, Buried: 9 }, GRADE_RANK = { D: 0, P: 1, F: 2, H: 3 };
  function factYear(f) { var m = /\b(1[5-9]\d\d|20[0-2]\d)\b/.exec(f[1] || ''); return m ? +m[1] : null; }
  function factSources(f) { return f[3].map(function (s) { return S[s] ? '<span title="' + esc(s) + '">' + esc(S[s].title) + '</span>' : esc(s); }).join('; '); }
  // Working life: every occupation and period of service recorded, in the order of the person's record, which is kept in order of time.
  var WORK = /^(Occupation|Service|Military|Apprenticeship)$/;
  function workHTML(facts) {
    var jobs = facts.filter(function (f) { return WORK.test(f[0]); });
    if (!jobs.length) return '';
    jobs = jobs.map(function (f, i) { return { f: f, y: factYear(f) || 0, i: i }; });      // in order of time; an undated one keeps its place after the one before it
    for (var k = 1; k < jobs.length; k++) if (!jobs[k].y) jobs[k].y = jobs[k - 1].y;
    jobs = jobs.sort(function (a, b) { return a.y - b.y || a.i - b.i; }).map(function (x) { return x.f; });
    return '<h3>Working life</h3><table class="life work"><tbody>' + jobs.map(function (f) {
      var m = /\s*\(((?:about |c\. ?)?(?:1[5-9]\d\d|20[0-2]\d)(?:[–-]\d{2,4})?)\)\s*$/.exec(f[1]), y = m ? m[1] : (factYear(f) && /^\D*\d{4}/.test(f[1]) ? String(factYear(f)) : '');
      var what = m ? f[1].slice(0, m.index) : f[1];
      return '<tr><td class="num yr">' + esc(y) + '</td><td>' + grade(f[2]) + placed(what) + (f[0] !== 'Occupation' ? ' <span class="dim small">' + esc(f[0].toLowerCase()) + '</span>' : '') +
        (f[4] ? '<div class="dim small">' + esc(f[4]) + '</div>' : '') + '</td><td class="small">' + factSources(f) + '</td></tr>';
    }).join('') + '</tbody></table>';
  }
  function lifeHTML(facts) {
    var dated = [], other = [];
    facts = facts.filter(function (f) { return !WORK.test(f[0]); });
    facts.forEach(function (f, i) { var y = factYear(f); (y ? dated : other).push({ f: f, y: y, i: i }); });
    function rank(x) { return GRADE_RANK[x.f[2]] == null ? 2 : GRADE_RANK[x.f[2]]; }
    function exact(x) { return /^\d/.test(x.f[1]) ? 0 : 1; }      // a day or year before a quarter of registration
    dated.sort(function (x, z) { return x.y - z.y || (FACT_ORDER[x.f[0]] == null ? 5 : FACT_ORDER[x.f[0]]) - (FACT_ORDER[z.f[0]] == null ? 5 : FACT_ORDER[z.f[0]]) || x.f[0].localeCompare(z.f[0]) || rank(x) - rank(z) || exact(x) - exact(z) || x.i - z.i; });
    other.sort(function (x, z) { return x.f[0].localeCompare(z.f[0]) || rank(x) - rank(z) || x.i - z.i; });
    function rows(list, withYear) {
      var out = '', k = 0;
      while (k < list.length) {            // entries for the same event in the same year: the best-evidenced one, the rest folded under it
        var head = list[k], same = [];
        for (k++; k < list.length && list[k].f[0] === head.f[0] && list[k].y === head.y; k++) same.push(list[k]);
        var f = head.f;
        out += '<tr>' + (withYear ? '<td class="num yr">' + head.y + '</td>' : '') + '<td style="white-space:nowrap">' + grade(f[2]) + esc(f[0]) + '</td><td>' + placed(f[1]) +
          (f[4] ? '<div class="dim small">' + esc(f[4]) + '</div>' : '') +
          (same.length ? '<details class="more"><summary>' + same.length + ' more ' + (same.length > 1 ? 'entries' : 'entry') + '</summary>' + same.map(function (x) {
            return '<div class="small">' + grade(x.f[2]) + placed(x.f[1]) + ' <span class="dim">' + factSources(x.f) + (x.f[4] ? '. ' + esc(x.f[4]) : '') + '</span></div>'; }).join('') + '</details>' : '') +
          '</td><td class="small">' + factSources(f) + '</td></tr>';
      }
      return out;
    }
    return (dated.length ? '<h3>Life in order</h3><table class="life"><thead><tr><th class="num">Year</th><th>Event</th><th>What is recorded</th><th>Source</th></tr></thead><tbody>' + rows(dated, true) + '</tbody></table>' : '') +
      (other.length ? '<h3>Also recorded</h3><table class="life"><tbody>' + rows(other, false) + '</tbody></table>' : '');
  }
  function educationHTML(id) {      // the best-evidenced entries, each once
    var all = (P[id].facts || []).filter(function (f) { return f[0] === 'Education'; }), best = Math.min.apply(0, all.map(function (f) { return GRADE_RANK[f[2]] == null ? 2 : GRADE_RANK[f[2]]; }));
    all = all.filter(function (f) { return (GRADE_RANK[f[2]] == null ? 2 : GRADE_RANK[f[2]]) === best; }).map(function (f) { return f[1]; });
    return all.filter(function (t, i) { return all.indexOf(t) === i && !all.some(function (u, k) { return k !== i && u.length > t.length && u.indexOf(t.split(',')[0]) >= 0; }); }).map(placed).join('; ');
  }
  function classHTML(id) {
    var c = K.socialClass(id);
    return c ? '<span title="A broad grouping by occupation, after the Registrar General\'s social classes">' + esc(c.name) + '</span>' +
      (c.why === 'own' ? '' : ' <span class="dim small">' + (c.from ? 'from ' + (P[id].sex === 'F' ? 'her ' : P[id].sex === 'M' ? 'his ' : 'their ') + c.why + '’s work, ' + esc(occ(c.from)) : '') + '</span>') : '';
  }
  V.person = function () {
    var id = st.p, p = P[id], rel = relTo(id), o = occ(id);
    function row(label, list) { return list.length ? '<dt>' + label + '</dt><dd>' + list.map(linkLife).join(', ') + '</dd>' : ''; }
    function key(label, text) { return text ? '<dt>' + label + '</dt><dd>' + text + '</dd>' : ''; }
    function cands(list) { return (list || []).filter(function (x) { return P[x]; }); }
    var mine = CHECKS.filter(function (c) { return c.id === id || c.also.indexOf(id) >= 0; });
    var houses = HOUSES.filter(function (h) { return h.members.indexOf(id) >= 0; });
    var srcs = (p.src || []).filter(function (s) { return S[s]; });
    var path = id !== ROOT ? K.path(ROOT, id) : null;
    return '<div class="person-head">' + avatar(id, 'big') +
      '<div class="ph-main"><h2>' + grade(p.grade) + esc(p.name) + sndIcon(id) + noSurname(id) + ' <span class="ph-life">' + esc(life(id)) + '</span></h2>' +
      '<div class="ph-chips">' + (rel ? '<span class="chip rel">' + esc(KNOWN ? rel : relPhrase(id)) + '</span>' : '') + (p.notable ? '<span class="chip notable">' + mark(p.notable) + ' ' + esc(p.notable) + '</span>' : '') + (p.living ? '<span class="chip">living</span>' : '') + standingChip(id) + '</div></div>' +
      '<div class="ph-tools">' + '<a class="btn" href="' + href({ tab: 'pedigree' }) + '">Tree</a><a class="btn" href="' + href({ tab: 'fan' }) + '">Fan</a>' + meButton(id) + '</div></div>' +
      '<div class="pp-top"><dl class="kin">' +
        key('Born', placed([longDate(p.b), p.bp].filter(Boolean).join(', '))) +
        key('Died', placed([longDate(p.d), p.dp].filter(Boolean).join(', ')) || (p.living ? 'living' : '')) +
        key('Work', esc(o) || (child(id) ? '' : '<span class="dim">not known</span>')) + key('Class', classHTML(id)) + key('Education', educationHTML(id)) + key('Religion', faithHTML(id)) + '</dl>' +
      '<dl class="kin">' + row(p.fg === 'H' ? 'Father, possibly' : 'Father', p.f && P[p.f] ? [p.f] : []) + row('Or father', cands(p.fc)) +
        row(p.mg === 'H' ? 'Mother, possibly' : 'Mother', p.m && P[p.m] ? [p.m] : []) + row('Or mother', cands(p.mc)) + row('Married', K.spouses(id)) + row('Children', K.children(id)) + row('Siblings', K.siblings(id)) + '</dl></div>' +
      (p.story ? '<h3>Story' + written(p, 'story') + '</h3><div class="story">' + linkNames(md(p.story), id) + '</div>' : '') +
      ((p.facts || []).length ? linkNames(workHTML(p.facts), id) : '') +
      photosHTML(id) +
      docsHTML(srcs) +
      spotsHTML(id) +
      ((p.facts || []).length ? linkNames(lifeHTML(p.facts), id) : '') +
      (houses.length ? '<h3>Households</h3><table><tbody>' + houses.map(houseRow).join('') + '</tbody></table>' : '') +
      (p.open ? '<h3 id="lookup"><b class="todo-i">i</b> To look up' + written(p, 'open') + '</h3><div class="findings">' + linkNames(md(p.open), id) + '</div>' : '') +
      (mine.length ? '<h3>Checks</h3>' + mine.map(function (c) { return '<p><span class="chip ' + c.level + '">' + esc(c.kind) + '</span> ' + linkNames(esc(c.text), c.id) + '</p>'; }).join('') : '') +
      '<div class="pp-foot">' +
      (p.findings ? '<details><summary>Research notes' + written(p, 'findings') + '</summary><div class="findings">' + linkNames(md(p.findings), id) + '</div></details>' : '') +
      (srcs.length ? '<details><summary>Sources <span class="dim">' + srcs.length + '</span></summary><ul class="small">' + srcs.map(function (s) { return '<li>' + esc(s) + ' · ' + esc(S[s].title) + (K.isTree(s) ? ' <span class="chip trees">tree</span>' : '') + '</li>'; }).join('') + '</ul></details>' : '') +
      (path && path.length > 2 ? '<details><summary>How ' + (KNOWN ? 'you are' : esc(twoNames(ROOT)) + ' is') + ' related</summary>' + pathHTML(path) + '</details>' : '') +
      nameLine(id) + '<p class="dim small">' + esc(id) + '</p></div>';
  };
  function pathHTML(path) { return '<div class="path">' + path.map(function (s, i) { return (i ? '<span class="step">→ ' + esc(s.step) + '</span>' : '') + '<a class="chip" href="' + href({ tab: 'person', p: s.id }) + '">' + esc(P[s.id].name) + '</a>'; }).join('') + '</div>'; }
  function houseRow(h) { return '<tr><td class="num">' + (h.year || '') + '</td><td>' + placed(h.place) + '</td><td class="dim small">' + esc(h.ref) + '</td><td>' + h.members.map(function (m) { return link(m); }).join(', ') + '</td></tr>'; }

  // beside a heading: this text has no translation and is shown in the language it was written in
  var LANGUAGE = { en: 'English', no: 'Norwegian', nb: 'Norwegian', nn: 'Norwegian', sv: 'Swedish', da: 'Danish', de: 'German', fr: 'French', nl: 'Dutch', pl: 'Polish', uk: 'Ukrainian' };
  function written(p, k) { var c = p.asWritten && p.asWritten[k]; return c ? ' <span class="as-written">in ' + (LANGUAGE[c] || c) + ', as written</span>' : ''; }
  function noSurname(id) {
    var c = K.children(id)[0] || K.spouses(id)[0];
    return P[id].surname ? '' : ' <span class="dim small">' + (P[id].married ? '[maiden name unknown]' : '[surname unknown]' + (c ? ', family of ' + link(c) : '')) + '</span>';
  }
  V.people = function () {
    var q = st.q.toLowerCase(), rows = K.ids.filter(inScope).filter(function (id) { return !st.direct || rootAnc.has(id) || id === ROOT; })
      .filter(function (id) { var p = P[id]; return !q || (p.name + ' ' + (p.bp || '') + ' ' + occ(id) + ' ' + id).toLowerCase().indexOf(q) >= 0; });
    var key = { name: function (id) { var n = P[id].surname || P[id].married; return (n ? n + ' ' : '~ ') + P[id].name; }, born: function (id) { return K.year(id) || 9999; },
      place: function (id) { return P[id].bp || '~'; }, died: function (id) { return K.deathYear(id) || 9999; }, occ: function (id) { return occ(id) || '~'; } }[st.sort];
    rows.sort(function (a, b) { var x = key(a), y = key(b); return (x < y ? -1 : x > y ? 1 : 0) * st.dir; });
    var shown = rows.slice(0, 2500);
    function th(k, label) { return '<th data-sort="' + k + '">' + label + (st.sort === k ? (st.dir > 0 ? ' ▲' : ' ▼') : '') + '</th>'; }
    return '<h2>People</h2><div class="tools"><input type="search" id="q" placeholder="Name, place, occupation" value="' + esc(st.q) + '" size="26">' +
      '<label><input type="checkbox" id="direct"' + (st.direct ? ' checked' : '') + '> Direct ancestors only</label><span>' + rows.length + ' of ' + K.ids.length + ', ' + sideWord() + (rows.length > shown.length ? '; first ' + shown.length + ' shown' : '') + '</span></div>' +
      '<table><thead><tr>' + th('name', 'Name') + th('born', 'Born') + th('place', 'Birthplace') + th('died', 'Died') + th('occ', 'Occupation') + '<th>To ' + (KNOWN ? 'you' : esc(twoNames(ROOT))) + '</th><th>Evidence</th></tr></thead><tbody>' +
      shown.map(function (id) { var p = P[id]; return '<tr><td>' + grade(p.grade) + link(id) + noSurname(id) + '</td><td>' + esc(yr(p.b)) + '</td><td>' + placed(p.bp || '') + '</td><td>' + esc(yr(p.d)) + '</td><td>' + esc(occ(id)) + '</td><td class="dim">' + esc(relTo(id)) + '</td><td>' + standingChip(id) + '</td></tr>'; }).join('') + '</tbody></table>';
  };

  V.relation = function () {
    var a = P[st.a] ? st.a : ROOT, b = P[st.b] ? st.b : (st.p !== a ? st.p : ''), out = '';
    if (b) {
      var r = K.relationship(a, b), path = K.path(a, b);
      out = '<p class="result">' + (r ? esc(P[b].name) + ' is ' + esc(r.say) : 'No relationship found in the tree') + '</p>' +
        (r && r.common && r.common.length && r.kind !== 'ancestor' && r.kind !== 'descendant' && r.kind !== 'self' ? '<p class="dim">Through ' + r.common.map(linkLife).join(' and ') + '.</p>' : '') +
        (path ? pathHTML(path) : '');
    }
    function pick(idAttr, val) { return '<input class="pick" id="' + idAttr + '" list="people-list" size="46" value="' + esc(val && P[val] ? label(val) : '') + '" placeholder="Type a name">'; }
    return '<h2>Relationship</h2><p class="lede">What the second person is to the first, by blood or by one marriage, with the links between them.</p>' +
      '<div class="tools">' + pick('rel-a', a) + '<span>and</span>' + pick('rel-b', b) + '</div>' + out;
  };
  function label(id) { return P[id].name + (yr(P[id].b) ? ' (' + yr(P[id].b) + ')' : '') + ' [' + id + ']'; }
  function fromLabel(s) { var m = /\[([^\]]+)\]\s*$/.exec(s || ''); return m && P[m[1]] ? m[1] : null; }

  V.checks = function () {
    var list = CHECKS.filter(function (c) { return inScope(c.id); }).filter(function (c) { return !st.direct || rootAnc.has(c.id) || c.also.some(function (x) { return rootAnc.has(x); }); });
    var groups = {};
    list.forEach(function (c) { (groups[c.kind] = groups[c.kind] || []).push(c); });
    return '<h2>Checks</h2><p class="lede">Dates and links in the tree that cannot all be right, or are unlikely. Each is a place to look, not a finding.</p>' +
      '<div class="tools"><label><input type="checkbox" id="direct"' + (st.direct ? ' checked' : '') + '> Direct ancestors only</label><span>' + list.length + ' raised, ' + sideWord() + '</span></div>' +
      (list.length ? Object.keys(groups).sort(function (a, b) { return groups[b].length - groups[a].length; }).map(function (k) {
        return '<details open><summary>' + esc(k) + '<span class="count">' + groups[k].length + '</span></summary><div class="inner"><table><tbody>' + groups[k].map(function (c) {
          return '<tr><td>' + link(c.id) + (rootAnc.has(c.id) ? ' <span class="chip rel">' + esc(relTo(c.id)) + '</span>' : '') + '</td><td>' + linkNames(esc(c.text), c.id) + '</td><td>' + c.also.map(function (x) { return link(x); }).join(', ') + '</td></tr>';
        }).join('') + '</tbody></table></div></details>';
      }).join('') : '<p class="empty-note">Nothing raised.</p>');
  };

  V.households = function () {
    var q = st.q.toLowerCase(), list = HOUSES.filter(function (h) { return h.members.some(inScope); })
      .filter(function (h) { return !q || (h.place + ' ' + h.year + ' ' + h.members.map(function (m) { return P[m].name; }).join(' ')).toLowerCase().indexOf(q) >= 0; });
    return '<h2>Households</h2><p class="lede">People the tree cites to the same census page. A household seen in the tree, before any return has been read here.</p>' +
      '<div class="tools"><input type="search" id="q" placeholder="Place, year or name" value="' + esc(st.q) + '" size="26"><span>' + list.length + ' census pages, ' + sideWord() + '</span></div>' +
      '<table><thead><tr><th class="num">Year</th><th>Place</th><th>Reference</th><th>People</th></tr></thead><tbody>' + list.slice(0, 500).map(houseRow).join('') + '</tbody></table>';
  };

  // ---------- maps ----------
  // Everyone at the town they were born or died in, narrowed by generation counted from the person the page belongs to.
  var gens = { of: null, map: null }, mapView = null;
  function genMap() { if (gens.of !== ROOT) gens = { of: ROOT, map: K.generations(ROOT) }; return gens.map; }
  function genName(g) {      // the generation, said of the person it is counted from
    var who = KNOWN ? 'your ' : twoNames(ROOT) + '’s ';
    return who + (g === 0 ? 'own' : g === 1 ? 'parents’' : g === 2 ? 'grandparents’' : g === -1 ? 'children’s' : g === -2 ? 'grandchildren’s' :
      g < 0 ? 'great-grandchildren’s' : g === 3 ? 'great-grandparents’' : g === 4 ? 'great-great-grandparents’' : (g - 2 === 3 ? '3rd' : (g - 2) + 'th') + ' great-grandparents’');
  }
  function mapPeople() {
    var m = genMap(), full = st.g0 <= mapRange()[0] && st.g1 >= mapRange()[1];
    return K.ids.filter(inScope).filter(function (id) { return !st.direct || rootAnc.has(id) || id === ROOT; })
      .filter(function (id) { var g = m.get(id); return full || (g != null && g >= st.g0 && g <= st.g1); });
  }
  function mapRange() { var lo = 0, hi = 0; genMap().forEach(function (g) { lo = Math.min(lo, g); hi = Math.max(hi, g); }); return [lo, hi]; }
  // The maps keep to the parts of the world the family lived in: one place far off would shrink the rest to a dot.
  // Towns within about 300 km of one another make a district, by way of the towns between them. A district is
  // kept if it is the largest or holds a twentieth of the places in the records. Places outside are given in words.
  var HOME = null;
  function homeTowns() {
    if (HOME) return HOME;
    var at = {}, total = 0;
    K.ids.forEach(function (id) {
      [P[id].bp, P[id].dp].concat((P[id].facts || []).filter(function (f) { return SPOT[f[0]] && f[2] !== 'H'; }).map(function (f) { return f[1]; }))
        .forEach(function (s) { var t = K.locate(s); if (t) { (at[t.name] = at[t.name] || { t: t, n: 0 }).n++; total++; } });
    });
    var pts = Object.keys(at).map(function (k) { return at[k]; }), group = pts.map(function (x, i) { return i; });
    function top(i) { while (group[i] !== i) i = group[i] = group[group[i]]; return i; }
    function km(a, b) { var y = (a.lat - b.lat) * 111, x = (a.lon - b.lon) * 111 * Math.cos((a.lat + b.lat) * Math.PI / 360); return Math.sqrt(x * x + y * y); }
    for (var i = 0; i < pts.length; i++) for (var j = i + 1; j < pts.length; j++) if (km(pts[i].t, pts[j].t) < 300) group[top(i)] = top(j);
    var size = {}, most = 0;
    pts.forEach(function (x, i) { var g = top(i); size[g] = (size[g] || 0) + x.n; most = Math.max(most, size[g]); });
    HOME = {};
    if (!pts.length) K.towns.forEach(function (t) { HOME[t.name] = 1; });      // nobody placed yet: every town the family lists
    pts.forEach(function (x, i) { var n = size[top(i)]; if (n === most || n * 20 >= total) HOME[x.t.name] = 1; });
    return HOME;
  }
  function inBritain(p) { return !!homeTowns()[p.name]; }
  function mapPoints() {
    var at = {}, none = 0, vague = 0, away = 0, ids = mapPeople();
    ids.forEach(function (id) {
      // Born and Died: the one place in the person's header. Lived: every town their residences and census entries name.
      var texts = st.mk === 'lv' ? (P[id].facts || []).filter(function (f) { return /^(Residence|Census)$/.test(f[0]) && f[2] !== 'H'; }).map(function (f) { return f[1]; }) : [P[id][st.mk]].filter(Boolean);
      var found = [], far = 0;
      texts.forEach(function (s) { var t = K.locate(s); if (t && found.indexOf(t) < 0) found.push(t); });
      found = found.filter(function (t) { return inBritain(t) || !++far; });
      if (!found.length) return far ? away++ : texts.length ? vague++ : none++;
      found.forEach(function (t) {
        (at[t.name] = at[t.name] || { lat: t.lat, lon: t.lon, n: 0, name: t.name, ids: [] }).ids.push(id);
        at[t.name].n++;
      });
    });
    var list = Object.keys(at).map(function (k) { at[k].label = k + ': ' + at[k].n; return at[k]; });
    return { list: list, none: none, vague: vague, away: away, ids: ids };
  }
  function mapWords(d) {
    var r = mapRange(), years = d.ids.map(K.year).filter(Boolean).sort(function (a, b) { return a - b; }), placed = d.list.reduce(function (n, p) { return n + p.n; }, 0);
    var who = st.g0 <= r[0] && st.g1 >= r[1] ? 'All generations' : st.g0 === st.g1 ? genName(st.g0) + ' generation' : 'from ' + genName(st.g0) + ' generation to ' + genName(st.g1);
    who = who.charAt(0).toUpperCase() + who.slice(1);
    return '<b>' + esc(who) + '</b>' + (years.length ? ', born ' + years[0] + (years.length > 1 ? ' to ' + years[years.length - 1] : '') : '') + '. ' + placed + ' placed in ' + d.list.length + ' towns' +
      '<span class="dim">' + (d.away ? '; ' + d.away + ' far from the rest, not on the map' : '') + (d.vague ? '; ' + d.vague + ' with no town named' : '') + (d.none ? '; ' + d.none + ' with no place recorded' : '') + '</span>';
  }
  V.map = function () {
    var r = mapRange();
    if (st.g0 == null) { st.g0 = r[0]; st.g1 = r[1]; }
    st.g0 = Math.max(r[0], st.g0); st.g1 = Math.min(r[1], st.g1);
    tb.title = '<h2>Map</h2>';
    tb.items = '<span class="seg" role="group" aria-label="Place shown">' + [['bp', 'Born'], ['lv', 'Lived'], ['dp', 'Died']].map(function (o) { return '<button data-mk="' + o[0] + '"' + (st.mk === o[0] ? ' class="on"' : '') + '>' + o[1] + '</button>'; }).join('') + '</span>';
    function slide(id, v, label) { return '<input type="range" id="' + id + '" min="' + r[0] + '" max="' + r[1] + '" step="1" value="' + v + '" aria-label="' + label + '">'; }
    return '<div class="map-tools"><span class="dim">younger</span><span class="gens">' + '<i class="gens-on"></i>' + slide('g0', st.g0, 'Youngest generation shown') + slide('g1', st.g1, 'Oldest generation shown') + '</span><span class="dim">older</span>' +
      '<span class="map-words" id="map-words"></span><label><input type="checkbox" id="direct"' + (st.direct ? ' checked' : '') + '> Direct ancestors only</label><button class="btn" id="map-fit">Show all</button></div>' +
      '<div class="bigmap" id="bigmap"><div class="km-panel" id="km-panel" hidden></div></div>';
  };
  function mountMap(el) {
    el.dataset.on = '1';
    var panel = document.getElementById('km-panel'), holder = document.createElement('div'), words = document.getElementById('map-words'), bar = document.querySelector('.gens'), r = mapRange(), data;
    holder.className = 'km-hold';
    el.insertBefore(holder, panel);
    var m = KinMap(holder, { maxFit: 11, onMove: function (v) { mapView = { lat: v.lat, lon: v.lon, z: v.z }; }, onPick: function (g) {
      if (!g) { panel.hidden = true; return; }
      panel.innerHTML = '<button class="btn sheet-x" id="km-x" aria-label="Close">×</button>' + g.points.slice().sort(function (a, b) { return b.n - a.n; }).map(function (p) {
        return '<h4>' + esc(p.name) + ' <span class="dim">' + p.n + '</span></h4>' + p.ids.slice().sort(function (a, b) { return (K.year(a) || 9999) - (K.year(b) || 9999); }).map(function (id) { return '<div>' + linkLife(id) + '</div>'; }).join('');
      }).join('');
      panel.hidden = false;
      panel.scrollTop = 0;
    } });
    function show() {
      data = mapPoints();
      words.innerHTML = mapWords(data);
      var span = (r[1] - r[0]) || 1;
      bar.style.setProperty('--a', (st.g0 - r[0]) / span * 100 + '%');
      bar.style.setProperty('--b', (st.g1 - r[0]) / span * 100 + '%');
      panel.hidden = true;
      m.show(data.list);
    }
    bar.addEventListener('input', function (e) {
      var v = +e.target.value;
      if (e.target.id === 'g0') { st.g0 = Math.min(v, st.g1); e.target.value = st.g0; } else { st.g1 = Math.max(v, st.g0); e.target.value = st.g1; }
      show();
    });
    document.getElementById('map-fit').addEventListener('click', function () { m.fit(data.list.length ? null : K.towns); });
    panel.addEventListener('click', function (e) {
      if (e.target.closest('#km-x')) { panel.hidden = true; return; }
      var a = /[#&]tab=person&p=([^&]+)/.exec((e.target.closest('a[href]') || { getAttribute: function () { return ''; } }).getAttribute('href') || '');
      if (a && !e.metaKey && !e.ctrlKey && !e.shiftKey) { e.preventDefault(); openSheet(decodeURIComponent(a[1])); }
    });
    var was = mapView;
    show();
    if (was) m.view(was);
    else {      // open on the district most of the people are in; Show all takes in the rest
      var mid = function (k) { var v = data.list.map(function (p) { return p[k]; }).sort(function (a, b) { return a - b; }); return v[v.length >> 1]; };
      var la = mid('lat'), lo = mid('lon');
      var home = data.list.filter(function (p) { return Math.abs(p.lat - la) < 0.6 && Math.abs(p.lon - lo) < 0.85; });
      // with nobody placed, the map opens on the towns the family lists, and on the whole world if it lists none
      m.fit(!data.list.length ? K.towns : home.length * 2 >= data.list.length ? home : data.list);
    }
  }
  // One person's places, in the order they come in the life: the towns their facts name, best evidence first, each marked once.
  var SPOT = { Born: 'born', Baptised: 'baptised', Residence: 'lived', Census: 'lived', Education: 'school', Occupation: 'worked', Service: 'served', Military: 'served', Married: 'married', Died: 'died', Buried: 'buried' };
  function spots(id) {
    var p = P[id], best = {}, rows = [], at = {}, out = [];
    function rank(g) { return GRADE_RANK[g] == null ? 2 : GRADE_RANK[g]; }
    (p.facts || []).forEach(function (f) {
      if (!SPOT[f[0]] || f[2] === 'H' || /\bregistered\b|\bquarter\b/i.test(f[1])) return;
      var t = K.locate(f[1]), y = factYear(f), k = f[0] + '|' + (f[0] === 'Born' || f[0] === 'Died' || f[0] === 'Buried' || f[0] === 'Baptised' ? '' : y || f[1]);
      if (!t) return;
      if (/Residence|Census|Occupation|Service|Military|Education/.test(f[0])) { rows.push({ f: f, t: t, y: y }); return; }
      if (!best[k] || rank(f[2]) < rank(best[k].f[2])) best[k] = { f: f, t: t, y: y };
    });
    Object.keys(best).forEach(function (k) { rows.push(best[k]); });
    [['Born', p.bp, K.year(id)], ['Died', p.dp, K.deathYear(id)]].forEach(function (x) {
      var t = K.locate(x[1]);
      if (t) rows = rows.filter(function (r) { return r.f[0] !== x[0]; }).concat([{ f: [x[0]], t: t, y: x[2] }]);
    });
    function order(r) { return r.f[0] === 'Born' ? -1 : r.f[0] === 'Died' ? 1e5 : r.f[0] === 'Buried' ? 1e5 + 1 : r.y || 9e4; }
    rows.sort(function (a, b) { return order(a) - order(b); }).forEach(function (r) {
      var s = at[r.t.name], w = SPOT[r.f[0]];
      if (!s) out.push(s = at[r.t.name] = { name: r.t.name, lat: r.t.lat, lon: r.t.lon, n: 1, did: [], by: {} });
      if (!s.by[w]) { s.by[w] = []; s.did.push(w); }
      if (r.y && s.by[w].indexOf(r.y) < 0) s.by[w].push(r.y);
    });
    out.forEach(function (s, i) { s.text = String(i + 1); s.what = s.did.map(function (w) { return w + (s.by[w].length ? ' ' + s.by[w].sort().join(', ') : ''); }).join('; '); s.label = s.name + ': ' + s.what; });
    return out;
  }
  function onMap(list) { var home = list.filter(inBritain); return home.length ? home : list; }      // someone whose whole life was elsewhere still has a map
  function spotsHTML(id) {
    var list = spots(id);
    return list.length ? '<h3>Places</h3><div class="spots"><div class="spotmap" data-spots="' + esc(id) + '"></div><ol>' + list.map(function (s) { return '<li><b>' + esc(s.name) + '</b> ' + esc(s.what) + (onMap(list).indexOf(s) < 0 ? ' <span class="dim">(not on the map)</span>' : '') + '</li>'; }).join('') + '</ol></div>' : '';
  }
  function mountMaps() {
    var big = document.querySelector('.bigmap:not([data-on])');
    if (big) mountMap(big);
    [].forEach.call(document.querySelectorAll('.spotmap:not([data-on])'), function (el) {
      el.dataset.on = '1';
      var list = onMap(spots(el.getAttribute('data-spots'))), m = KinMap(el, { gather: false, size: 10, wheel: false, maxFit: 11 });
      m.show(list);
      m.fit();
    });
  }
  new MutationObserver(mountMaps).observe(document.body, { childList: true, subtree: true });

  V.places = function () {
    var list = K.ids.filter(inScope).filter(function (id) { return !st.direct || rootAnc.has(id); });
    return '<h2>Places of birth</h2><div class="tools"><label><input type="checkbox" id="direct"' + (st.direct ? ' checked' : '') + '> Direct ancestors only</label><span>' + sideWord() + '</span></div>' +
      K.places(list).map(function (c) {
        return '<details><summary>' + esc(c.name) + '<span class="count">' + c.ids.length + '</span></summary><div class="inner">' + c.places.map(function (pl) {
          return '<p><b>' + esc(pl.name) + '</b> <span class="dim">' + pl.ids.length + '</span><br><span class="small">' + pl.ids.sort(function (a, b) { return (K.year(a) || 0) - (K.year(b) || 0); }).map(linkLife).join(', ') + '</span></p>';
        }).join('') + '</div></details>';
      }).join('');
  };

  // Burials and cremations, gathered by burial ground so that a family lying together shows as a cluster.
  // A fact reads "date, ground; grave or plot": the part after a semicolon is the grave, shown beside the person.
  function burialOf(f) {
    var v = f[1] || '', m = /^((?:about |abt\.? |c\.? ?)?(?:\d{1,2} )?(?:[A-Z][a-z]{2,8}\.? )?\d{4})\s*,?\s*/.exec(v);
    var rest = (m ? v.slice(m[0].length) : v).trim(), cut = rest.indexOf(';');
    var ground = (cut >= 0 ? rest.slice(0, cut) : rest).trim().replace(/Cemetry/g, 'Cemetery').replace(/Crematurium|crematurium/g, 'Crematorium').replace(/Militry Cemetary/g, 'Military Cemetery');
    return { date: m ? m[1] : '', ground: ground, grave: cut >= 0 ? rest.slice(cut + 1).trim() : '', kind: f[0], grade: f[2] };
  }
  // two spellings or word orders of one burial ground fall together: the words, less the county and filler, in alphabetical order
  function groundKey(g) {
    var skip = { england: 1, scotland: 1, wales: 1, ireland: 1, church: 1, parish: 1, the: 1, and: 1, of: 1 };
    return g.toLowerCase().replace(/\bsaint\b|\bst\.?(?=\s)/g, 'st').replace(/bartholemew/g, 'bartholomew').replace(/[^a-z0-9 ]/g, ' ').split(/\s+/)
      .filter(function (w, i, all) { return w && !skip[w] && !/shire$/.test(w) && all.indexOf(w) === i; }).sort().join(' ');
  }
  V.burials = function () {
    var list = K.ids.filter(inScope), groups = {}, order = [], without = [];
    list.forEach(function (id) {
      var got = false;
      (P[id].facts || []).forEach(function (f) {
        if (!/^(Buried|Cremated|Burial|Grave)$/.test(f[0])) return;
        var b = burialOf(f), k = groundKey(b.ground) || '~';
        b.id = id; got = true;
        if (!groups[k]) { groups[k] = { name: b.ground || 'Burial ground not recorded', rows: [] }; order.push(k); }
        if (b.ground.length > groups[k].name.length && k !== '~') groups[k].name = b.ground;
        groups[k].rows.push(b);
      });
      if (!got && rootAnc.has(id) && !P[id].living && id !== ROOT) without.push(id);
    });
    order.sort(function (a, b) { return (a === '~') - (b === '~') || groups[b].rows.length - groups[a].rows.length || groups[a].name.localeCompare(groups[b].name); });
    var total = order.reduce(function (n, k) { return n + groups[k].rows.length; }, 0);
    without.sort(function (a, b) { return rootAnc.get(a).gen - rootAnc.get(b).gen || P[a].name.localeCompare(P[b].name); });
    return '<h2>Burials</h2><p class="lede">Where people are buried or were cremated, gathered by burial ground. ' + sideWord() + '. ' + total + ' recorded.</p>' +
      (order.length ? order.map(function (k) {
        var g = groups[k], names = {};
        g.rows.forEach(function (r) { var s = P[r.id].name.split(/\s+/).pop(); names[s] = (names[s] || 0) + 1; });
        var fam = Object.keys(names).sort(function (a, b) { return names[b] - names[a] || a.localeCompare(b); }).map(function (s) { return esc(s) + (names[s] > 1 ? ' ' + names[s] : ''); }).join(', ');
        g.rows.sort(function (a, b) { return (+(/\d{4}/.exec(a.date) || [9999])[0]) - (+(/\d{4}/.exec(b.date) || [9999])[0]); });
        return '<details' + (g.rows.length > 1 && k !== '~' ? ' open' : '') + '><summary>' + placed(g.name) + '<span class="count">' + g.rows.length + '</span> <span class="dim small">' + fam + '</span></summary><div class="inner"><table><tbody>' +
          g.rows.map(function (r) { return '<tr><td class="num yr" style="white-space:nowrap">' + esc(r.date) + '</td><td>' + grade(r.grade) + linkLife(r.id) + (rootAnc.has(r.id) ? ' <span class="chip rel">' + esc(relTo(r.id)) + '</span>' : '') + '</td><td class="small">' + (r.kind === 'Cremated' ? 'cremated' : '') + (r.grave ? (r.kind === 'Cremated' ? '; ' : '') + esc(r.grave) : '') + '</td></tr>'; }).join('') +
          '</tbody></table></div></details>';
      }).join('') : '<p class="empty-note">None recorded.</p>') +
      (without.length ? '<h3>Direct ancestors with no burial recorded</h3><p class="small">' + without.map(function (id) { return linkLife(id) + ' <span class="dim">' + esc(relTo(id)) + '</span>'; }).join('; ') + '</p>' : '');
  };

  V.surnames = function () {
    var list = K.ids.filter(inScope).filter(function (id) { return !st.direct || rootAnc.has(id); });
    var counts = K.surnames(list), have = Object.keys(NAMES).sort();
    return '<h2>Surnames</h2>' +
      (have.length ? have.map(nameEntry).join('') : '') +
      '<h3>Every surname in the tree</h3><div class="tools"><label><input type="checkbox" id="direct"' + (st.direct ? ' checked' : '') + '> Direct ancestors only</label><span>' + sideWord() + '. A name in bold has an entry above.</span></div><div class="chips">' +
      counts.map(function (c) { return '<a class="chip' + (NAMES[c.name] ? ' has-def' : '') + '" href="' + href({ tab: 'people' }) + '" data-q="' + esc(c.name) + '">' + esc(c.name) + ' ' + c.ids.length + '</a>'; }).join('') + '</div>';
  };

  V.sources = function () {
    var ids = Object.keys(S).sort(function (a, b) { return (S[b].n || 0) - (S[a].n || 0); });
    return '<h2>Sources</h2><p class="lede">What the trees cite. A family tree as a source is another person\'s compilation.</p>' +
      '<table><thead><tr><th>Id</th><th>Title</th><th>Kind</th><th class="num">People</th><th>Repository</th></tr></thead><tbody>' + ids.map(function (s) {
        return '<tr><td class="dim">' + esc(s) + '</td><td>' + (S[s].url ? '<a href="' + esc(S[s].url) + '" target="_blank" rel="noopener noreferrer">' + esc(S[s].title) + '</a>' : esc(S[s].title)) + (S[s].img ? ' <a class="chip record" href="#" data-doc="' + esc(s) + '">image</a>' : '') + '</td><td>' + (K.isTree(s) ? '<span class="chip trees">tree</span>' : '<span class="chip record">' + esc(S[s].type || 'record') + '</span>') + '</td><td class="num">' + (S[s].n || '') + '</td><td class="dim small">' + esc(S[s].repository || '') + '</td></tr>';
      }).join('') + '</tbody></table>';
  };

  V.research = function () {
    var leads = (D.leads || []).slice().sort(function (a, b) { return pri(b) - pri(a); });
    function pri(l) { return (+l.p_success || 0) * (+l.value || 0) / Math.max(0.5, +l.cost || 1) * Math.pow(0.7, +l.attempts || 0); }
    var wanted = [];
    K.ids.forEach(function (id) { todos(id).forEach(function (t) { wanted.push({ id: id, text: t, gen: rootAnc.has(id) ? rootAnc.get(id).gen : 99 }); }); });
    wanted.sort(function (x, y) { return x.gen - y.gen || P[x.id].name.localeCompare(P[y.id].name); });
    var wantedHTML = '<h2><b class="todo-i">i</b> To look up</h2><p class="lede">What is wanted for each person, from their record. Direct ancestors first. A person with this mark in the tree has an entry here.</p>' +
      (wanted.length ? '<table><thead><tr><th>Person</th><th>To ' + (KNOWN ? 'you' : esc(twoNames(ROOT))) + '</th><th>Wanted</th></tr></thead><tbody>' + wanted.map(function (w) {
        return '<tr><td style="white-space:nowrap">' + linkLife(w.id) + '</td><td class="dim" style="white-space:nowrap">' + esc(relTo(w.id)) + '</td><td>' + linkNames(esc(w.text), w.id) + '</td></tr>'; }).join('') + '</tbody></table>' : '<p class="empty-note">Nothing listed.</p>');
    return wantedHTML + '<h2 style="margin-top:26px">Research queue</h2><p class="lede">What is being looked for, and where it stands, from the family\'s research queue.</p>' +
      (leads.length ? '<table><thead><tr><th>Lead</th><th>Status</th><th class="num">Priority</th><th>Person</th><th>Goal</th><th>Record sets</th></tr></thead><tbody>' + leads.map(function (l) {
        return '<tr><td>' + esc(l.id) + '</td><td>' + esc(l.status) + (l.after ? ' <span class="dim small">after ' + esc([].concat(l.after).join(', ')) + '</span>' : '') + '</td><td class="num">' + pri(l).toFixed(2) + '</td><td>' + link(l.person) + '</td><td>' + esc(l.goal) + '<br><span class="dim small">' + esc(l.notes || '') + '</span></td><td class="small">' + esc([].concat(l.record_sets || []).join('; ')) + '</td></tr>';
      }).join('') + '</tbody></table>' : '<p class="empty-note">The queue is empty.</p>');
  };

  // ---------- frame ----------
  function read() {
    var q = {};
    location.hash.replace(/^#/, '').split('&').forEach(function (kv) { var i = kv.indexOf('='); if (i > 0) q[kv.slice(0, i)] = decodeURIComponent(kv.slice(i + 1)); });
    st.tab = V[q.tab] ? q.tab : 'overview';
    st.p = P[q.p] ? q.p : START;
    st.side = ['father', 'mother'].indexOf(q.side) >= 0 ? q.side : 'all';
  }
  function render(keep) {
    function has(m) { return m[1].some(function (t) { return t[0] === st.tab; }); }
    var here = MENU.filter(has)[0];
    document.getElementById('tabs').innerHTML = '<div class="tabs">' + MENU.map(function (m) {
      return '<a href="' + href({ tab: m[1][0][0] }) + '"' + (m === here ? ' class="on"' : '') + '>' + m[0] + '</a>';
    }).join('') + '</div>' + (here && here[1].length > 1 ? '<div class="subs">' + here[1].map(function (t) {
      var n = t[0] === 'checks' ? CHECKS.filter(function (c) { return inScope(c.id); }).length : t[0] === 'people' ? K.ids.filter(inScope).length : '';
      return '<a href="' + href({ tab: t[0] }) + '"' + (st.tab === t[0] ? ' class="on"' : '') + '>' + t[1] + (n !== '' ? '<span class="count">' + n + '</span>' : '') + '</a>';
    }).join('') + '</div>' : '');
    var top = keep ? main.scrollTop : 0, across = keep ? main.scrollLeft : 0;
    tb = { title: '', items: '' };
    var html = V[st.tab]();
    var bar = document.getElementById('toolbar');
    bar.innerHTML = '<div class="tb-title">' + tb.title + '</div><div class="tb-items">' + tb.items + (SIDED[st.tab] ? sideSeg() : '') + '</div>';
    bar.hidden = !tb.title && !tb.items && !SIDED[st.tab];
    main.innerHTML = html;
    main.scrollTop = top;
    // A tall tree opens on the person it starts from, who stands half way down its left edge, and not on the empty corner above.
    var first = !keep && st.tab === 'pedigree' && main.querySelector('.ped > .pbox.focus, .ped > .pbox[style*="left:0px"]');
    if (first) main.scrollTop = Math.max(0, first.offsetTop + first.offsetParent.offsetTop - main.offsetTop - (main.clientHeight - first.offsetHeight) / 2);
    main.scrollLeft = across;
    // An iPhone still gliding from a flick takes no notice of a position set at once, and the next page opened where the
    // last one was left: the position is set again when the page has been drawn.
    var to = main.scrollTop, side = main.scrollLeft;
    if (!keep && window.requestAnimationFrame) requestAnimationFrame(function () { main.scrollTop = to; main.scrollLeft = side; });
    document.title = (st.tab === 'person' || st.tab === 'pedigree' ? P[st.p].name + ' · ' : '') + 'Kin bench';
    if (keep && keep.id) { var el = document.getElementById(keep.id); if (el) { el.focus(); if (el.setSelectionRange && keep.pos != null) el.setSelectionRange(keep.pos, keep.pos); } }
  }
  function go(o) { var h = href(o); if (location.hash === h) render(); else location.hash = h; }

  document.getElementById('project').textContent = D.project || '';
  document.getElementById('people-list').innerHTML = K.ids.slice().sort(function (a, b) { return P[a].name.localeCompare(P[b].name); }).map(function (id) { return '<option value="' + esc(label(id)) + '">'; }).join('');
  var theme = localStorage.getItem('kin.theme') || (window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
  document.documentElement.dataset.theme = theme;
  // The meaning of a dot, as a small label: on the pointer resting, or on a tap where there is no pointer to rest.
  var tip = document.createElement('div');
  tip.className = 'tip'; tip.hidden = true; tip.setAttribute('role', 'tooltip');
  document.body.appendChild(tip);
  function showTip(el) {
    tip.textContent = el.getAttribute('data-tip'); tip.hidden = false;
    var r = el.getBoundingClientRect(), w = tip.offsetWidth;
    tip.style.left = Math.max(6, Math.min(window.innerWidth - w - 6, r.left + r.width / 2 - w / 2)) + 'px';
    tip.style.top = (r.top - tip.offsetHeight - 6 < 4 ? r.bottom + 6 : r.top - tip.offsetHeight - 6) + 'px';
  }
  document.addEventListener('mouseover', function (e) { var el = e.target.closest && e.target.closest('[data-tip]'); if (el) showTip(el); else tip.hidden = true; });
  document.addEventListener('focusin', function (e) { if (e.target.matches && e.target.matches('[data-tip]')) showTip(e.target); });
  document.addEventListener('click', function (e) { var el = e.target.closest && e.target.closest('[data-tip]'); if (el) { e.preventDefault(); showTip(el); } else tip.hidden = true; });
  ['wheel', 'touchmove'].forEach(function (ev) { main.addEventListener(ev, function () { tip.hidden = true; }, { passive: true }); });      // the visitor moving the page, not the page settling
  document.getElementById('theme').addEventListener('click', function () {
    theme = theme === 'dark' ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('kin.theme', theme);
  });
  var findBox = document.getElementById('find'), meBtn = document.getElementById('me'), choosing = false;
  function meLabel() { meBtn.textContent = KNOWN ? 'You: ' + first(ROOT) : 'Who are you?'; meBtn.title = KNOWN ? 'You are ' + P[ROOT].name + '. Click to change' : 'Say who you are, and relationships are given from you'; }
  meBtn.hidden = false;
  meBtn.addEventListener('click', function () { choosing = true; findBox.value = ''; findBox.placeholder = 'Type your own name, then pick it'; findBox.focus(); });
  findBox.addEventListener('blur', function () { setTimeout(function () { choosing = false; findBox.placeholder = 'Find a person'; }, 300); });
  findBox.addEventListener('change', function () {
    var id = fromLabel(this.value);
    if (!id) return;
    this.value = '';
    if (choosing) { choosing = false; findBox.placeholder = 'Find a person'; setMe(id); meLabel(); go({ tab: 'pedigree', p: id }); }
    else go({ tab: 'person', p: id });
  });

  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('[data-q],[data-sort],[data-p],[data-side],[data-mk],[data-act],[data-fold],[data-me]') : null;
    if (!t) return;
    if (t.dataset.me != null) { setMe(t.dataset.me || null); meLabel(); return; }
    if (t.dataset.fold) { st.folded[t.dataset.fold] = !st.folded[t.dataset.fold]; e.preventDefault(); return render(true); }
    if (t.dataset.side) return go({ side: t.dataset.side });
    if (t.dataset.mk) { st.mk = t.dataset.mk; return render(true); }
    if (t.dataset.act) {
      if (t.dataset.act === 'sibs') { st.sibs = !st.sibs; localStorage.setItem('kin.sibs', st.sibs ? '1' : '0'); }
      else if (t.dataset.act === 'zoom-') return zoomTo(ZOOM - 0.15, true);
      else if (t.dataset.act === 'zoom+') return zoomTo(ZOOM + 0.15, true);
      else if (t.dataset.act === 'gens-') st.gens = Math.max(1, +t.dataset.n - 1);
      else st.gens = Math.min(+t.dataset.max, +t.dataset.n + 1);
      return render(true);
    }
    if (t.dataset.q != null) { st.q = t.dataset.q; st.direct = false; }
    else if (t.dataset.sort) { if (st.sort === t.dataset.sort) st.dir = -st.dir; else { st.sort = t.dataset.sort; st.dir = 1; } render(true); }
    else if (t.dataset.p) go({ p: t.dataset.p });
  });
  main.addEventListener('input', function (e) {
    if (e.target.id === 'q') { st.q = e.target.value; render({ id: 'q', pos: e.target.selectionStart }); }
    else if (e.target.id === 'pq') { st.pq = e.target.value; render({ id: 'pq', pos: e.target.selectionStart }); }
  });
  main.addEventListener('change', function (e) {
    var t = e.target;
    if (t.id === 'direct') { st.direct = t.checked; render(true); }
    else if (t.id === 'gens') { st.gens = +t.value; render(); }
    else if (t.id === 'sibs') { st.sibs = t.checked; localStorage.setItem('kin.sibs', st.sibs ? '1' : '0'); render(true); }
    else if (t.id === 'rel-a' || t.id === 'rel-b') { var id = fromLabel(t.value); if (id) { st[t.id === 'rel-a' ? 'a' : 'b'] = id; render(); } }
  });
  document.addEventListener('keydown', function (e) {      // ← and → step a generation in the tree
    if (st.tab !== 'pedigree' || sheet || e.metaKey || e.ctrlKey || e.altKey || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName)) return;
    var to = e.key === 'ArrowLeft' ? younger(st.p) : e.key === 'ArrowRight' ? older(st.p) : null;
    if (to) { e.preventDefault(); go({ p: to }); }
  });
  var card = document.createElement('div'), cardFor = null, pinned = false;
  card.className = 'hovercard'; card.hidden = true;
  document.body.appendChild(card);
  function hideCard() { if (pinned) return; card.hidden = true; cardFor = null; }
  function unpin() { pinned = false; card.classList.remove('pinned'); hideCard(); if (sound && sound.card) soundStop(); }
  main.addEventListener('mouseover', function (e) {
    if (pinned) return;
    var i = e.target.closest ? e.target.closest('.todo-i') : null, t = i ? i.closest('[data-card]') : null;      // only the (i) brings the card up
    if (!t) return hideCard();
    if (t === cardFor) return;
    showCard(t);
  });
  function showCard(t) {
    cardFor = t;
    card.innerHTML = cardHTML(t.dataset.card);
    soundShow();
    card.hidden = false;
    var r = t.getBoundingClientRect(), w = card.offsetWidth, h = card.offsetHeight;
    var x = r.right + 8, y = r.top;
    if (x + w > innerWidth - 8) x = r.left - w - 8;                 // no room on the right: the left
    if (x < 8) { x = Math.max(8, Math.min(r.left, innerWidth - w - 8)); y = r.bottom + 6; }   // nor the left: underneath
    if (y + h > innerHeight - 8) y = Math.max(8, innerHeight - h - 8);
    card.style.left = x + 'px'; card.style.top = y + 'px';
  }
  // A click on the look-up mark holds that person's card open; a click anywhere outside the card lets it go.
  document.addEventListener('click', function (e) {
    var i = e.target.closest ? e.target.closest('.todo-i') : null, t = i && i.closest('[data-card]');
    if (t) {
      e.preventDefault(); e.stopPropagation();
      if (pinned && cardFor === t) return unpin();
      pinned = true; card.classList.add('pinned'); showCard(t);
      return;
    }
    if (pinned && card.contains(e.target)) return;
    if (pinned) unpin();
  }, true);
  document.addEventListener('keydown', function (e) { if (pinned && e.key === 'Escape') unpin(); });
  // A double click on a person's box in the tree, or on their card, opens their page. The first click of the
  // pair has already re-centred the tree, so the box is remembered from that click and not read from where the second lands.
  // In the tree and the fan one click moves the view to a person and two open their page, so the move waits a moment for the second click.
  var waiting = null;
  document.addEventListener('click', function (e) {
    var b = e.target.closest ? e.target.closest('a.pbox[data-card], .fan path[data-p]') : null;
    if (!b || e.metaKey || e.ctrlKey || e.shiftKey || !e.detail || e.target.closest('.todo-i, .fold, .snd')) return;
    var id = b.dataset.card || b.dataset.p, to = b.getAttribute('href') || href({ p: id });
    e.preventDefault();
    e.stopPropagation();
    if (pinned) unpin();
    clearTimeout(waiting);
    if (e.detail > 1) return openSheet(id);
    waiting = setTimeout(function () { location.hash = to; }, 240);
  }, true);
  document.addEventListener('dblclick', function (e) {      // and on the card an (i) brings up
    if (card.hidden || !card.contains(e.target) || !cardFor || e.target.closest('a, button') || !P[cardFor.dataset.card]) return;
    var id = cardFor.dataset.card;
    e.preventDefault();
    if (pinned) unpin();
    openSheet(id);
  });
  // A double click opens the person's page over the view it was made in. A name in it turns to that person's page,
  // any other link leaves for the page it names, and Esc, the cross or a click outside puts it away.
  var sheet = null;
  function closeSheet() { if (!sheet) return; sheet.remove(); sheet = null; soundStop(); }
  function openSheet(id) {
    var was = st.p, html;
    hideCard();
    soundStop();
    st.p = id;
    html = V.person();
    st.p = was;
    if (!sheet) {
      sheet = document.createElement('div');
      sheet.className = 'sheetback';
      sheet.innerHTML = '<div class="sheet" role="dialog" aria-modal="true" tabindex="-1"></div>';
      sheet.addEventListener('click', function (e) {
        if (e.target === sheet || e.target.closest('.sheet-x')) return closeSheet();
        var a = e.target.closest('a[href^="#tab="]'), m = a && /[#&]tab=person&p=([^&]+)/.exec(a.getAttribute('href'));
        if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
        if (m && !a.classList.contains('sheet-full')) { e.preventDefault(); openSheet(decodeURIComponent(m[1])); } else if (a.getAttribute('href') === location.hash) closeSheet();
      });
      document.body.appendChild(sheet);
    }
    var box = sheet.firstChild;
    box.innerHTML = '<div class="sheet-bar"><a class="btn sheet-full" href="' + href({ tab: 'person', p: id }) + '">Full page</a><button class="btn sheet-x" aria-label="Close">×</button></div>' + html;
    box.setAttribute('aria-label', P[id].name);
    box.scrollTop = 0;
    box.focus({ preventScroll: true });
    soundShow();
  }
  document.addEventListener('keydown', function (e) { if (sheet && e.key === 'Escape' && !document.querySelector('.docview')) closeSheet(); }, true);
  main.addEventListener('mouseleave', hideCard);
  main.addEventListener('scroll', hideCard);
  document.addEventListener('click', hideCard);
  var resizeTimer;
  window.addEventListener('resize', function () { if (st.tab !== 'pedigree') return; clearTimeout(resizeTimer); resizeTimer = setTimeout(function () { if (st.tab === 'pedigree') render(true); }, 120); });
  window.addEventListener('hashchange', function () { if (pinned) unpin(); closeSheet(); var was = st.tab; read(); if (was !== st.tab && st.tab !== 'people') st.q = st.tab === 'households' ? '' : st.q; render(); soundShow(); });
  read();
  render();
  meLabel();
  }

  // ---------- where the data comes from ----------
  // On this computer, data/family.js has set window.KIN_DATA. On the web there is no such file:
  // family.enc holds the same data encrypted (tools/publish.js), opened here with a passphrase.
  function chrome(on) { ['tabs', 'toolbar', 'find', 'me'].forEach(function (id) { document.getElementById(id).hidden = !on; }); }
  async function unlock(buf, pass) {
    var b = new Uint8Array(buf), dv = new DataView(buf);
    if (String.fromCharCode(b[0], b[1], b[2], b[3]) !== 'KIN1') throw new Error('format');
    var material = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass.trim().normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
    var key = await crypto.subtle.deriveKey({ name: 'PBKDF2', salt: b.slice(8, 24), iterations: dv.getUint32(4), hash: 'SHA-256' }, material, { name: 'AES-GCM', length: 256 }, false, ['decrypt']);
    return crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.slice(24, 36) }, key, b.slice(36));
  }
  async function decrypt(buf, pass) {
    var plain = await unlock(buf, pass);
    var text = await new Response(new Blob([plain]).stream().pipeThrough(new DecompressionStream('gzip'))).text();
    return JSON.parse(text);
  }
  function lockScreen(buf) {
    chrome(false);
    main.innerHTML = '<form class="lock" id="lock"><h2>Family tree</h2><p>This page is private. Type the passphrase you were given.</p>' +
      '<input type="password" id="pass" autocomplete="current-password" autofocus placeholder="Passphrase">' +
      '<button class="btn" type="submit">Open</button><p class="lock-msg" id="lock-msg" role="alert"></p></form>';
    var form = document.getElementById('lock'), msg = document.getElementById('lock-msg');
    async function open(pass, typed) {
      msg.textContent = 'Opening…';
      try {
        var data = await decrypt(buf, pass);
        try { sessionStorage.setItem('kin.pass', pass); } catch (e) { /* private browsing */ }
        chrome(true);
        start(data);
      } catch (e) {
        try { sessionStorage.removeItem('kin.pass'); } catch (e2) { /* nothing kept */ }
        msg.textContent = typed ? 'That passphrase did not open it.' : '';
      }
    }
    form.addEventListener('submit', function (e) { e.preventDefault(); open(document.getElementById('pass').value, true); });
    var kept = null;
    try { kept = sessionStorage.getItem('kin.pass'); } catch (e) { /* none */ }
    if (kept) open(kept, false);        // a reload in the same tab does not ask again
  }
  if (window.KIN_DATA) return start(window.KIN_DATA);
  fetch('family.enc', { cache: 'no-store' }).then(function (r) { if (!r.ok) throw new Error('none'); return r.arrayBuffer(); }).then(lockScreen).catch(function () {
    chrome(false);
    main.innerHTML = /^(localhost|127\.|\[::1\])|^$/.test(location.hostname)
      ? '<p class="empty-note">No data yet. Run <code>python3 tools/export_data.py</code> in this folder, then reload.</p>'
      : '<p class="empty-note">Nothing is here yet.</p>';
  });
})();
