/* ClassTrack importer: pulls student names (and roll numbers) out of old attendance files.
   Supports text PDFs (pdf.js), scanned PDFs / photos (Tesseract.js OCR, loaded only when needed) and CSV/TXT.
   The parser is pure and has no DOM dependency, so it can be unit-tested in Node. */
(function (root) {
  'use strict';

  var STOP = new Set(('name names student students roll rollno no nos number sr sno serial reg registration id class section sec subject ' +
    'date month week day days status attendance present absent leave late total percentage percent remarks remark signature sign teacher sheet ' +
    'gr grn report monthly daily weekly list of the and father guardian phone mobile contact address gender male female sex page from to for by with year ' +
    'semester sem batch program programme course shift morning evening term session grade marks holiday holidays working summary incharge principal ' +
    'hod head department dept institute institution college school university academy board government govt technology technical polytechnic ' +
    'education directorate sindh punjab pakistan karachi lahore islamabad monday tuesday wednesday thursday friday saturday sunday ' +
    'january february march april may june july august september october november december').split(/\s+/));
  var MARK = /^(pr|ab|lv|ph|na)$/i;
  var NAME_TOK = /^[A-Za-z؀-ۿ][A-Za-z؀-ۿ.'’\-]*$/;
  var ROLL_TOK = /^(?=.*\d)[A-Za-z0-9][A-Za-z0-9\-\/_.]{0,19}$/;

  function isNameTok(w) {
    if (!NAME_TOK.test(w)) return false;
    var bare = w.replace(/[.'’\-]+$/g, '');
    if (bare.length < 2 && !/^[A-Za-z]\.$/.test(w)) return false;
    var low = bare.toLowerCase();
    if (STOP.has(low) || MARK.test(low)) return false;
    return true;
  }

  /* ---------- text items (x, y, w, h) -> lines of cells ---------- */
  function linesFromItems(items) {
    items = items.filter(function (i) { return i && i.s && String(i.s).trim(); });
    if (!items.length) return [];
    var hs = items.map(function (i) { return i.h || 0; }).filter(Boolean).sort(function (a, b) { return a - b; });
    var med = hs.length ? hs[hs.length >> 1] : 8;
    var tol = Math.max(1.5, med * 0.45);
    items.sort(function (a, b) { return (b.y - a.y) || (a.x - b.x); });
    var rows = [];
    items.forEach(function (it) {
      var last = rows[rows.length - 1];
      if (last && Math.abs(last.y - it.y) <= tol) last.items.push(it);
      else rows.push({ y: it.y, items: [it] });
    });
    return rows.map(function (ln) {
      ln.items.sort(function (a, b) { return a.x - b.x; });
      var cells = [], spans = [], cur = null, prev = null, x0 = 0;
      ln.items.forEach(function (it) {
        var s = String(it.s).trim();
        var cw = (it.w && it.s.length) ? it.w / String(it.s).length : (it.h || 8) * 0.5;
        if (prev) {
          var pcw = (prev.w && String(prev.s).length) ? prev.w / String(prev.s).length : (prev.h || 8) * 0.5;
          var gap = it.x - (prev.x + (prev.w || 0));
          if (gap > Math.max(pcw, cw) * 1.8 + 0.01) { cells.push(cur); spans.push({ x0: x0, x1: prev.x + (prev.w || 0) }); cur = s; x0 = it.x; }
          else cur += (gap > Math.min(pcw, cw) * 0.25 ? ' ' : '') + s;
        } else { cur = s; x0 = it.x; }
        prev = it;
      });
      cells.push(cur); spans.push({ x0: x0, x1: prev.x + (prev.w || 0) });
      return { cells: cells, spans: spans, text: cells.join('  ') };
    });
  }

  function tidy(name) {
    name = name.replace(/[\s]+/g, ' ').replace(/^[\-.\s]+|[\-.\s]+$/g, '');
    var letters = name.replace(/[^A-Za-z]/g, '');
    if (letters && (letters === letters.toUpperCase() || letters === letters.toLowerCase())) {
      name = name.toLowerCase().replace(/(^|[\s\-'])([a-z])/g, function (m, a, b) { return a + b.toUpperCase(); });
    }
    return name;
  }
  function norm(name) { return String(name).toLowerCase().replace(/[^a-z0-9؀-ۿ]+/g, ' ').trim(); }

  /* ---------- one line -> candidate student ---------- */
  function parseLine(cells, field) {
    var toks = [];
    cells.forEach(function (c, ci) { String(c).split(/\s+/).filter(Boolean).forEach(function (w) { toks.push({ w: w, ci: ci }); }); });
    var runs = [], cur = null;
    toks.forEach(function (t, i) {
      if (isNameTok(t.w)) {
        if (cur && cur.ci === t.ci && cur.end === i - 1) { cur.end = i; cur.len++; }
        else { cur = { start: i, end: i, ci: t.ci, len: 1 }; runs.push(cur); }
      }
    });
    var best = null;
    for (var r = 0; r < runs.length; r++) if (runs[r].len >= 2 && runs[r].len <= 6) { best = runs[r]; break; }
    function numsBefore(run) {
      var out = [];
      for (var i = 0; i < run.start; i++) { var w = toks[i].w.replace(/[.)]+$/, ''); if (ROLL_TOK.test(w)) out.push(w); }
      return out;
    }
    if (!best) {
      for (var q = 0; q < runs.length; q++) {
        if (runs[q].len === 1 && toks[runs[q].start].w.length >= 3 && numsBefore(runs[q]).length) { best = runs[q]; break; }
      }
    }
    if (!best) return null;
    var nums = numsBefore(best);
    var name = toks.slice(best.start, best.end + 1).map(function (t) { return t.w; }).join(' ');
    var rowCls = '';
    cells.forEach(function (c, ci) { if (ci !== best.ci && !rowCls) rowCls = classFrom(c); });
    var father = '';
    for (var f = 0; f < runs.length && !father; f++) {
      if (runs[f] !== best && runs[f].ci > best.ci && runs[f].len <= 5) father = tidy(toks.slice(runs[f].start, runs[f].end + 1).map(function (t) { return t.w; }).join(' '));
    }
    /* no column headers: with 2+ numbers before the name the first is usually the serial no., the last the roll / GR no. */
    var pick = nums.length ? (field === 'serial' ? nums[0] : nums[nums.length - 1]) : '';
    return { name: tidy(name), father: father, roll: pick, hasNum: nums.length > 0, words: best.len, rowCls: rowCls };
  }

  /* ---------- class / section from page headers or from a column ---------- */
  var ORD = '(?:\\d{1,2}(?:st|nd|rd|th)|first|second|third|fourth|fifth|sixth|final)';
  var YEAR_RX = new RegExp('\\b' + ORD + '\\s*[-]?\\s*(?:year|yr|semester|sem)\\b', 'i');
  /* "2nd Year", "2nd Year A", "Second Year - Section B" found anywhere inside a piece of text */
  function classFrom(text) {
    var m = String(text).match(YEAR_RX);
    if (!m) return '';
    var out = m[0].replace(/\s+/g, ' ');
    var rest = String(text).slice(m.index + m[0].length);
    var sec = rest.match(/^\s*[-–,]?\s*(?:(?:section|sec)\.?\s*)?([A-Z])\b/);
    if (sec) out += ' ' + sec[1];
    return out.slice(0, 100);
  }
  function grab(text, label) {
    var m = text.match(new RegExp('\\b' + label + '\\b\\s*([:\\-–])?\\s*(.+)', 'i'));
    if (!m) return '';
    var v = m[2];
    if (/^(teacher|incharge|in-charge|head|representative|cr|strength|total|no\b|name\b)/i.test(v)) return '';
    v = v.split(/\s{2,}/)[0];
    if (!m[1] && (v.length > 25 || v.indexOf(':') >= 0)) return '';
    v = v.replace(/\s+(class|section|sec|teacher|date|month|subject|session|semester|shift|roll|total)\b.*$/i, '').trim();
    if (!v || /^(of|the|and|name|roll|no|status)$/i.test(v)) return '';
    return v.slice(0, 100);
  }
  /* class for ONE page: only the header lines above the first student row are searched */
  function findClass(lines) {
    var limit = Math.min(lines.length, 40);
    for (var k = 0; k < limit; k++) {
      var c = parseLine(lines[k].cells);
      if (c && c.hasNum) { limit = k; break; }
    }
    var head = lines.slice(0, limit);
    var cls = '', sec = '', sem = '', found = '';
    head.forEach(function (ln) {
      var t = ln.text;
      if (!cls) cls = grab(t, 'class');
      if (!sec) sec = grab(t, 'section') || grab(t, 'sec');
      if (!sem) sem = grab(t, 'semester') || grab(t, 'year') || grab(t, 'batch') || grab(t, 'program') || grab(t, 'programme') || grab(t, 'department') || grab(t, 'dept');
      if (!found) found = classFrom(t);
    });
    var out = cls || found || sem;
    if (sec && out.toLowerCase().indexOf(sec.toLowerCase()) < 0) out = (out ? out + ' ' : '') + sec;
    return out.trim().slice(0, 100);
  }
  /* pages = [lines, lines, ...]. Every line gets the class of its page; a page with no header inherits the previous one. */
  function tagPages(pages) {
    var last = '', lastCm = null, all = [];
    pages.forEach(function (lines) {
      var cls = findClass(lines) || last;
      last = cls;
      var own = findColumns(lines), cm = own || lastCm;
      if (own) lastCm = own;
      lines.forEach(function (ln, i) { ln.cls = cls; if (cm) { ln.cm = cm; ln.isData = own ? i > own.line : true; } all.push(ln); });
    });
    return all;
  }

  /* ---------- table header columns (Name | Father Name | Class ...) ---------- */
  var H_FATHER = /father|guardian|parent|\bf\s*\.?\s*name\b|s\s*\/\s*o\b|wali/i;
  var H_CLASS = /^(class|section|sec|semester|year|batch|program|programme|dept|department|group)\b/i;
  var H_GR = /\bg\.?\s*r\.?\s*(no|num|number|#)?\b|\bgrn\b|general\s*regist|gr\s*[-_.]?\s*no/i;
  var H_ROLL = /roll|\breg|admission|^id$/i;
  var H_SNO = /^(s\.?\s*no\.?|sr\.?(\s*no\.?)?|serial|sno|#)$/i;
  var H_NAME = /name|student/i;
  function colType(t) {
    t = String(t).trim();
    if (H_FATHER.test(t)) return 'father';
    if (H_CLASS.test(t)) return 'cls';
    if (H_GR.test(t)) return 'gr';
    if (H_ROLL.test(t)) return 'roll';
    if (H_SNO.test(t)) return 'sno';
    if (H_NAME.test(t)) return 'name';
    return 'other';
  }
  function findColumns(lines) {
    var lim = Math.min(lines.length, 40);
    for (var k = 0; k < lim; k++) {
      var ln = lines[k]; if (!ln.spans) continue;
      var cols = ln.cells.map(function (c, i) { return { t: colType(c), x0: ln.spans[i].x0, x1: ln.spans[i].x1 }; });
      var types = {}; cols.forEach(function (c) { if (c.t !== 'other') types[c.t] = 1; });
      if (types.name && Object.keys(types).length >= 2) return { line: k, cols: cols };
    }
    return null;
  }
  /* the wanted number type first (GR / roll / serial); if the file has no such column fall back to the others */
  function pickId(got, cm, field) {
    var order = { gr: ['gr', 'roll', 'sno'], roll: ['roll', 'gr', 'sno'], serial: ['sno', 'gr', 'roll'] }[field] || ['gr', 'roll', 'sno'];
    for (var i = 0; i < order.length; i++) {
      var v = (got[order[i]].join(' ').trim().split(/\s+/)[0] || '').replace(/[.)]+$/, '');
      if (v && ROLL_TOK.test(v)) return v;
    }
    return '';
  }
  function colRow(ln, field) {
    var cm = ln.cm; if (!cm || !ln.spans) return null;
    var got = { name: [], father: [], cls: [], roll: [], gr: [], sno: [] };
    ln.cells.forEach(function (c, i) {
      var sp = ln.spans[i], best = -1, bo = 0, bd = 1e9;
      cm.cols.forEach(function (h, j) { var ov = Math.min(sp.x1, h.x1) - Math.max(sp.x0, h.x0); if (ov > bo) { bo = ov; best = j; } });
      if (best < 0) {
        cm.cols.forEach(function (h, j) { var d = Math.max(h.x0 - sp.x1, sp.x0 - h.x1); if (d < bd) { bd = d; best = j; } });
        if (bd > 25) best = -1;
      }
      if (best < 0) return;
      var t = cm.cols[best].t;
      if (got[t]) got[t].push(c);
    });
    var nm = got.name.join(' ').replace(/\s+/g, ' ').trim();
    var toks = nm.split(' ').filter(Boolean);
    if (!toks.length || nm.length > 60) return null;
    var good = toks.filter(isNameTok).length;
    if (!good || good < Math.ceil(toks.length / 2)) return null;
    var cls = got.cls.join(' ').replace(/\s+/g, ' ').trim();
    if (MARK.test(cls)) cls = '';
    var roll = pickId(got, cm, field);
    var father = got.father.join(' ').replace(/\s+/g, ' ').trim();
    return { name: tidy(nm), father: father ? tidy(father) : '', roll: roll, className: cls.slice(0, 100) };
  }

  /* ---------- lines -> student rows ---------- */
  function parseLines(lines, opts) {
    var field = (opts && opts.idField) || 'gr';
    var colRows = [];
    lines.forEach(function (ln) { if (ln.cm && ln.isData) { var cr = colRow(ln, field); if (cr) { var hasCls = ln.cm.cols.some(function (c) { return c.t === 'cls'; }); if (!cr.className && !hasCls) cr.className = ln.cls || ''; colRows.push(cr); } } });
    if (colRows.length) {
      var dc = ''; lines.forEach(function (ln) { if (!dc && ln.cls && !(ln.cm && ln.cm.cols.some(function (c) { return c.t === 'cls'; }))) dc = ln.cls; });
      if (!dc) { var fc = colRows.filter(function (r) { return r.className; })[0]; dc = fc ? fc.className : ''; }
      return { rows: colRows, className: dc, mode: 'columns', scanned: lines.length };
    }
    var cands = [];
    lines.forEach(function (ln, idx) { var c = parseLine(ln.cells, field); if (c) { c.idx = idx; cands.push(c); } });
    var withNum = cands.filter(function (c) { return c.hasNum; }).length;
    var numbered = cands.length > 0 && withNum / cands.length >= 0.5;
    var rows = numbered
      ? cands.filter(function (c) { return c.hasNum; })
      : cands.filter(function (c) { return c.words >= 2 && c.words <= 4 && c.name.length <= 40; });
    var docCls = '';
    lines.forEach(function (ln) { if (!docCls && ln.cls) docCls = ln.cls; });
    if (!docCls && !lines.some(function (l) { return l.cls != null; })) docCls = findClass(lines);
    return { rows: rows.map(function (c) { return { name: c.name, father: c.father || '', roll: c.roll, className: c.rowCls || (lines[c.idx] && lines[c.idx].cls) || '' }; }), className: docCls, mode: numbered ? 'numbered' : 'names', scanned: lines.length };
  }

  /* ---------- CSV / TXT ---------- */
  function splitCSV(line) {
    var out = [], cur = '', q = false;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if ((ch === ',' || ch === ';' || ch === '\t') && !q) { out.push(cur.trim()); cur = ''; }
      else cur += ch;
    }
    out.push(cur.trim());
    return out;
  }
  function parseText(text, opts) {
    var field = (opts && opts.idField) || 'gr';
    var raw = String(text).replace(/^﻿/, '').split(/\r?\n/).filter(function (l) { return l.trim(); });
    var table = raw.map(splitCSV);
    var hi = -1, nameIdx = -1, rollIdx = -1, grIdx = -1, snoIdx = -1, clsIdx = -1, fatherIdx = -1;
    for (var i = 0; i < Math.min(table.length, 8) && hi < 0; i++) {
      for (var c = 0; c < table[i].length; c++) if (/^(student\s*)?name$|^student$/i.test(table[i][c])) { hi = i; nameIdx = c; break; }
    }
    if (hi >= 0) {
      table[hi].forEach(function (h, c) {
        if (c === nameIdx || H_FATHER.test(h)) { /* not an id column */ }
        else if (grIdx < 0 && H_GR.test(h)) grIdx = c;
        else if (rollIdx < 0 && /roll|reg|^id$|admission/i.test(h)) rollIdx = c;
        else if (snoIdx < 0 && H_SNO.test(String(h).trim())) snoIdx = c;
        if (c !== nameIdx && fatherIdx < 0 && H_FATHER.test(h)) fatherIdx = c;
        else if (c !== nameIdx && clsIdx < 0 && /class|section|semester|year|batch|group|program|dept|department/i.test(h)) clsIdx = c;
      });
      var rows = [], cls = '';
      table.slice(hi + 1).forEach(function (r) {
        var nm = tidy(r[nameIdx] || '');
        if (nm.length < 2 || !/[A-Za-z؀-ۿ]{2}/.test(nm)) return;
        var idx = ({ gr: [grIdx, rollIdx, snoIdx], roll: [rollIdx, grIdx, snoIdx], serial: [snoIdx, grIdx, rollIdx] }[field] || [grIdx, rollIdx, snoIdx]).filter(function (k) { return k >= 0 && String(r[k] || '').trim(); })[0];
        var row = { name: nm, roll: idx >= 0 && idx != null ? String(r[idx]).trim() : '', father: fatherIdx >= 0 ? tidy(r[fatherIdx] || '') : '' };
        if (clsIdx >= 0 && r[clsIdx]) { row.className = r[clsIdx].slice(0, 100); cls = cls || row.className; }
        rows.push(row);
      });
      return { rows: rows, className: cls, mode: 'csv', scanned: table.length };
    }
    return parseLines(tagPages([table.map(function (cells) {
      var parts = [];
      cells.forEach(function (c) { c.split(/\s{2,}/).forEach(function (p) { if (p.trim()) parts.push(p.trim()); }); });
      return { cells: parts, text: parts.join('  ') };
    })]), opts);
  }

  /* ---------- merge results from several files, de-duplicate ---------- */
  function merge(results) {
    var map = {}, order = [];
    results.forEach(function (res) {
      res.rows.forEach(function (r) {
        var k = norm(r.name);
        if (!k) return;
        if (!map[k]) { map[k] = { name: r.name, father: r.father || '', roll: r.roll || '', className: r.className || res.className || '', files: [], count: 0 }; order.push(k); }
        var m = map[k]; m.count++;
        if (!m.roll && r.roll) m.roll = r.roll;
        if (!m.father && r.father) m.father = r.father;
        if (!m.className && (r.className || res.className)) m.className = r.className || res.className;
        if (m.files.indexOf(res.file) < 0) m.files.push(res.file);
      });
    });
    var list = order.map(function (k) { return map[k]; });
    var seenRoll = {};
    list.forEach(function (m) {
      if (!m.roll) return;
      var rk = m.roll.toLowerCase();
      if (seenRoll[rk]) { m.roll = ''; m.rollClash = true; } else seenRoll[rk] = true;
    });
    return list;
  }

  /* ---------- browser file readers (lazy-loaded libraries) ---------- */
  var loaded = {};
  function loadScript(url) {
    if (loaded[url]) return loaded[url];
    loaded[url] = new Promise(function (res, rej) {
      var s = document.createElement('script');
      s.src = url; s.onload = res; s.onerror = function () { delete loaded[url]; rej(new Error('Could not load a helper library. Check your internet connection and try again.')); };
      document.head.appendChild(s);
    });
    return loaded[url];
  }
  var PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/';
  var TESS = 'https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js';
  function ensurePdf() {
    return loadScript(PDFJS + 'pdf.min.js').then(function () {
      root.pdfjsLib.GlobalWorkerOptions.workerSrc = PDFJS + 'pdf.worker.min.js';
      return root.pdfjsLib;
    });
  }
  function ocr(canvas, say) {
    return loadScript(TESS).then(function () {
      say('Scanned page detected: reading text with OCR (first run downloads a language file)…');
      return root.Tesseract.recognize(canvas, 'eng');
    }).then(function (out) {
      var d = out.data, items = [];
      if (d.words && d.words.length) {
        d.words.forEach(function (w) {
          if (!w.text || !w.text.trim()) return;
          var b = w.bbox; items.push({ s: w.text, x: b.x0, y: -(b.y0 + b.y1) / 2, w: b.x1 - b.x0, h: b.y1 - b.y0 });
        });
        return linesFromItems(items);
      }
      return String(d.text || '').split(/\n/).filter(function (l) { return l.trim(); }).map(function (l) { return { cells: l.split(/\s{2,}/), text: l }; });
    });
  }

  function readPdf(file, say, opts) {
    return ensurePdf().then(function (lib) {
      return file.arrayBuffer().then(function (data) { return lib.getDocument({ data: data }).promise; });
    }).then(function (pdf) {
      var pages = [], usedOcr = false, chain = Promise.resolve();
      for (var p = 1; p <= pdf.numPages; p++) (function (p) {
        chain = chain.then(function () {
          say('Reading page ' + p + ' of ' + pdf.numPages + '…');
          return pdf.getPage(p).then(function (page) {
            return page.getTextContent().then(function (tc) {
              var items = tc.items.map(function (it) { return { s: it.str, x: it.transform[4], y: it.transform[5], w: it.width, h: it.height || Math.abs(it.transform[3]) }; });
              var chars = items.reduce(function (n, i) { return n + String(i.s).trim().length; }, 0);
              if (chars >= 15) { pages.push(linesFromItems(items)); return; }
              usedOcr = true;
              var vp = page.getViewport({ scale: 2 });
              var cv = document.createElement('canvas'); cv.width = vp.width; cv.height = vp.height;
              return page.render({ canvasContext: cv.getContext('2d'), viewport: vp }).promise.then(function () { return ocr(cv, say); }).then(function (ls) { pages.push(ls); });
            });
          });
        });
      })(p);
      return chain.then(function () { var r = parseLines(tagPages(pages), opts); r.usedOcr = usedOcr; r.pages = pdf.numPages; return r; });
    });
  }
  function readImage(file, say, opts) {
    return new Promise(function (res, rej) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        var sc = Math.min(2, 2400 / Math.max(img.width, img.height));
        var cv = document.createElement('canvas'); cv.width = Math.round(img.width * sc); cv.height = Math.round(img.height * sc);
        cv.getContext('2d').drawImage(img, 0, 0, cv.width, cv.height);
        URL.revokeObjectURL(url); res(cv);
      };
      img.onerror = function () { rej(new Error('This image could not be opened.')); };
      img.src = url;
    }).then(function (cv) { return ocr(cv, say); }).then(function (ls) { var r = parseLines(tagPages([ls]), opts); r.usedOcr = true; return r; });
  }
  function readFile(file, say, opts) {
    say = say || function () {};
    var n = file.name.toLowerCase();
    var job;
    if (/\.pdf$/.test(n) || file.type === 'application/pdf') job = readPdf(file, say, opts);
    else if (/\.(csv|txt|tsv)$/.test(n) || /^text\//.test(file.type)) job = file.text().then(function (t) { return parseText(t, opts); });
    else if (/^image\//.test(file.type) || /\.(png|jpe?g|webp)$/.test(n)) job = readImage(file, say, opts);
    else job = Promise.reject(new Error('Unsupported file type. Use PDF, CSV, TXT or a photo.'));
    return job.then(function (r) { r.file = file.name; return r; });
  }

  var api = { linesFromItems: linesFromItems, parseLines: parseLines, tagPages: tagPages, parseText: parseText, merge: merge, readFile: readFile, norm: norm };
  root.Importer = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
