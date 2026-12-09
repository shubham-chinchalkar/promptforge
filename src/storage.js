// IndexedDB session store so big runs survive reloads. API keys are only kept if the user opts in (sessionStorage).
const DB = 'promptforge', STORE = 'kv';
const open = () => new Promise((res, rej) => {
  const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => r.result.createObjectStore(STORE);
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
});
export async function save(key, value) {
  const db = await open(); return new Promise((res, rej) => { const t = db.transaction(STORE, 'readwrite'); t.objectStore(STORE).put(value, key); t.oncomplete = res; t.onerror = () => rej(t.error); });
}
export async function load(key) {
  const db = await open(); return new Promise((res, rej) => { const r = db.transaction(STORE).objectStore(STORE).get(key); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
}
export async function clear() { const db = await open(); return new Promise((res) => { const t = db.transaction(STORE, 'readwrite'); t.objectStore(STORE).clear(); t.oncomplete = res; }); }
