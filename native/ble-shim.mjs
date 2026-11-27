// Native Bluetooth for the Android app.
// Gives index.html the same navigator.bluetooth calls it uses in Chrome, backed by the
// @capacitor-community/bluetooth-le plugin, so the page's code stays identical on web and app.
// Extra over the web version: its own device list that remembers your band and droid and
// picks them automatically next time.

const BASE = '-0000-1000-8000-00805f9b34fb';
const NAMED = { battery_service: '0000180f' + BASE, battery_level: '00002a19' + BASE };
export const norm = u => (NAMED[u] || (typeof u === 'number' ? u.toString(16).padStart(8, '0') + BASE : String(u))).toLowerCase();

const notFound = msg => Object.assign(new Error(msg), { name: 'NotFoundError' });
const toDV = buf => {
  const u = buf instanceof DataView ? new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength) : new Uint8Array(buf.buffer ? buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) : buf);
  return new DataView(Uint8Array.from(u).buffer);
};

// one EventTarget-like listener set; adding the same function twice is ignored (like the browser)
function listeners(obj) {
  const m = {};
  obj.addEventListener = (t, f) => { (m[t] || (m[t] = new Set())).add(f) };
  obj.removeEventListener = (t, f) => { m[t] && m[t].delete(f) };
  obj._emit = (t, ev) => { for (const f of [...(m[t] || [])]) { try { f(ev) } catch (e) { console.error(e) } } };
  return obj;
}

export function install(win, BleClient, opts = {}) {
  const store = opts.storage || win.localStorage;
  let ready = null;
  const init = () => ready || (ready = (async () => {
    await BleClient.initialize();
    try { if (BleClient.isEnabled && !(await BleClient.isEnabled()) && BleClient.requestEnable) await BleClient.requestEnable() } catch (e) {}
  })().catch(e => { ready = null; throw Object.assign(new Error('Bluetooth permission is needed: ' + e.message), { name: 'SecurityError' }) }));

  function makeDevice(id, name) {
    const dev = listeners({ id, name });
    let services = [];
    // fire "disconnected" once per connection, whether the droid dropped or we hung up
    const gone = () => { if (!gatt.connected) return; gatt.connected = false; dev._emit('gattserverdisconnected', { target: dev, type: 'gattserverdisconnected' }) };
    const gatt = dev.gatt = {
      connected: false, device: dev,
      async connect() {
        await BleClient.connect(id, gone, { timeout: 15000 });
        services = (await BleClient.getServices(id)) || [];
        gatt.connected = true;
        return gatt;
      },
      disconnect() { if (!gatt.connected) return; BleClient.disconnect(id).catch(() => {}).then(gone) },
      async getPrimaryService(su) {
        const s = norm(su), svc = services.find(x => norm(x.uuid) === s);
        if (!svc) throw notFound('Service ' + s + ' not found on ' + name);
        return {
          uuid: s, device: dev,
          async getCharacteristic(cu) {
            const c = norm(cu);
            if (!(svc.characteristics || []).some(x => norm(x.uuid) === c)) throw notFound('Characteristic ' + c + ' not found on ' + name);
            const ch = listeners({ uuid: c, value: null });
            ch.writeValueWithResponse = v => BleClient.write(id, s, c, toDV(v));
            ch.writeValueWithoutResponse = v => BleClient.writeWithoutResponse(id, s, c, toDV(v));
            ch.writeValue = ch.writeValueWithResponse;
            ch.readValue = async () => (ch.value = toDV(await BleClient.read(id, s, c)));
            ch.startNotifications = async () => {
              await BleClient.startNotifications(id, s, c, dv => { ch.value = toDV(dv); ch._emit('characteristicvaluechanged', { target: ch, type: 'characteristicvaluechanged' }) });
              return ch;
            };
            ch.stopNotifications = async () => { await BleClient.stopNotifications(id, s, c); return ch };
            return ch;
          }
        };
      }
    };
    return dev;
  }

  const devices = {};
  const keyFor = prefixes => 'forceband.saved.' + prefixes.join(',');
  const pick = opts.pick || ((prefixes, saved) => domPicker(win, BleClient, prefixes, saved));

  win.navigator.bluetooth = {
    async requestDevice(o = {}) {
      await init();
      const prefixes = (o.filters || []).map(f => f.namePrefix).filter(Boolean);
      let saved = null; try { saved = JSON.parse(store.getItem(keyFor(prefixes)) || 'null') } catch (e) {}
      const chosen = await pick(prefixes, saved);
      if (!chosen) throw notFound('No device chosen');
      try { store.setItem(keyFor(prefixes), JSON.stringify(chosen)) } catch (e) {}
      // reuse one object per device so the page's listeners are never doubled
      return devices[chosen.id] || (devices[chosen.id] = makeDevice(chosen.id, chosen.name));
    },
    forget() { for (const k of Object.keys(store)) if (k.startsWith('forceband.saved.')) store.removeItem(k) }
  };
  return win.navigator.bluetooth;
}

// The device list shown in the app. Scans, lists matching names, and picks the
// remembered device on its own as soon as it shows up.
function domPicker(win, BleClient, prefixes, saved) {
  const d = win.document;
  return new Promise(resolve => {
    const found = new Map();
    let done = false, timer = null;
    const ov = d.createElement('div');
    ov.setAttribute('role', 'dialog');
    ov.style.cssText = 'position:fixed;inset:0;z-index:99;background:rgba(4,10,28,.72);display:flex;align-items:flex-end;justify-content:center;font:16px "Red Hat Text",system-ui,sans-serif';
    ov.innerHTML = `<div style="background:#101c3d;color:#e8ecf7;width:100%;max-width:520px;border-radius:18px 18px 0 0;padding:20px 18px calc(20px + env(safe-area-inset-bottom))">
      <div style="font:700 19px 'Red Hat Display',system-ui,sans-serif">${prefixes.includes('FB-') ? 'Choose your Force Band' : 'Choose your droid'}</div>
      <div data-s style="color:#9aa6c6;font-size:15px;margin:4px 0 12px"></div>
      <div data-l style="display:grid;gap:8px;max-height:45vh;overflow:auto"></div>
      <div style="display:flex;gap:10px;margin-top:14px;flex-wrap:wrap">
        <button data-r style="min-height:44px;border:0;border-radius:10px;padding:0 18px;font:inherit;background:#fff;color:#0b1f4b">Scan again</button>
        <button data-x style="min-height:44px;border:0;border-radius:10px;padding:0 18px;font:inherit;background:#1a2d63;color:#fff">Cancel</button>
      </div></div>`;
    const $ = s => ov.querySelector('[data-' + s + ']');
    const status = t => { $('s').textContent = t };
    const finish = r => {
      if (done) return; done = true; clearTimeout(timer);
      BleClient.stopLEScan().catch(() => {});
      ov.remove(); resolve(r);
    };
    const draw = () => {
      $('l').innerHTML = '';
      for (const [id, name] of found) {
        const b = d.createElement('button');
        b.style.cssText = 'min-height:52px;border:0;border-radius:12px;padding:0 16px;font:inherit;text-align:left;background:#e0115f;color:#fff';
        b.textContent = name + (saved && saved.id === id ? '  (last used)' : '');
        b.onclick = () => finish({ id, name });
        $('l').appendChild(b);
      }
    };
    const scan = async () => {
      found.clear(); draw();
      status(saved ? `Looking for ${saved.name}… It connects on its own when found.` : `Looking for names starting ${prefixes.join(' or ')}… Make sure it's on and nearby.`);
      clearTimeout(timer);
      try {
        await BleClient.stopLEScan().catch(() => {});
        await BleClient.requestLEScan({}, r => {
          const name = (r.device && r.device.name) || r.localName || '';
          const id = r.device && r.device.deviceId;
          if (!id || !prefixes.some(p => name.startsWith(p)) || found.has(id)) return;
          found.set(id, name); draw();
          if (saved && saved.id === id) finish({ id, name });
        });
      } catch (e) { status('Scan failed: ' + e.message); return }
      timer = setTimeout(() => {
        BleClient.stopLEScan().catch(() => {});
        status(found.size ? 'Tap one to connect.' : 'Nothing found. Turn it on (droid: put it on its base), then Scan again.');
      }, 20000);
    };
    $('r').onclick = scan;
    $('x').onclick = () => finish(null);
    d.body.appendChild(ov);
    scan();
  });
}
