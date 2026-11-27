// Runs the same simulated tests as run.js, but with the page talking to the fake devices
// through native/ble-shim.mjs (the Android app's Bluetooth layer) instead of Web Bluetooth.
import { createRequire } from 'module';
import { install } from '../native/ble-shim.mjs';
const require = createRequire(import.meta.url);
const H = require('./harness.js');

const SVC = {
  v2: { '00010001-574f-4f20-5370-6865726f2121': ['00010002-574f-4f20-5370-6865726f2121', '00010003-574f-4f20-5370-6865726f2121'],
        '00020001-574f-4f20-5370-6865726f2121': ['00020005-574f-4f20-5370-6865726f2121'] },
  v1: { '22bb746f-2bb0-7554-2d6f-726568705327': ['22bb746f-2bbd-7554-2d6f-726568705327', '22bb746f-2bb2-7554-2d6f-726568705327', '22bb746f-2bbf-7554-2d6f-726568705327'],
        '22bb746f-2ba0-7554-2d6f-726568705327': ['22bb746f-2ba1-7554-2d6f-726568705327', '22bb746f-2ba6-7554-2d6f-726568705327'] }
};
// Fake @capacitor-community/bluetooth-le BleClient over the harness's fake devices.
const byId = {}, notifyCb = {}, hooked = new Set();
const stats = { init: 0, picks: [] };
const Ble = {
  async initialize() { stats.init++ },
  async isEnabled() { return true },
  async connect(id, onDisc) {
    const d = byId[id];
    if (!d.__hooked) { d.__hooked = true; d.addEventListener('gattserverdisconnected', () => d.__onDisc && d.__onDisc(id)) }
    d.__onDisc = onDisc; await d.gatt.connect();
  },
  async getServices(id) {
    const s = SVC[byId[id].name.startsWith('BB-') ? 'v1' : 'v2'];
    return Object.entries(s).map(([uuid, cs]) => ({ uuid, characteristics: cs.map(u => ({ uuid: u, properties: {} })) }));
  },
  async disconnect(id) { byId[id].gatt.disconnect() },
  async write(id, s, c, dv) {
    if (!(dv instanceof DataView)) throw new Error('write needs a DataView');
    await byId[id].char(c).writeValueWithResponse(new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength));
  },
  async read() { throw new Error('no read') },
  async startNotifications(id, s, c, cb) {
    const k = id + '|' + c; notifyCb[k] = cb;   // like the plugin: one callback per characteristic, replaced on reconnect
    if (!hooked.has(k)) { hooked.add(k); byId[id].char(c).addEventListener('characteristicvaluechanged', e => notifyCb[k](e.target.value)) }
  },
  async stopNotifications(id, s, c) { delete notifyCb[id + '|' + c] }
};
const mem = {};
const storage = { getItem: k => mem[k] ?? null, setItem: (k, v) => { mem[k] = String(v) }, removeItem: k => { delete mem[k] } };
// test picker: picks whatever device the test queued with H.next, and records what was remembered
const pick = async (prefixes, saved) => {
  const d = H.next; if (!d) return null; byId[d.name] = d;
  stats.picks.push({ prefixes, saved: saved && saved.name });
  if (!prefixes.some(p => d.name.startsWith(p))) throw new Error('picker filter mismatch ' + prefixes + ' ' + d.name);
  return { id: d.name, name: d.name };
};
install(globalThis, Ble, { pick, storage });
if (!navigator.bluetooth.requestDevice || navigator.bluetooth.requestDevice.length > 1) throw new Error('shim not installed');
// --- shim-specific checks, then the full page suite ---
process.on('exit', () => {
  const ok = (c, m) => console.log(c ? 'PASS' : 'FAIL', '[native] ' + m), r = [];
  r.push(stats.init >= 1); ok(stats.init >= 1, 'plugin initialised before first scan');
  const bandPicks = stats.picks.filter(p => p.prefixes.includes('FB-'));
  r.push(bandPicks.length >= 2 && bandPicks[1].saved === 'FB-72ED'); ok(r.at(-1), 'band remembered for the next connect');
  r.push(Object.keys(mem).some(k => k.includes('FB-'))); ok(r.at(-1), 'saved device stored');
  if (r.includes(false)) process.exitCode = 1;
});
require('./run.js');
