// Capteurs Bluetooth (Web Bluetooth : Chrome / Edge sur Android, Windows, macOS, ChromeOS)
// Ceinture cardio ou montre en mode « diffusion de la fréquence cardiaque » (Garmin, Coros, Polar, Suunto, Amazfit…),
// capteur de puissance vélo. Service standard Heart Rate 0x180D, Cycling Power 0x1818.

export const bleAvailable = () => !!navigator.bluetooth;

function parseHR(dv) {
  const flags = dv.getUint8(0);
  return flags & 1 ? dv.getUint16(1, true) : dv.getUint8(1);
}
function parsePower(dv) { return dv.getInt16(2, true); }

export async function connectSensor(kind, onValue, onState = () => {}) {
  if (!bleAvailable()) throw new Error('Bluetooth non disponible ici (utilisez Chrome ou Edge sur Android / PC, ou l’app Android).');
  const svc = kind === 'power' ? 'cycling_power' : 'heart_rate';
  const chr = kind === 'power' ? 'cycling_power_measurement' : 'heart_rate_measurement';
  const device = await navigator.bluetooth.requestDevice({ filters: [{ services: [svc] }] });
  let stopped = false;
  const start = async () => {
    onState('connexion…');
    const server = await device.gatt.connect();
    const c = await (await server.getPrimaryService(svc)).getCharacteristic(chr);
    c.addEventListener('characteristicvaluechanged', (e) => onValue(kind === 'power' ? parsePower(e.target.value) : parseHR(e.target.value)));
    await c.startNotifications();
    onState(`connecté : ${device.name || 'capteur'}`);
  };
  device.addEventListener('gattserverdisconnected', async () => {
    onState('déconnecté, reconnexion…');
    for (let i = 0; i < 5 && !stopped; i++) { try { await new Promise((r) => setTimeout(r, 2000)); await start(); return; } catch {} }
  });
  await start();
  return { name: device.name, disconnect: () => { stopped = true; device.gatt.disconnect(); } };
}
