// Ajoute au projet Android généré par Capacitor les permissions GPS, Internet et le service de premier plan
import { readFileSync, writeFileSync } from 'node:fs';
const f = 'android/app/src/main/AndroidManifest.xml';
let x = readFileSync(f, 'utf8');
const perms = [
  'android.permission.INTERNET',
  'android.permission.ACCESS_COARSE_LOCATION',
  'android.permission.ACCESS_FINE_LOCATION',
  'android.permission.WAKE_LOCK',
  'android.permission.VIBRATE',
  'android.permission.CAMERA',
  'android.permission.BLUETOOTH_SCAN',
  'android.permission.BLUETOOTH_CONNECT',
];
for (const p of perms) if (!x.includes(p)) x = x.replace('</manifest>', `    <uses-permission android:name="${p}" />\n</manifest>`);
if (!x.includes('android.hardware.location.gps')) x = x.replace('</manifest>', '    <uses-feature android:name="android.hardware.location.gps" android:required="false" />\n</manifest>');
writeFileSync(f, x);
console.log('Permissions Android ajoutées');
