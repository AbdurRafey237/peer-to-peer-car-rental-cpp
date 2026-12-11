// =============================================================================
//  Runs the Aero C++ backend (compiled to WebAssembly) inside the browser.
//  Used when the website is hosted without the C++ server (e.g. on Vercel).
//
//  - The C++ code reads/writes its normal text files in a virtual /data folder.
//  - After every request those files are saved in the browser (IndexedDB),
//    so accounts, cars and bookings are still there after a refresh.
// =============================================================================
import { WASI, File, Directory, PreopenDirectory, OpenFile, ConsoleStdout } from '/vendor/wasi/index.js';
import { DEMO_PHOTOS } from './demo-photos.js';

const DB_NAME = 'aero-data', STORE = 'files';
const enc = new TextEncoder(), dec = new TextDecoder();
let ex = null;            // wasm exports
let dataRoot = null;      // Directory for /data
const saved = new Map();  // path -> Uint8Array last written to IndexedDB
const blobUrls = new Map(), blobToPath = new Map();

// ---------------------------------------------------------------- IndexedDB --
function openDb() {
  return new Promise((resolve, reject) => {
    const r = indexedDB.open(DB_NAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function loadFiles() {
  try {
    const db = await openDb();
    return await new Promise(resolve => {
      const out = new Map();
      const req = db.transaction(STORE).objectStore(STORE).openCursor();
      req.onsuccess = () => {
        const cur = req.result;
        if (cur) { out.set(cur.key, new Uint8Array(cur.value)); cur.continue(); } else resolve(out);
      };
      req.onerror = () => resolve(out);
    });
  } catch { return new Map(); }
}
function listFiles(dir, prefix = '', out = new Map()) {
  for (const [name, entry] of dir.contents) {
    if (entry instanceof Directory) listFiles(entry, prefix + name + '/', out);
    else if (!name.endsWith('.tmp')) out.set(prefix + name, entry.data);
  }
  return out;
}
async function persist() {
  const now = listFiles(dataRoot);
  const puts = [], dels = [];
  for (const [p, data] of now) if (saved.get(p) !== data) puts.push([p, data]);
  for (const p of saved.keys()) if (!now.has(p)) dels.push(p);
  if (!puts.length && !dels.length) return;
  try {
    const db = await openDb();
    const tx = db.transaction(STORE, 'readwrite');
    const st = tx.objectStore(STORE);
    puts.forEach(([p, d]) => st.put(d.slice(), p));
    dels.forEach(p => st.delete(p));
    await new Promise(r => { tx.oncomplete = r; tx.onerror = r; });
    puts.forEach(([p, d]) => saved.set(p, d));
    dels.forEach(p => saved.delete(p));
  } catch (e) { console.warn('Could not save data in this browser', e); }
}

// ------------------------------------------------------------------ start up --
export async function initWasmBackend() {
  const files = await loadFiles();
  const root = new Map(), uploads = new Map();
  for (const [p, bytes] of files) {
    if (p.startsWith('uploads/')) uploads.set(p.slice(8), new File(bytes));
    else root.set(p, new File(bytes));
    saved.set(p, null);
  }
  root.set('uploads', new Directory(uploads));
  const dataPre = new PreopenDirectory('/data', root);
  dataRoot = dataPre.dir;
  // empty placeholders so the C++ code can see which demo photos exist
  const cars = new Directory(DEMO_PHOTOS.map(n => [n, new File(new Uint8Array(0))]));
  const publicPre = new PreopenDirectory('/public', [['assets', new Directory([['cars', cars]])]]);

  const wasi = new WASI([], [], [
    new OpenFile(new File([])),
    ConsoleStdout.lineBuffered(m => console.log('[aero]', m)),
    ConsoleStdout.lineBuffered(m => console.warn('[aero]', m)),
    dataPre, publicPre
  ]);
  const imports = { wasi_snapshot_preview1: wasi.wasiImport };
  let instance;
  try { ({ instance } = await WebAssembly.instantiateStreaming(fetch('/wasm/aero.wasm'), imports)); }
  catch { const buf = await (await fetch('/wasm/aero.wasm')).arrayBuffer(); ({ instance } = await WebAssembly.instantiate(buf, imports)); }
  wasi.initialize(instance);
  ex = instance.exports;
  // mark loaded files as already saved (same data objects)
  for (const [p, d] of listFiles(dataRoot)) if (saved.has(p)) saved.set(p, d);
  ex.aero_init();
  await persist();
}

// ------------------------------------------------------------------ requests --
function putString(s) {
  const bytes = enc.encode(s);
  const ptr = ex.aero_alloc(bytes.length);
  const mem = new Uint8Array(ex.memory.buffer, ptr, bytes.length + 1);
  mem.set(bytes); mem[bytes.length] = 0;
  return ptr;
}
function getString(ptr) {
  const mem = new Uint8Array(ex.memory.buffer);
  let end = ptr; while (mem[end] !== 0) end++;
  return dec.decode(mem.subarray(ptr, end));
}
// photos uploaded by owners are files in /data/uploads -> show them as blob URLs
function uploadUrl(name) {
  if (blobUrls.has(name)) return blobUrls.get(name);
  const f = dataRoot.contents.get('uploads')?.contents.get(name);
  if (!f) return '/uploads/' + name;
  const type = name.endsWith('.png') ? 'image/png' : name.endsWith('.webp') ? 'image/webp' : 'image/jpeg';
  const url = URL.createObjectURL(new Blob([f.data], { type }));
  blobUrls.set(name, url); blobToPath.set(url, '/uploads/' + name);
  return url;
}
export function toBackendValue(v) { return typeof v === 'string' && blobToPath.has(v) ? blobToPath.get(v) : v; }

// Same shape as a fetch to the C++ server: returns { status, json }
export async function wasmRequest(method, pathAndQuery, bodyText, token) {
  const [path, query = ''] = pathAndQuery.split('?');
  const ptrs = [method, '/api' + path, query, bodyText || '', token || ''].map(putString);
  const out = getString(ex.aero_handle(...ptrs));
  ptrs.forEach(p => ex.aero_free(p));
  const nl = out.indexOf('\n');
  const status = +out.slice(0, nl);
  const text = out.slice(nl + 1).replace(/"\/uploads\/([^"\\]+)"/g, (_, n) => JSON.stringify(uploadUrl(n)));
  await persist();
  return { status, json: JSON.parse(text) };
}

// Clears everything saved in this browser (demo data comes back)
export async function resetBrowserData() {
  const db = await openDb();
  const tx = db.transaction(STORE, 'readwrite');
  tx.objectStore(STORE).clear();
  await new Promise(r => { tx.oncomplete = r; });
}
