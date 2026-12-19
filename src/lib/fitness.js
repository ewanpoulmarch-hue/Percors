// Analyse cardio et charge d'entraînement → adaptation des séances
// Zones de Karvonen (réserve cardiaque), TRIMP de Banister, dérive cardiaque, ratio charge aiguë / chronique.

export function hrProfile(s) {
  const age = +s.age || 35;
  const max = +s.hrMax || Math.round(208 - 0.7 * age); // formule de Tanaka
  const rest = +s.hrRest || 60;
  return { max, rest, estimated: !s.hrMax };
}

const BOUNDS = [[0.5, 0.6], [0.6, 0.7], [0.7, 0.8], [0.8, 0.9], [0.9, 1.0]];
export const ZONE_NAMES = ['Z1 récupération', 'Z2 endurance', 'Z3 tempo', 'Z4 seuil', 'Z5 VO2max'];

export function hrZones(s) {
  const { max, rest } = hrProfile(s);
  return BOUNDS.map(([a, b], i) => ({ z: i + 1, name: ZONE_NAMES[i], lo: Math.round(rest + a * (max - rest)), hi: Math.round(rest + b * (max - rest)) }));
}

export const zoneOf = (hr, zones) => (hr < zones[0].lo ? 0 : zones.findIndex((z) => hr <= z.hi) + 1 || 5);

/** Analyse d'une activité dont les points portent `hr` (et éventuellement `cad`, `power`) */
export function analyzeHR(points, s, sport = 'course') {
  const pts = points.filter((p) => p.hr > 30 && p.hr < 240 && p.time);
  if (pts.length < 10) return null;
  const zones = hrZones(s);
  const { max, rest } = hrProfile(s);
  const inZone = [0, 0, 0, 0, 0, 0];
  let sum = 0, tot = 0, trimp = 0, hmax = 0;
  for (let i = 1; i < pts.length; i++) {
    const dt = (pts[i].time - pts[i - 1].time) / 1000;
    if (dt <= 0 || dt > 60) continue;
    const hr = pts[i].hr;
    inZone[zoneOf(hr, zones)] += dt;
    sum += hr * dt; tot += dt; hmax = Math.max(hmax, hr);
    const r = Math.max(0, Math.min(1, (hr - rest) / (max - rest)));
    trimp += (dt / 60) * r * 0.64 * Math.exp(1.92 * r); // Banister (coefficients hommes ; ordre de grandeur)
  }
  // dérive cardiaque : rapport vitesse/FC 1re moitié vs 2e moitié (découplage aérobie)
  const half = Math.floor(pts.length / 2);
  const eff = (arr) => {
    let d = 0, t = 0, h = 0;
    for (let i = 1; i < arr.length; i++) {
      const dt = (arr[i].time - arr[i - 1].time) / 1000; if (dt <= 0 || dt > 60) continue;
      const R = 6371008.8, la = (arr[i].lat - arr[i - 1].lat) * Math.PI / 180, lo = (arr[i].lon - arr[i - 1].lon) * Math.PI / 180 * Math.cos(arr[i].lat * Math.PI / 180);
      d += R * Math.sqrt(la * la + lo * lo); t += dt; h += arr[i].hr * dt;
    }
    return t && h ? (d / t) / (h / t) : null;
  };
  const e1 = eff(pts.slice(0, half)), e2 = eff(pts.slice(half));
  const drift = e1 && e2 ? ((e1 - e2) / e1) * 100 : null;
  const cad = pts.filter((p) => p.cad).map((p) => p.cad);
  const pow = pts.filter((p) => p.power != null).map((p) => p.power);
  return {
    avg: Math.round(sum / tot), max: hmax, zones, inZone, total: tot,
    trimp: Math.round(trimp), drift: drift != null ? Math.round(drift * 10) / 10 : null,
    cadence: cad.length ? Math.round(cad.reduce((a, b) => a + b, 0) / cad.length * (sport === 'course' && cad[0] < 120 ? 2 : 1)) : null,
    power: pow.length ? Math.round(pow.reduce((a, b) => a + b, 0) / pow.length) : null,
    easyShare: tot ? (inZone[0] + inZone[1] + inZone[2]) / tot : null,
  };
}

/** Charge d'une activité : TRIMP si cardio, sinon estimation durée × intensité */
export function loadOf(a, s) {
  if (a.hrStats?.trimp) return a.hrStats.trimp;
  const m = (a.stats?.moving || 0) / 60;
  return Math.round(m * (a.sport === 'marche' ? 0.6 : a.sport === 'velo' ? 0.9 : 1.1));
}

/**
 * Adaptation à partir de l'historique : ratio charge aiguë (7 j) / chronique (28 j),
 * sorties faciles trop intenses, dérive cardiaque → facteur de volume + conseils
 */
export function adaptation(acts, s, sport) {
  const now = Date.now();
  const day = 864e5;
  const recent = acts.filter((a) => a.start >= now - 28 * day);
  if (!recent.length) return { factor: 1, notes: [], acwr: null };
  const acute = recent.filter((a) => a.start >= now - 7 * day).reduce((t, a) => t + loadOf(a, s), 0);
  const chronic = recent.reduce((t, a) => t + loadOf(a, s), 0) / 4;
  const acwr = chronic > 0 ? acute / chronic : null;
  const notes = [];
  let factor = 1;
  if (acwr != null && recent.length >= 4) {
    if (acwr > 1.5) { factor = 0.8; notes.push(`⚠️ Charge des 7 derniers jours très élevée (×${acwr.toFixed(2)} votre moyenne) : volume réduit de 20 % cette semaine pour limiter le risque de blessure.`); }
    else if (acwr > 1.3) { factor = 0.9; notes.push(`Charge récente en forte hausse (×${acwr.toFixed(2)}) : volume réduit de 10 %.`); }
    else if (acwr < 0.8) { factor = 1.05; notes.push(`Charge récente basse (×${acwr.toFixed(2)}) : reprise progressive, +5 % maximum.`); }
    else notes.push(`✅ Charge bien dosée (ratio 7 j / 28 j : ${acwr.toFixed(2)}, zone recommandée 0,8–1,3).`);
  }
  const withHR = recent.filter((a) => a.sport === sport && a.hrStats);
  if (withHR.length) {
    const easyTooHard = withHR.filter((a) => a.hrStats.inZone && a.stats?.moving > 1500 && (a.hrStats.inZone[3] + a.hrStats.inZone[4] + a.hrStats.inZone[5]) / a.hrStats.total > 0.4);
    if (easyTooHard.length >= Math.max(2, withHR.length / 2)) notes.push(`❤️ ${easyTooHard.length} sortie(s) sur ${withHR.length} passées en majorité au-dessus de la zone 3 : ralentissez vos footings / sorties d’endurance (restez sous ${hrZones(s)[1].hi} bpm).`);
    const drifts = withHR.map((a) => a.hrStats.drift).filter((d) => d != null && isFinite(d));
    const longD = withHR.filter((a) => a.stats?.moving > 3000 && a.hrStats.drift != null);
    if (longD.length && longD.reduce((t, a) => t + a.hrStats.drift, 0) / longD.length > 7) { notes.push('❤️ Dérive cardiaque importante sur les sorties longues (> 7 %) : base d’endurance à consolider, la sortie longue est rallongée et faite plus lentement.'); factor = Math.min(factor, 1); }
    else if (drifts.length && drifts.reduce((a, b) => a + b, 0) / drifts.length < 3 && longD.length) notes.push('❤️ Bonne endurance aérobie (dérive cardiaque < 3 %) : vous pouvez allonger progressivement la sortie longue.');
    const hrMaxSeen = Math.max(...withHR.map((a) => a.hrStats.max));
    const prof = hrProfile(s);
    if (prof.estimated && hrMaxSeen > prof.max) notes.push(`FC max observée ${hrMaxSeen} bpm, supérieure à l’estimation (${prof.max}) : enregistrez-la dans Réglages pour des zones justes.`);
  }
  return { factor, notes, acwr };
}

/** Cible FC pour une zone d'intensité des séances */
export function hrTarget(zone, s) {
  const z = hrZones(s);
  const map = { ef: [1, 1], mf: [1, 1], z2: [1, 1], rec: [0, 0], z3: [2, 2], spec: [2, 3], ss: [2, 3], seuil: [3, 3], vma: [4, 4], vo2: [4, 4], cote: [3, 4], force: [2, 3], mr: [2, 2] }[zone];
  if (!map) return null;
  return { lo: z[map[0]].lo, hi: z[map[1]].hi };
}
