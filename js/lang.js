/*
 * lang.js - the explorer in other languages, and the switch in the top bar.
 *
 * The page is written in English. A language pack (lang/<code>.js) gives the same wording in another
 * language: `words` for a whole piece of text, and `rules` for text with a name or a number in it, or text
 * such as a relationship that the pack works out. This file
 * puts the pack's wording in place of the English as the page is drawn. Text from the family's records
 * (stories, notes, the wording of facts) is left as it was written: a story or a note is not looked at at all,
 * so a word such as "and" between two names in it stays as its writer put it.
 *
 * window.KIN_LANGS lists the languages a family's page offers, the first being the one it opens in; it comes
 * from `languages:` in the family's kin.yaml. With one language there is no switch. A visitor's choice is
 * kept in their browser.
 */
(function () {
  'use strict';
  var PACKS = window.KIN_PACKS || {};
  var offered = (window.KIN_LANGS || ['en']).filter(function (c, i, all) { return (c === 'en' || PACKS[c]) && all.indexOf(c) === i; });
  if (!offered.length) offered = ['en'];
  var saved = null;
  try { saved = localStorage.getItem('kin.lang'); } catch (e) { /* private browsing */ }
  var code = offered.indexOf(saved) >= 0 ? saved : offered[0], pack = PACKS[code] || null;
  document.documentElement.lang = pack && pack.html || code;

  var words = pack ? Object.assign({}, pack.words) : {}, missed = {};
  var rules = pack ? (pack.rules || []).map(function (r) { return [new RegExp('^(?:' + r[0] + ')$', r[2] || ''), r[1]]; }) : [];
  // One piece of text. In a rule's wording $1 is what the first bracket caught, and {$1} is that text translated in turn.
  function core(s) {
    if (Object.prototype.hasOwnProperty.call(words, s)) return words[s];
    for (var i = 0; i < rules.length; i++) {
      var m = rules[i][0].exec(s);
      if (!m) continue;
      if (typeof rules[i][1] === 'function') { var made = rules[i][1](m, t); if (made != null) return made; continue; }      // a rule that works its wording out
      return rules[i][1].replace(/\{\$(\d)\}|\$(\d)/g, function (all, a, b) { var v = m[a || b] == null ? '' : m[a || b]; return a ? t(v) : v; });
    }
    return null;
  }
  function t(s) {
    if (!pack || s == null) return s;
    var text = String(s), inner = text.trim();
    if (!inner || !/[A-Za-z]/.test(inner)) return text;
    var out = core(inner);
    if (out == null) { missed[inner] = (missed[inner] || 0) + 1; return text; }
    return text.slice(0, text.indexOf(inner)) + out + text.slice(text.indexOf(inner) + inner.length);
  }
  var ATTRS = ['title', 'placeholder', 'aria-label', 'alt', 'data-tip'], done = new WeakMap();      // done: a piece of text already put into the language
  function element(el) {
    for (var i = 0; i < ATTRS.length; i++) {
      var v = el.getAttribute(ATTRS[i]), was = done.get(el) || {};
      if (v && was[ATTRS[i]] !== v) { var n = t(v); was[ATTRS[i]] = n; done.set(el, was); if (n !== v) el.setAttribute(ATTRS[i], n); }
    }
  }
  function kept(el) { return !el || /^(SCRIPT|STYLE|TEXTAREA|CODE|DATALIST|OPTION)$/.test(el.nodeName) || (el.closest && el.closest('[data-own-words], .story, .findings')); }
  function walk(node) {
    if (node.nodeType === 3) {
      if (kept(node.parentNode)) return;
      if (done.get(node) === node.nodeValue) return;
      var n = t(node.nodeValue);
      done.set(node, n);
      if (n !== node.nodeValue) node.nodeValue = n;
      return;
    }
    if (node.nodeType !== 1 || kept(node)) return;
    element(node);
    for (var c = node.firstChild; c; c = c.nextSibling) walk(c);
  }
  // A family's own list of words (family/translations/<code>.json) is looked at before the pack's: a source type
  // or a fact name of the family's own making gets its wording there.
  function add(more) { if (pack && more) Object.keys(more).forEach(function (k) { words[k] = more[k]; }); }
  window.KinLang = { code: code, offered: offered, t: t, missed: missed, add: add };

  // The switch: the languages by their own names. Two or three are buttons side by side, more are a list.
  function name(c) { return c === 'en' ? 'English' : PACKS[c].name || c; }
  function choose(c) {
    try { localStorage.setItem('kin.lang', c); } catch (e) { /* not kept */ }
    location.reload();
  }
  function addSwitch() {
    var bar = document.querySelector('header.bar'), before = document.getElementById('theme');
    if (!bar || offered.length < 2 || document.getElementById('lang')) return;
    var box;
    if (offered.length <= 3) {
      box = document.createElement('span');
      box.className = 'seg lang';
      box.setAttribute('role', 'group');
      offered.forEach(function (c) {
        var b = document.createElement('button');
        b.type = 'button'; b.textContent = name(c); b.lang = PACKS[c] && PACKS[c].html || c;
        if (c === code) b.className = 'on';
        b.addEventListener('click', function () { if (c !== code) choose(c); });
        box.appendChild(b);
      });
    } else {
      box = document.createElement('select');
      box.className = 'lang';
      offered.forEach(function (c) { var o = document.createElement('option'); o.value = c; o.textContent = name(c); o.selected = c === code; box.appendChild(o); });
      box.addEventListener('change', function () { choose(box.value); });
    }
    box.id = 'lang';
    box.setAttribute('aria-label', 'Language');
    box.setAttribute('data-own-words', '');
    bar.insertBefore(box, before);
  }
  function begin() {
    addSwitch();
    if (!pack) return;
    walk(document.body);
    document.title = t(document.title);
    new MutationObserver(function (list) {
      list.forEach(function (m) {
        if (m.type === 'childList') m.addedNodes.forEach(walk);
        else if (m.type === 'characterData') walk(m.target);
        else if (m.target.nodeType === 1 && !kept(m.target)) element(m.target);
      });
    }).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ATTRS });
  }
  if (document.body) begin(); else document.addEventListener('DOMContentLoaded', begin);
})();
