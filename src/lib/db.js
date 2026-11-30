// Almacenamiento local (IndexedDB). Ramos y documentos; cada documento guarda sus conceptos y la última nota de cada uno.
const DB = 'feynman2';
let dbp;
const open = () => (dbp ||= new Promise((res, rej) => {
  const r = indexedDB.open(DB, 5);
  r.onupgradeneeded = () => {
    const db = r.result;
    if (!db.objectStoreNames.contains('docs')) db.createObjectStore('docs', { keyPath: 'id' });
    if (!db.objectStoreNames.contains('ramos')) db.createObjectStore('ramos', { keyPath: 'id' });
    if (!db.objectStoreNames.contains('pruebas')) db.createObjectStore('pruebas', { keyPath: 'id' });
    if (!db.objectStoreNames.contains('orales')) db.createObjectStore('orales', { keyPath: 'id' });
    if (!db.objectStoreNames.contains('cedularios')) db.createObjectStore('cedularios', { keyPath: 'id' });
  };
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
}));
const tx = async (store, mode, fn) => {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode);
    const out = fn(t.objectStore(store));
    t.oncomplete = () => res(out?.result);
    t.onerror = () => rej(t.error);
    t.onabort = () => rej(t.error);
  });
};
const sortCreado = (a, b) => a.creado - b.creado;

export const listarDocs = async () => (await tx('docs', 'readonly', (s) => s.getAll())).sort(sortCreado);
export const guardarDoc = (doc) => tx('docs', 'readwrite', (s) => s.put(doc));
export const borrarDoc = (id) => tx('docs', 'readwrite', (s) => s.delete(id));
export const listarRamos = async () => (await tx('ramos', 'readonly', (s) => s.getAll())).sort(sortCreado);
export const guardarRamo = (r) => tx('ramos', 'readwrite', (s) => s.put(r));
export const borrarRamo = (id) => tx('ramos', 'readwrite', (s) => s.delete(id));
export const listarPruebas = async () => (await tx('pruebas', 'readonly', (s) => s.getAll())).sort((a, b) => b.creado - a.creado);
export const guardarPrueba = (p) => tx('pruebas', 'readwrite', (s) => s.put(p));
export const borrarPrueba = (id) => tx('pruebas', 'readwrite', (s) => s.delete(id));
export const listarOrales = async () => (await tx('orales', 'readonly', (s) => s.getAll())).sort((a, b) => b.creado - a.creado);
export const guardarOral = (o) => tx('orales', 'readwrite', (s) => s.put(o));
export const borrarOral = (id) => tx('orales', 'readwrite', (s) => s.delete(id));
export const listarCedularios = async () => (await tx('cedularios', 'readonly', (s) => s.getAll())).sort((a, b) => b.creado - a.creado);
export const guardarCedulario = (c) => tx('cedularios', 'readwrite', (s) => s.put(c));
export const borrarCedulario = (id) => tx('cedularios', 'readwrite', (s) => s.delete(id));

export async function pedirPersistencia() {
  try { if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist(); } catch { /* opcional */ }
}
