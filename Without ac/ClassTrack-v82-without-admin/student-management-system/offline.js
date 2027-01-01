/* ClassTrack offline storage: a tiny key-value store on IndexedDB (falls back to localStorage).
   Holds (1) the last copy of your class data so the app opens without internet and
   (2) the outbox of changes made offline, which app.js uploads when the connection returns. */
(function () {
  'use strict';
  var DB = 'classtrack', ST = 'kv', dbp = null;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise(function (res, rej) {
      if (!window.indexedDB) return rej(new Error('IndexedDB unavailable'));
      var r = indexedDB.open(DB, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore(ST); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
    return dbp;
  }
  function run(mode, fn) {
    return open().then(function (db) {
      return new Promise(function (res, rej) {
        var t = db.transaction(ST, mode), req = fn(t.objectStore(ST));
        t.oncomplete = function () { res(req && req.result); };
        t.onerror = t.onabort = function () { rej(t.error); };
      });
    });
  }
  function lsGet(k) { try { var v = localStorage.getItem('ct:' + k); return v == null ? undefined : JSON.parse(v); } catch (e) { return undefined; } }
  function lsSet(k, v) { try { localStorage.setItem('ct:' + k, JSON.stringify(v)); } catch (e) { /* quota */ } }
  function lsDel(k) { try { localStorage.removeItem('ct:' + k); } catch (e) { /* ignore */ } }
  // ask the phone not to delete the saved data when storage runs low
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});
  window.Offline = {
    get: function (k) { return run('readonly', function (s) { return s.get(k); }).catch(function () { return lsGet(k); }); },
    set: function (k, v) { return run('readwrite', function (s) { return s.put(v, k); }).catch(function () { lsSet(k, v); }); },
    del: function (k) { return run('readwrite', function (s) { return s.delete(k); }).catch(function () { lsDel(k); }); }
  };
})();
