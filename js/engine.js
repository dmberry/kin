/*
 * engine.js - the genealogy engine: pure functions over the exported family data, no DOM.
 * Runs in the browser (window.KinEngine) and in Node (require), so tests/engine.test.js can
 * check it without a page.
 *
 *   var K = KinEngine(data)          data as tools/export_data.py writes it
 *   K.year(id | date)                a year from a kintrace date ("1868-03-02", "~1868", "1868")
 *   K.ancestors(id)                  Map id -> { gen, ahn: [ahnentafel numbers] }
 *   K.ahnentafel(id, gens)           array, index = ahnentafel number, value = id or undefined
 *   K.descendants(id)                Map id -> generation below
 *   K.side(rootId, 'all'|'father'|'mother')   Set of ids: blood relatives through that parent,
 *                                    with their spouses; null for 'all'
 *   K.relationship(a, b)             { text, kind, common } : what b is to a
 *   K.path(a, b)                     [{ id, step }] by parent, child and spouse links
 *   K.completeness(id, gens, side)   [{ gen, found, possible }]
 *   K.line(id, 'f'|'m')              ids up one parent at a time
 *   K.checks()                       [{ kind, level, id, text, also }]
 *   K.households()                   [{ year, ref, place, members }]
 *   K.places(ids) / K.surnames(ids)  counts
 *   K.standing(id)                   'record' | 'trees' | 'none': what a person's facts cite
 */
(function (root) {
  'use strict';

  function KinEngine(data) {
    var P = data.people, S = data.sources || {};
    var ids = Object.keys(P);
    // A surname written as "Unknown" or "?" is no surname: the person is listed by the name they have.
    ids.forEach(function (id) { if (/^(unknown|ukjent|okänd|n\.?n\.?|\?+|-+)$/i.test(String(P[id].surname || '').trim())) P[id].surname = ''; });
    var kids = {}, K = {};
    ids.forEach(function (id) {
      ['f', 'm'].forEach(function (r) {
        var par = P[id][r];
        if (par && P[par]) (kids[par] = kids[par] || []).push(id);
      });
    });

    function year(x) {
      var s = P[x] ? P[x].b : x;
      var m = /(\d{4})/.exec(String(s == null ? '' : s));
      return m ? +m[1] : null;
    }
    function deathYear(id) { var m = /(\d{4})/.exec(String(P[id].d || '')); return m ? +m[1] : null; }
    function parents(id) { var p = P[id] || {}; return [p.f, p.m].filter(function (x) { return x && P[x]; }); }
    function spouses(id) {
      var out = (P[id].sp || []).filter(function (x) { return P[x]; });
      (kids[id] || []).forEach(function (c) {               // the other parent of a child, where no marriage is recorded
        parents(c).forEach(function (o) { if (o !== id && out.indexOf(o) < 0) out.push(o); });
      });
      return out;
    }
    function children(id) {
      return (kids[id] || []).slice().sort(function (a, b) { return (year(a) || 9999) - (year(b) || 9999); });
    }
    function siblings(id) {
      var out = [];
      parents(id).forEach(function (p) { (kids[p] || []).forEach(function (c) { if (c !== id && out.indexOf(c) < 0) out.push(c); }); });
      return out.sort(function (a, b) { return (year(a) || 9999) - (year(b) || 9999); });
    }

    // ---------- ancestors and descendants ----------
    function ancestors(id) {
      var out = new Map();
      (function up(x, gen, ahn) {
        if (!x || !P[x] || gen > 40) return;
        if (gen > 0) {
          var e = out.get(x);
          if (!e) out.set(x, { gen: gen, ahn: [ahn] });
          else { e.ahn.push(ahn); if (gen < e.gen) e.gen = gen; }   // reached twice: cousins married
        }
        up(P[x].f, gen + 1, ahn * 2);
        up(P[x].m, gen + 1, ahn * 2 + 1);
      })(id, 0, 1);
      return out;
    }
    function ahnentafel(id, gens) {
      var out = [];
      (function up(x, gen, n) {
        if (!x || !P[x] || gen > gens) return;
        out[n] = x;
        up(P[x].f, gen + 1, n * 2);
        up(P[x].m, gen + 1, n * 2 + 1);
      })(id, 0, 1);
      return out;
    }
    function descendants(id) {
      var out = new Map(), q = [[id, 0]];
      while (q.length) {
        var cur = q.shift();
        (kids[cur[0]] || []).forEach(function (c) { if (!out.has(c)) { out.set(c, cur[1] + 1); q.push([c, cur[1] + 1]); } });
      }
      return out;
    }
    function line(id, r) { var out = []; while (id && P[id] && out.indexOf(id) < 0) { out.push(id); id = P[id][r]; } return out; }

    var sideCache = {};
    function side(rootId, which) {
      if (!which || which === 'all' || !P[rootId]) return null;
      var key = rootId + '|' + which;
      if (sideCache[key]) return sideCache[key];
      var start = P[rootId][which === 'father' ? 'f' : 'm'], set = new Set([rootId]);
      if (start && P[start]) {
        var anc = Array.from(ancestors(start).keys()).concat([start]);
        anc.forEach(function (a) { set.add(a); descendants(a).forEach(function (_, d) { set.add(d); }); });
        Array.from(set).forEach(function (x) { spouses(x).forEach(function (s) { set.add(s); }); });
      }
      return (sideCache[key] = set);
    }

    function completeness(id, gens, which) {
      var start = which === 'father' ? P[id].f : which === 'mother' ? P[id].m : id;
      var shift = which && which !== 'all' ? 1 : 0, rows = [];
      var counts = {};
      if (start && P[start]) {
        if (shift) counts[1] = 1;
        ancestors(start).forEach(function (e) { e.ahn.forEach(function (n) { var g = Math.floor(Math.log2(n)) + shift; counts[g] = (counts[g] || 0) + 1; }); });
      }
      for (var g = 1; g <= gens; g++) rows.push({ gen: g, found: counts[g] || 0, possible: Math.pow(2, g - shift) });
      return rows;
    }

    // ---------- relationship ----------
    function depths(id) { var m = new Map([[id, 0]]); ancestors(id).forEach(function (e, a) { m.set(a, e.gen); }); return m; }
    function ord(n) { var s = ['th', 'st', 'nd', 'rd'], v = n % 100; return n + (s[(v - 20) % 10] || s[v] || s[0]); }
    function greats(n) { return n <= 0 ? '' : n === 1 ? 'great-' : n === 2 ? 'great-great-' : ord(n) + ' great-'; }
    function sexed(id, m, f, n) { var s = (P[id].sex || '')[0]; return s === 'M' ? m : s === 'F' ? f : n; }

    var NTH = ['', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth'];

    function blood(a, b, who) {
      if (a === b) return { text: 'the same person', say: 'the same person', kind: 'self', common: [a] };
      var da = depths(a), db = depths(b), best = null, common = [];
      da.forEach(function (x, id) {
        if (!db.has(id)) return;
        var y = db.get(id), sum = x + y;
        if (!best || sum < best.sum) { best = { sum: sum, x: x, y: y }; common = [id]; }
        else if (sum === best.sum && x === best.x) common.push(id);
      });
      if (!best) return null;
      var x = best.x, y = best.y, text, kind;
      if (y === 0) {            // b is an ancestor of a
        kind = 'ancestor';
        text = x === 1 ? sexed(b, 'father', 'mother', 'parent')
          : greats(x - 2) + sexed(b, 'grandfather', 'grandmother', 'grandparent');
      } else if (x === 0) {     // b is a descendant of a
        kind = 'descendant';
        text = y === 1 ? sexed(b, 'son', 'daughter', 'child')
          : greats(y - 2) + sexed(b, 'grandson', 'granddaughter', 'grandchild');
      } else if (x === 1 && y === 1) {
        kind = 'sibling';
        var full = parents(a).length === 2 && parents(b).length === 2 && common.length < 2;
        text = (full ? 'half-' : '') + sexed(b, 'brother', 'sister', 'sibling');
      } else if (y === 1) {     // b is a sibling of a's ancestor
        kind = 'collateral';
        text = greats(x - 2) + sexed(b, 'uncle', 'aunt', 'uncle or aunt');
      } else if (x === 1) {
        kind = 'collateral';
        text = greats(y - 2) + sexed(b, 'nephew', 'niece', 'nephew or niece');
      } else {
        // Cousins of one generation are named outright. Others are put by way of the generation they share with the cousin:
        // "second cousin of one of your great-great-grandparents", "daughter of your first cousin".
        kind = 'cousin';
        var nth = NTH[Math.min(x, y) - 1] || ord(Math.min(x, y) - 1), rem = x - y;
        if (!rem) text = nth + ' cousin';
        else if (rem > 0) {
          var up = parents(a).filter(function (q) { var d = depths(q); return common.some(function (c) { return d.get(c) === y; }); })[0];
          text = nth + ' cousin of ' + (rem === 1 && up ? who + ' ' + sexed(up, 'father', 'mother', 'parent') : 'one of ' + who + ' ' + greats(rem - 2) + 'grandparents');
        } else text = (rem === -1 ? sexed(b, 'son', 'daughter', 'child') : greats(-rem - 2) + sexed(b, 'grandson', 'granddaughter', 'grandchild')) + ' of ' + who + ' ' + nth + ' cousin';
        if (rem) return { text: text, say: text, kind: kind, common: common, up: x, down: y };
      }
      return { text: text, say: who + ' ' + text, kind: kind, common: common, up: x, down: y };
    }

    // `text` is the relationship on its own, for a place that has already said whose it is ("great-uncle"); `say` says whose ("your great-uncle").
    // The two are the same where the words need the person in the middle of them.
    function shortName(id) { var n = P[id].name.split(/\s+/); return n.length > 1 ? n[0] + ' ' + n[n.length - 1] : n[0]; }
    function relationship(a, b) {
      if (!P[a] || !P[b]) return null;
      var who = a === data.root && data.known !== false ? 'your' : shortName(a) + '\u2019s', r = blood(a, b, who);
      if (r) return r;
      if (spouses(a).indexOf(b) >= 0) { var t = sexed(b, 'husband', 'wife', 'spouse'); return { text: t, say: who + ' ' + t, kind: 'spouse', common: [] }; }
      var sb = spouses(b), i, via, say;
      for (i = 0; i < sb.length; i++) {
        via = blood(a, sb[i], who);
        if (via) {
          say = sexed(b, 'husband', 'wife', 'spouse') + ' of ' + (via.text === via.say ? 'a ' : '') + via.say;
          return { text: say, say: say, kind: 'by marriage', common: via.common, via: sb[i] };
        }
      }
      var sa = spouses(a);
      for (i = 0; i < sa.length; i++) {
        via = blood(sa[i], b, who + ' ' + sexed(sa[i], 'husband\u2019s', 'wife\u2019s', 'spouse\u2019s'));
        if (via) return { text: via.say, say: via.say, kind: 'by marriage', common: via.common, via: sa[i] };
      }
      return null;
    }

    function path(a, b) {
      if (!P[a] || !P[b]) return null;
      var prev = new Map([[a, null]]), q = [a];
      while (q.length) {
        var cur = q.shift();
        if (cur === b) break;
        var next = [];
        parents(cur).forEach(function (x) { next.push([x, cur === P[cur].f ? '' : (x === P[cur].f ? 'father' : 'mother')]); });
        children(cur).forEach(function (x) { next.push([x, sexed(x, 'son', 'daughter', 'child')]); });
        spouses(cur).forEach(function (x) { next.push([x, sexed(x, 'husband', 'wife', 'spouse')]); });
        next.forEach(function (n) { if (!prev.has(n[0])) { prev.set(n[0], [cur, n[1]]); q.push(n[0]); } });
      }
      if (!prev.has(b)) return null;
      var out = [], at = b;
      while (at) { var p = prev.get(at); out.unshift({ id: at, step: p ? p[1] : '' }); at = p ? p[0] : null; }
      return out;
    }

    // ---------- evidence ----------
    var TREES = /member trees|family trees|family tree file/i;
    function isTree(sid) { var s = S[sid]; return !s || !!s.tree || TREES.test(s.title || ''); }
    function standing(id) {
      var cited = {};
      (P[id].src || []).forEach(function (s) { cited[s] = 1; });
      (P[id].facts || []).forEach(function (f) { (f[3] || []).forEach(function (s) { cited[s] = 1; }); });
      var all = Object.keys(cited).filter(function (s) { return S[s]; });
      if (all.some(function (s) { return !isTree(s); })) return 'record';
      return all.length ? 'trees' : 'none';
    }

    // ---------- checks ----------
    function checks() {
      var out = [], now = new Date().getFullYear();
      function add(kind, level, id, text, also) { out.push({ kind: kind, level: level, id: id, text: text, also: also || [] }); }
      ids.forEach(function (id) {
        var p = P[id], b = year(id), d = deathYear(id);
        if (b && d && d < b) add('Died before birth', 'error', id, 'born ' + b + ', died ' + d);
        if (b && d && d - b > 105) add('Age over 105', 'warn', id, 'born ' + b + ', died ' + d + ' (' + (d - b) + ')');
        if (p.living && b && now - b > 105) add('Marked living, born over 105 years ago', 'warn', id, 'born ' + b);
        [['m', 'Mother', 14, 48], ['f', 'Father', 14, 70]].forEach(function (r) {
          var par = p[r[0]];
          if (!par || !P[par]) return;
          var pb = year(par), pd = deathYear(par);
          if (b && pb) {
            var age = b - pb;
            if (age < r[2]) add(r[1] + ' too young', age <= 0 ? 'error' : 'warn', id, r[1].toLowerCase() + ' ' + P[par].name + ' born ' + pb + ', child born ' + b + ' (' + age + ')', [par]);
            else if (age > r[3]) add(r[1] + ' too old', 'warn', id, r[1].toLowerCase() + ' ' + P[par].name + ' born ' + pb + ', child born ' + b + ' (' + age + ')', [par]);
          }
          if (b && pd && b - pd > (r[0] === 'm' ? 0 : 1)) add('Born after ' + r[1].toLowerCase() + "'s death", 'error', id, r[1].toLowerCase() + ' ' + P[par].name + ' died ' + pd + ', child born ' + b, [par]);
        });
        var births = {};
        (p.facts || []).forEach(function (f) { if (f[0] === 'Born') { var y = /(\d{4})/.exec(f[1]); if (y) births[y[1]] = 1; } });
        var ys = Object.keys(births).map(Number);
        if (ys.length > 1 && Math.max.apply(null, ys) - Math.min.apply(null, ys) > 3) add('Birth years disagree', 'warn', id, ys.sort().join(', '));
        var sp = (p.sp || []).filter(function (x) { return P[x]; });
        sp.forEach(function (s) {
          var sb = year(s);
          if (b && sb && Math.abs(b - sb) > 35 && id < s) add('Spouses over 35 years apart', 'warn', id, p.name + ' born ' + b + ', ' + P[s].name + ' born ' + sb, [s]);
        });
      });
      // possible duplicates: same name and a birth year within one, sharing a parent or a birthplace
      var byName = {};
      ids.forEach(function (id) { var k = (P[id].name || '').toLowerCase().replace(/[^\p{L} ]/gu, '').trim(); if (k) (byName[k] = byName[k] || []).push(id); });
      Object.keys(byName).forEach(function (k) {
        var g = byName[k];
        for (var i = 0; i < g.length; i++) for (var j = i + 1; j < g.length; j++) {
          var a = g[i], b = g[j], ya = year(a), yb = year(b);
          if (!ya || !yb || Math.abs(ya - yb) > 1) continue;
          var shared = (P[a].f && P[a].f === P[b].f) || (P[a].m && P[a].m === P[b].m) || (P[a].bp && P[a].bp === P[b].bp);
          if (shared) add('Possible duplicate', 'warn', a, 'the same name, born ' + ya + (ya === yb ? '' : ' and ' + yb), [b]);
        }
      });
      return out;
    }

    // ---------- households: people cited to the same census page ----------
    function households() {
      var map = {};
      ids.forEach(function (id) {
        (P[id].facts || []).forEach(function (f) {
          if (f[0] !== 'Residence' && f[0] !== 'Census') return;
          var re = /(S\d+):\s*Class:\s*([A-Z]+\s?\d+);\s*Piece:\s*(\d+);\s*Folio:\s*(\d+);\s*Page:\s*(\d+)/g, m;
          while ((m = re.exec(f[4] || ''))) {
            var cls = m[2].replace(/\s/g, ''), key = cls + '/' + m[3] + '/' + m[4] + '/' + m[5];
            var y = /(\d{4})/.exec(f[1]) || /(\d{4})/.exec((S[m[1]] || {}).title || '');
            var h = map[key] = map[key] || { key: key, year: y ? +y[1] : null, ref: cls + ' ' + m[3] + ', folio ' + m[4] + ', page ' + m[5], source: m[1], place: '', members: [] };
            if (h.members.indexOf(id) < 0) h.members.push(id);
            var place = f[1].replace(/^\s*\d{4},?\s*/, '');
            if (place && !h.place) h.place = place;
          }
        });
      });
      return Object.keys(map).map(function (k) { return map[k]; }).sort(function (a, b) { return (a.year || 0) - (b.year || 0) || a.place.localeCompare(b.place); });
    }

    // ---------- places and surnames ----------
    var COUNTRY = /^(england|wales|scotland|ireland|united kingdom|uk|great britain)$/i;
    function placeOf(id) {
      var parts = String(P[id].bp || '').split(',').map(function (x) { return x.trim(); }).filter(Boolean);
      if (!parts.length) return null;
      var country = COUNTRY.test(parts[parts.length - 1]) ? parts.pop() : '';
      var county = parts.length > 1 ? parts.pop() : (country ? '' : '');
      return { place: parts.join(', ') || county || country, county: county || country || 'Not stated', country: country };
    }
    function tally(list, fn) {
      var m = {};
      list.forEach(function (id) { var k = fn(id); if (k) (m[k] = m[k] || []).push(id); });
      return Object.keys(m).map(function (k) { return { name: k, ids: m[k] }; }).sort(function (a, b) { return b.ids.length - a.ids.length || a.name.localeCompare(b.name); });
    }
    function places(list) {
      return tally(list, function (id) { var p = placeOf(id); return p && p.county; }).map(function (c) {
        c.places = tally(c.ids, function (id) { return placeOf(id).place; });
        return c;
      });
    }
    function surnames(list) { return tally(list, function (id) { return P[id].surname; }); }

    // Where on the map a place in the records is: the first town its text names, so "7 Mill Street, Sheffield" is
    // Sheffield. A town's name inside a street or district ("Barnsley Road", "Thirsk registration district") does not count.
    var TOWNS = (data.towns || []).map(function (t) {
      // Letters of any alphabet end a name, so "Bø" is not found inside "Bøen". A spelling that cannot be read
      // that way (an old pattern with its own escapes) is read as plain Latin letters.
      var tail = "(?! (?:Road|Rd|Street|St|Lane|Avenue|Terrace|Villas|Close|Cres[cs]?ent|Drive|Grove|Court|Passage|Hospital|Workhouse|Union|registration|district|gate|gata|vei|veien|vegen)\\b)", re;
      try { re = new RegExp("(?<![\\p{L}'])(?:" + String(t[3]).replace(/\\([-' ,])/g, '$1') + ")(?![\\p{L}])" + tail, 'iu'); }
      catch (e) { re = new RegExp("(?<![A-Za-z'])(?:" + t[3] + ")(?![A-Za-z])" + tail, 'i'); }
      return { name: t[0], lat: t[1], lon: t[2], re: re };
    }), townCache = {};
    function locate(text) {
      if (!text) return null;
      if (townCache[text] !== undefined) return townCache[text];
      var best = null;
      TOWNS.forEach(function (t) {
        var m = t.re.exec(text);
        if (m && (!best || m.index < best.at || (m.index === best.at && m[0].length > best.len))) best = { town: t, at: m.index, len: m[0].length };
      });
      return (townCache[text] = best && best.town);
    }
    // Generations from a person, for everyone joined to them: a parent is one back, a child one on, a wife or husband level.
    function generations(id) {
      var m = new Map([[id, 0]]), line = [id];
      for (var i = 0; i < line.length; i++) {
        var x = line[i], g = m.get(x);
        [[parents(x), 1], [spouses(x), 0], [children(x), -1]].forEach(function (k) {
          k[0].forEach(function (y) { if (P[y] && !m.has(y)) { m.set(y, g + k[1]); line.push(y); } });
        });
      }
      return m;
    }

    // Class, read from the work a person did, in the broad groups of the Registrar General's social classes. A person's own
    // jobs decide it, the commonest group among them, the higher if two are level. Without a job of her own a wife is put with
    // her husband, and otherwise a person with their father, then their mother. Nothing is said of the living.
    var CLASSES = [
      ['Professional', /professor|doctor|surgeon|solicitor|clergy|vicar|rector|vicar of|fellow|curate|ordained|architect|barrister|teacher|schoolmaster|programmer|accountant|\bprest|sogneprest|kapellan|\blege\b|lærer|sorenskriver|\bfogd|advokat|ingeniør|präst|läkare|lärare/],
      ['Lower middle class', /\bdealer|shopkeeper|lecturer|master (?:boot|builder|baker)|merchant\b|grocer\b|publican|victualler|clerk|manager|maltster|malster|farmer|yeoman|own account|inspector|kjøpmann|kjopmann|handelsmann|landhandler|lensmann|gårdbruker|gardbruker|gaardbruker|gårdmann|gardmann|\bbonde\b|selveier|leilending|gjestgiver|skipper|skipsreder|bestyrer|kontorist|köpman|handlare|hemmansägare|lantbrukare/],
      ['Farm labouring class', /agricultural lab|farm lab|ag\.? lab|plough|husmann|husmand|innerst|gårdsarbeider|gardsarbeider|jordbruksarbeider|\bdreng\b|gjeter|budeie|torpare|\bdräng\b|statare/],
      ['Unskilled working class', /labourer|navvy|coal heaver|dirt washer|charwoman|charring|sweeper|hawker|dagarbeider|daglønner|løsarbeider|arbeider\b|arbetare\b/],
      ['Semi-skilled working class', /tjenestepike|tjenestejente|tjenestegutt|\btjener|\bpiga\b|\bkusk\b|fisker|fiskare|sjømann|matros|sjöman|fisherman|seaman|sailor|warehouse|stoker|waggoner|wagoner|(?<!engine )driver|delivering|delivery|remov|riveter's assistant|rivet heater|drayman|servant|laundry|laundress|packer|porter|press worker|wrapper|café|fettler|motorman|carter|machine tool|solderer|council worker|boot binder|capstan|driller|button|cycle trade|cycle worker/],
      ['Skilled working class', /\w/]], RANK = { 'Professional': 5, 'Lower middle class': 4, 'Skilled working class': 3, 'Semi-skilled working class': 2, 'Farm labouring class': 1.5, 'Unskilled working class': 1 };
    // A family's own wording for a job that the rules above would put in the wrong group is in its records
    // (family/jobs.json: a class, and the phrases that mean it) and is looked at first.
    var OWN = data.jobs || {};
    function jobClass(job) {
      var j = String(job || '').toLowerCase().trim(), own = null;
      if (!j || /^(scholar|student|a-level|university student|at school|unpaid|retired)/.test(j)) return null;
      Object.keys(OWN).forEach(function (c) { if (!own && RANK[c] && (OWN[c] || []).some(function (w) { return j.indexOf(String(w).toLowerCase()) >= 0; })) own = c; });
      return own || CLASSES.filter(function (c) { return c[1].test(j); })[0][0];
    }
    function ownClass(id) {
      var p = P[id], jobs = (p.facts || []).filter(function (f) { return f[0] === 'Occupation' && f[2] !== 'H'; }).map(function (f) { return f[1]; }), n = {}, best = null;
      if (!jobs.length && p.occ) jobs = p.occ.split(/,\s*(?:later )?/);
      jobs.forEach(function (j) { var c = jobClass(j); if (c) n[c] = (n[c] || 0) + 1; });
      Object.keys(n).forEach(function (c) { if (!best || n[c] > n[best] || (n[c] === n[best] && RANK[c] > RANK[best])) best = c; });
      return best;
    }
    function socialClass(id) {
      var p = P[id], c, h, i, par;
      if (!p || p.living) return null;
      if (p.cls) return { name: p.cls, from: null, why: 'given in the record' };
      var boy = (p.facts || []).filter(function (f) { return f[0] === 'Occupation'; }), young = boy.length && boy.every(function (f) { var y = /\b(1[5-9]\d\d|20\d\d)\b/.exec(f[1]), b = year(id); return y && b && +y[1] - b < 16; });
      if ((c = ownClass(id)) && !(young && p.f && ownClass(p.f))) return { name: c, from: id, why: 'own' };
      h = spouses(id);
      if (p.sex === 'F') for (i = 0; i < h.length; i++) if ((c = ownClass(h[i]))) return { name: c, from: h[i], why: 'husband' };
      par = parents(id);
      for (i = 0; i < par.length; i++) if ((c = ownClass(par[i]))) return { name: c, from: par[i], why: par[i] === p.f ? 'father' : 'mother' };
      return null;
    }

    K.people = P; K.sources = S; K.ids = ids; K.root = data.root;
    K.year = year; K.deathYear = deathYear; K.parents = parents; K.spouses = spouses; K.children = children; K.siblings = siblings;
    K.ancestors = ancestors; K.ahnentafel = ahnentafel; K.descendants = descendants; K.line = line; K.side = side;
    K.completeness = completeness; K.relationship = relationship; K.path = path;
    K.standing = standing; K.isTree = isTree; K.checks = checks; K.households = households;
    K.places = places; K.surnames = surnames; K.placeOf = placeOf; K.locate = locate; K.towns = TOWNS.map(function (t) { return { name: t.name, lat: t.lat, lon: t.lon }; }); K.generations = generations; K.socialClass = socialClass; K.jobClass = jobClass;
    return K;
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = KinEngine;
  else root.KinEngine = KinEngine;
})(typeof window !== 'undefined' ? window : globalThis);
