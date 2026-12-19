// Fichiers de montres connectées : import FIT / TCX, export d'entraînements structurés FIT (Garmin)
import { Decoder, Encoder, Stream, Profile } from '@garmin/fitsdk';
import { hrTarget } from './fitness.js';

const SEMI = 180 / 2 ** 31;
const SPORT_IN = (s) => (/cycl|bik|ride/i.test(s || '') ? 'velo' : /walk|hik/i.test(s || '') ? 'marche' : 'course');

/** Activité FIT (Garmin, Coros, Suunto, Wahoo, Polar…) → {name, sport, points[{lat,lon,ele,time,hr,cad,power}]} */
export function importFIT(arrayBuffer) {
  const stream = Stream.fromArrayBuffer(arrayBuffer);
  if (!Decoder.isFIT(stream)) throw new Error('Ce n’est pas un fichier FIT');
  const { messages, errors } = new Decoder(stream).read();
  if (!messages.recordMesgs?.length) throw new Error('Fichier FIT sans enregistrement (' + (errors[0]?.message || 'vide') + ')');
  const sport = SPORT_IN(messages.sessionMesgs?.[0]?.sport || messages.sportMesgs?.[0]?.sport);
  const points = messages.recordMesgs
    .filter((r) => r.positionLat != null && r.positionLong != null)
    .map((r) => ({
      lat: r.positionLat * SEMI, lon: r.positionLong * SEMI,
      ele: r.enhancedAltitude ?? r.altitude ?? null,
      time: new Date(r.timestamp).getTime(),
      hr: r.heartRate ?? undefined, cad: r.cadence ?? undefined, power: r.power ?? undefined,
    }));
  // activité sans GPS (tapis, home-trainer) : on garde la FC pour l'analyse
  const indoor = !points.length;
  const s0 = messages.sessionMesgs?.[0];
  return {
    name: `${{ course: 'Course', velo: 'Vélo', marche: 'Marche' }[sport]} importée (montre)`,
    sport, points, indoor,
    device: messages.fileIdMesgs?.[0]?.manufacturer || '',
    hrOnly: indoor ? messages.recordMesgs.filter((r) => r.heartRate).map((r) => ({ time: new Date(r.timestamp).getTime(), hr: r.heartRate })) : null,
    summary: s0 ? { distance: s0.totalDistance, moving: s0.totalTimerTime, avgHr: s0.avgHeartRate, maxHr: s0.maxHeartRate, kcal: s0.totalCalories } : null,
  };
}

/** Activité TCX (Garmin Training Center, Polar, Strava export) */
export function importTCX(text) {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  const tps = [...doc.getElementsByTagName('Trackpoint')];
  const get = (n, tag) => n.getElementsByTagName(tag)[0]?.textContent;
  const points = tps.filter((n) => get(n, 'LatitudeDegrees')).map((n) => ({
    lat: +get(n, 'LatitudeDegrees'), lon: +get(n, 'LongitudeDegrees'),
    ele: get(n, 'AltitudeMeters') != null ? +get(n, 'AltitudeMeters') : null,
    time: Date.parse(get(n, 'Time')),
    hr: get(n, 'HeartRateBpm') ? +n.getElementsByTagName('HeartRateBpm')[0].getElementsByTagName('Value')[0].textContent : undefined,
    cad: get(n, 'Cadence') ? +get(n, 'Cadence') : get(n, 'RunCadence') ? +get(n, 'RunCadence') : undefined,
    power: get(n, 'Watts') ? +get(n, 'Watts') : undefined,
  }));
  const sport = SPORT_IN(doc.getElementsByTagName('Activity')[0]?.getAttribute('Sport'));
  return { name: 'Activité importée (TCX)', sport, points };
}

// ---------------------------------------------------------------- export entraînement structuré
/**
 * Convertit une séance (plan.js, champ `struct`) en fichier FIT « workout » lisible par les montres Garmin
 * (copier dans GARMIN/NewFiles par USB, ou importer via Garmin Connect / l'app de la marque si elle accepte le FIT).
 * Cibles : FC (si zones connues), sinon allure (course, depuis la VMA) ou puissance (vélo, depuis la FTP).
 */
export function workoutFIT(session, sport, s) {
  const enc = new Encoder();
  const now = new Date();
  enc.onMesg(Profile.MesgNum.FILE_ID, { type: 'workout', manufacturer: 'development', product: 1, serialNumber: 1234, timeCreated: now });
  const steps = [];
  const target = (zone) => {
    if (!zone || zone === 'rec') return { targetType: 'open' };
    const useHR = s.hrMax || s.hrPreferHR;
    if (useHR || sport === 'marche') {
      const t = hrTarget(zone, s);
      if (t) return { targetType: 'heartRate', targetValue: 0, customTargetValueLow: t.lo + 100, customTargetValueHigh: t.hi + 100 };
    }
    if (sport === 'course') {
      const pct = { ef: [0.6, 0.7], seuil: [0.84, 0.88], vma: [0.95, 1.02], spec: [0.85, 0.92], cote: [0.85, 0.95], z3: [0.75, 0.82] }[zone] || [0.6, 0.7];
      return { targetType: 'speed', targetValue: 0, customTargetValueLow: Math.round((s.vma * pct[0] / 3.6) * 1000), customTargetValueHigh: Math.round((s.vma * pct[1] / 3.6) * 1000) };
    }
    if (sport === 'velo') {
      const pct = { z2: [0.56, 0.75], z3: [0.76, 0.87], ss: [0.88, 0.94], seuil: [0.95, 1.05], vo2: [1.1, 1.2], force: [0.8, 0.9] }[zone] || [0.56, 0.75];
      return { targetType: 'power', targetValue: 0, customTargetValueLow: Math.round(s.ftp * pct[0]) + 1000, customTargetValueHigh: Math.round(s.ftp * pct[1]) + 1000 };
    }
    return { targetType: 'open' };
  };
  const dur = (st) => (st.m ? { durationType: 'distance', durationValue: Math.round(st.m * 100) } : st.sec ? { durationType: 'time', durationValue: Math.round(st.sec * 1000) } : { durationType: 'open' });
  const push = (st, intensity, name) => steps.push({ wktStepName: name.slice(0, 15), intensity, ...dur(st), ...target(st.zone) });
  for (const b of session.struct || [{ kind: 'steady', sec: session.minutes * 60, zone: sport === 'velo' ? 'z2' : 'ef' }]) {
    if (b.kind === 'warmup') push(b, 'warmup', 'Echauffement');
    else if (b.kind === 'cooldown') push(b, 'cooldown', 'Retour calme');
    else if (b.kind === 'steady') push(b, 'active', b.label || 'Continu');
    else if (b.kind === 'repeat') {
      const from = steps.length;
      push(b.work, 'active', b.label || 'Effort');
      if (b.rest) push(b.rest, 'recovery', 'Recup');
      steps.push({ wktStepName: 'Repeter', durationType: 'repeatUntilStepsCmplt', durationValue: from, targetType: 'open', targetValue: b.n });
    }
  }
  enc.onMesg(Profile.MesgNum.WORKOUT, { wktName: session.title.slice(0, 20), sport: { course: 'running', velo: 'cycling', marche: 'walking' }[sport], numValidSteps: steps.length });
  steps.forEach((st, i) => enc.onMesg(Profile.MesgNum.WORKOUT_STEP, { messageIndex: i, ...st }));
  return enc.close();
}

/** Relit un FIT workout (contrôle) */
export function readWorkout(bytes) {
  const { messages, errors } = new Decoder(Stream.fromByteArray(Array.from(bytes))).read();
  return { workout: messages.workoutMesgs?.[0], steps: messages.workoutStepMesgs || [], errors };
}
