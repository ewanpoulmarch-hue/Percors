// Programme hebdomadaire personnalisé : niveau, objectif, temps disponible, nombre de séances.
// Règles : ~80 % du temps en endurance, sortie longue ≈ 30–35 % du volume, 1 (débutant) à 2 séances
// de qualité, bloc de 4 semaines (3 de progression + 1 allégée).

export const GOALS = {
  course: { forme: 'Forme / santé', '10k': '10 km', semi: 'Semi-marathon', marathon: 'Marathon', trail: 'Trail' },
  velo: { forme: 'Forme / santé', cyclo: 'Cyclosportive (longue distance)', grimpe: 'Montagne / cols', vitesse: 'Vitesse / contre-la-montre' },
  marche: { forme: 'Forme / santé', rando: 'Randonnée en montagne', nordique: 'Marche nordique sportive' },
};

const WEEK_FACTOR = [1, 1.1, 1.2, 0.7];
const LONG_CAP = { course: { debutant: 75, regulier: 120, expert: 150 }, velo: { debutant: 150, regulier: 240, expert: 300 }, marche: { debutant: 120, regulier: 180, expert: 300 } };
const MIN_SESSION = { course: 25, velo: 45, marche: 30 };
const DAYS = ['Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi', 'Dimanche'];

const paceStr = (vma, pct) => { const s = 3600 / (vma * pct); return `${Math.floor(s / 60)}'${String(Math.round(s % 60)).padStart(2, '0')}"/km`; };
const watts = (ftp, a, b) => `${Math.round(ftp * a)}–${Math.round(ftp * b)} W`;

// blocs structurés (export montre)
const W = (min, z) => ({ kind: 'warmup', sec: min * 60, zone: z });
const C = (min, z) => ({ kind: 'cooldown', sec: min * 60, zone: z });
const R = (n, work, rest, label) => ({ kind: 'repeat', n, work, rest, label });
const S = (min, zone, label) => ({ kind: 'steady', sec: Math.round(min * 60), zone, label });
const parseBlocs = (txt) => { const m = String(txt).match(/(\d+) × (\d+) (min|km)/); return m ? { n: +m[1], v: +m[2], u: m[3] } : { n: 2, v: 10, u: 'min' }; };

/** Séances de qualité : chacune renvoie {title, focus, steps[], hills, minutes} selon semaine et niveau */
function qualityLib(sport, goal, level, p) {
  const w = p.week; // 1..4
  const L = { debutant: 0, regulier: 1, expert: 2 }[level];
  if (sport === 'course') {
    const v = p.vma;
    const lib = {
      vma: () => {
        const reps = [[8, 10, 12, 6], [10, 12, 14, 8], [12, 14, 16, 10]][L][w - 1];
        return level === 'debutant'
          ? { struct: [W(15, 'ef'), R(reps, { sec: 30, zone: 'vma' }, { sec: 30, zone: 'rec' }, '30 s vite'), C(10, 'ef')], title: `${Math.ceil(reps / 2)} + ${Math.floor(reps / 2)} × 30/30`, focus: 'VMA courte', steps: [`Échauffement 15 min (${paceStr(v, 0.65)})`, `${reps} × 30 s vite (${paceStr(v, 1)}) / 30 s trot, en 2 séries`, 'Récup 3 min entre séries', 'Retour au calme 10 min'] }
          : { struct: [W(20, 'ef'), R(reps, { m: 400, zone: 'vma' }, { sec: 75, zone: 'rec' }, '400 m'), C(10, 'ef')], title: `${reps} × 400 m`, focus: 'VMA', steps: [`Échauffement 20 min + gammes`, `${reps} × 400 m à ${paceStr(v, 0.98)}`, 'Récup 1 min 15 trot', 'Retour au calme 10 min'] };
      },
      seuil: () => {
        const blocs = [['2 × 6 min', '3 × 6 min', '3 × 8 min', '2 × 6 min'], ['3 × 8 min', '3 × 10 min', '2 × 15 min', '3 × 6 min'], ['3 × 2 km', '3 × 3 km', '2 × 5 km', '3 × 2 km']][L][w - 1];
        const b = parseBlocs(blocs);
        return { struct: [W(20, 'ef'), R(b.n, b.u === 'km' ? { m: b.v * 1000, zone: 'seuil' } : { sec: b.v * 60, zone: 'seuil' }, { sec: 150, zone: 'rec' }, 'Seuil'), C(10, 'ef')], title: `Seuil ${blocs}`, focus: 'Seuil', steps: ['Échauffement 20 min', `${blocs} à ${paceStr(v, 0.86)}`, 'Récup 2–3 min trot', 'Retour au calme 10 min'] };
      },
      specifique: () => {
        const pct = { '10k': 0.9, semi: 0.85, marathon: 0.8, trail: 0.8, forme: 0.85 }[goal];
        const dose = [['3 × 1 km', '4 × 1 km', '5 × 1 km', '3 × 1 km'], ['5 × 1 km', '4 × 2 km', '3 × 3 km', '4 × 1 km'], ['6 × 1 km', '4 × 2 km', '3 × 4 km', '5 × 1 km']][L][w - 1];
        const b = parseBlocs(dose);
        return { struct: [W(20, 'ef'), R(b.n, { m: b.v * 1000, zone: 'spec' }, { sec: 90, zone: 'rec' }, 'Allure obj'), C(10, 'ef')], title: `Allure objectif ${dose}`, focus: 'Allure spécifique', steps: ['Échauffement 20 min', `${dose} à ${paceStr(v, pct)} (allure ${GOALS.course[goal] || 'course'})`, 'Récup 1 min 30', 'Retour au calme 10 min'] };
      },
      cotes: () => {
        const reps = [[6, 8, 8, 5], [8, 10, 10, 6], [8, 10, 12, 6]][L][w - 1];
        const dur = ['20 s', '45 s', '1 min 30'][L];
        return { struct: [W(20, 'ef'), R(reps, { sec: [20, 45, 90][L], zone: 'cote' }, { sec: [60, 90, 150][L], zone: 'rec' }, 'Cote'), C(10, 'ef')], title: `${reps} × ${dur} en côte`, focus: 'Force / côtes', hills: true, steps: ['Échauffement 20 min', `${reps} × ${dur} en montée, dynamique (≈ ${paceStr(v, 0.95)} à plat)`, 'Redescente en trottinant', 'Retour au calme 10 min'] };
      },
      fartlek: () => ({ struct: [W(15, 'ef'), R([6, 8, 10][L], { sec: 120, zone: 'seuil' }, { sec: 120, zone: 'rec' }, 'Acceleration'), C(10, 'ef')], title: 'Fartlek', focus: 'Changements de rythme', steps: ['Échauffement 15 min', `${[6, 8, 10][L]} accélérations de 1 à 3 min au ressenti, récup égale`, 'Retour au calme 10 min'] }),
    };
    const order = { forme: ['fartlek', 'vma', 'cotes'], '10k': ['vma', 'specifique', 'seuil'], semi: ['seuil', 'specifique', 'vma'], marathon: ['specifique', 'seuil', 'cotes'], trail: ['cotes', 'seuil', 'vma'] }[goal] || ['vma', 'seuil'];
    return order.map((k) => ({ key: k, ...lib[k]() }));
  }
  if (sport === 'velo') {
    const f = p.ftp;
    const lib = {
      sweetspot: () => { const d = [['2 × 10', '2 × 12', '2 × 15', '2 × 8'], ['2 × 15', '2 × 20', '3 × 15', '2 × 12'], ['3 × 15', '2 × 25', '3 × 20', '2 × 15']][L][w - 1]; const b = parseBlocs(d + ' min'); return { struct: [W(15, 'z2'), R(b.n, { sec: b.v * 60, zone: 'ss' }, { sec: 300, zone: 'rec' }, 'Sweet spot'), C(15, 'z2')], title: `Sweet spot ${d} min`, focus: 'FTP', steps: ['Échauffement 15 min Z2', `${d} min à ${watts(f, 0.88, 0.94)}`, 'Récup 5 min', 'Retour au calme 15 min'] }; },
      seuil: () => { const d = [['2 × 8', '2 × 10', '3 × 8', '2 × 6'], ['2 × 12', '2 × 15', '2 × 20', '2 × 10'], ['2 × 20', '3 × 15', '2 × 25', '2 × 15']][L][w - 1]; const b = parseBlocs(d + ' min'); return { struct: [W(20, 'z2'), R(b.n, { sec: b.v * 60, zone: 'seuil' }, { sec: 300, zone: 'rec' }, 'Seuil'), C(15, 'z2')], title: `Seuil ${d} min`, focus: 'Seuil', steps: ['Échauffement 20 min', `${d} min à ${watts(f, 0.95, 1.05)}`, 'Récup 5 min', 'Retour au calme 15 min'] }; },
      vo2: () => { const n = [[3, 4, 4, 3], [4, 5, 5, 3], [5, 6, 6, 4]][L][w - 1]; return { struct: [W(20, 'z2'), R(n, { sec: 210, zone: 'vo2' }, { sec: 210, zone: 'rec' }, 'VO2'), C(15, 'z2')], title: `VO2max ${n} × 3–4 min`, focus: 'PMA', hills: true, steps: ['Échauffement 20 min', `${n} × 3–4 min à ${watts(f, 1.1, 1.2)} (idéalement en côte)`, 'Récup = temps d’effort', 'Retour au calme 15 min'] }; },
      force: () => ({ struct: [W(20, 'z2'), R([3, 5, 6][L], { sec: 300, zone: 'force' }, { sec: 300, zone: 'rec' }, 'Force'), C(10, 'z2')], title: 'Force en côte', focus: 'Force', hills: true, steps: ['Échauffement 20 min', `${[3, 5, 6][L]} montées de 4–6 min en gros braquet, 50–60 tr/min, ${watts(f, 0.8, 0.9)}`, 'Récup en descente', 'Retour au calme'] }),
      cadence: () => ({ struct: [W(15, 'z2'), R([6, 8, 10][L], { sec: 60, zone: 'z3' }, { sec: 120, zone: 'rec' }, '110 tr/min'), C(15, 'z2')], title: 'Vélocité', focus: 'Coup de pédale', steps: ['Échauffement 15 min', `${[6, 8, 10][L]} × 1 min à 110 tr/min, facile`, 'Récup 2 min', 'Retour au calme'] }),
      tempo: () => ({ struct: [W(15, 'z2'), S([20, 40, 60][L], 'z3', 'Tempo'), C(10, 'z2')], title: 'Tempo long', focus: 'Endurance spécifique', steps: ['Échauffement 15 min', `${[20, 40, 60][L]} min à ${watts(f, 0.76, 0.87)}`, 'Retour au calme'] }),
    };
    const order = { forme: ['cadence', 'sweetspot', 'force'], cyclo: ['sweetspot', 'tempo', 'seuil'], grimpe: ['force', 'seuil', 'vo2'], vitesse: ['seuil', 'vo2', 'sweetspot'] }[goal] || ['sweetspot', 'seuil'];
    return order.map((k) => ({ key: k, ...lib[k]() }));
  }
  // marche
  const lib = {
    fractionnee: () => ({ struct: [W(10, 'mf'), R([5, 7, 9][L] + w - 1, { sec: 180, zone: 'mr' }, { sec: 120, zone: 'mf' }, 'Rapide'), C(5, 'mf')], title: 'Marche fractionnée', focus: 'Cardio', steps: ['Échauffement 10 min', `${[5, 7, 9][L] + w - 1} × (3 min rapide / 2 min normale)`, 'Retour au calme'] }),
    denivele: () => ({ struct: [W(10, 'mf'), S(40, 'mr', 'Montees'), C(10, 'mf')], title: 'Montées actives', focus: 'Dénivelé', hills: true, steps: ['Échauffement 10 min', `${[3, 5, 8][L]} montées soutenues sans arrêt`, 'Descentes contrôlées'] }),
    nordique: () => ({ struct: [W(10, 'mf'), S([20, 35, 50][L], 'mr', 'Nordique'), C(5, 'mf')], title: 'Marche nordique rapide', focus: 'Vitesse', steps: ['Échauffement 10 min', `${[20, 35, 50][L]} min à 6–7 km/h avec poussée des bâtons`, 'Retour au calme'] }),
  };
  const order = { forme: ['fractionnee', 'nordique'], rando: ['denivele', 'fractionnee'], nordique: ['nordique', 'fractionnee'] }[goal] || ['fractionnee'];
  return order.map((k) => ({ key: k, ...lib[k]() }));
}

/** Vitesse « endurance » (km/h) pour estimer les distances */
function easySpeed(sport, p, level) {
  if (sport === 'course') return p.vma * 0.67;
  if (sport === 'velo') return [22, 25, 28][{ debutant: 0, regulier: 1, expert: 2 }[level]];
  return 4.8;
}

/**
 * @param {object} o { sport, level, goal, hours, days, week (1..4), vma, ftp }
 */
export function buildWeek(o) {
  const { sport, level, goal, week = 1 } = o;
  const total = Math.round(o.hours * 60 * WEEK_FACTOR[week - 1] * (o.factor || 1));
  const EZ = sport === 'velo' ? 'z2' : sport === 'course' ? 'ef' : 'mf';
  let n = Math.max(2, Math.min(7, o.days));
  n = Math.max(2, Math.min(n, Math.floor(total / MIN_SESSION[sport])));
  const nq = week === 4 ? 1 : level === 'debutant' ? 1 : n >= 4 ? 2 : 1;
  const longMin = Math.min(LONG_CAP[sport][level], Math.round(total * (n <= 2 ? 0.5 : n === 3 ? 0.4 : 0.33)));
  const qMin = Math.min(sport === 'velo' ? 90 : 70, Math.round((total - longMin) / Math.max(1, n - 1)) + 10);
  const lib = qualityLib(sport, goal, level, { ...o, week });
  const sessions = [];
  // qualité (rotation selon la semaine pour varier)
  for (let i = 0; i < nq; i++) {
    const q = lib[(i + week - 1) % lib.length];
    sessions.push({ type: 'qualite', minutes: q.minutes || qMin, ...q });
  }
  const sp = easySpeed(sport, o, level);
  // sortie longue
  const longTitle = sport === 'course' ? (goal === 'marathon' && level !== 'debutant' && week < 4 ? 'Sortie longue avec 20 min allure marathon' : goal === 'trail' ? 'Sortie longue vallonnée' : 'Sortie longue') : sport === 'velo' ? (goal === 'grimpe' ? 'Sortie longue avec cols' : 'Sortie longue') : goal === 'rando' ? 'Randonnée avec dénivelé' : 'Grande marche';
  const zoneEasy = sport === 'course' ? `endurance fondamentale ${paceStr(o.vma, 0.65)}` : sport === 'velo' ? `Z2 ${watts(o.ftp, 0.56, 0.75)}` : 'allure confortable';
  sessions.push({ type: 'longue', struct: [S(longMin, EZ, 'Endurance')], zone: EZ, title: longTitle, focus: 'Endurance', minutes: longMin, hills: goal === 'trail' || goal === 'grimpe' || goal === 'rando', steps: [`${Math.round(longMin)} min en ${zoneEasy}`, sport === 'velo' ? 'Manger toutes les 45 min, boire régulièrement' : 'Partir doucement, finir facile'] });
  // endurance pour compléter
  const used = sessions.reduce((s, x) => s + x.minutes, 0);
  const ne = n - sessions.length;
  const eMin = ne > 0 ? Math.max(MIN_SESSION[sport], Math.round((total - used) / ne)) : 0;
  for (let i = 0; i < ne; i++) sessions.push({ type: 'endurance', struct: [S(eMin, EZ, 'Endurance')], zone: EZ, title: sport === 'velo' ? 'Sortie souple' : sport === 'course' ? 'Footing' : 'Marche', focus: 'Endurance', minutes: eMin, steps: [`${eMin} min en ${zoneEasy}`, ...(sport === 'course' && level !== 'debutant' && i === 0 ? ['+ 5 lignes droites de 80 m en fin de séance'] : [])] });
  // planning dans la semaine : qualité mardi/jeudi, longue le week-end
  const slots = { 2: [2, 6], 3: [1, 3, 6], 4: [1, 3, 4, 6], 5: [0, 1, 3, 4, 6], 6: [0, 1, 2, 3, 4, 6], 7: [0, 1, 2, 3, 4, 5, 6] }[n];
  const order = [...sessions.filter((s) => s.type === 'endurance')];
  const q = sessions.filter((s) => s.type === 'qualite');
  const long = sessions.find((s) => s.type === 'longue');
  const placed = new Array(7).fill(null);
  placed[slots.at(-1)] = long;
  const mid = slots.slice(0, -1);
  const qDays = q.length === 1 ? [mid.includes(3) ? 3 : mid[Math.floor(mid.length / 2)]] : mid.includes(1) && mid.includes(3) ? [1, 3] : [mid[0], mid.at(-1)];
  q.forEach((s, i) => (placed[qDays[i]] = s));
  mid.forEach((d) => { if (!placed[d]) placed[d] = order.shift(); });
  const days = placed.map((s, i) => (s ? { day: DAYS[i], ...s, km: Math.round(((s.minutes / 60) * (s.type === 'qualite' ? sp * 1.08 : sp)) * 10) / 10 } : { day: DAYS[i], rest: true }));
  const minutes = sessions.reduce((s, x) => s + x.minutes, 0);
  // une séance de qualité est faite aux ~2/3 d'échauffement, récupérations et retour au calme
  const easyMin = sessions.filter((s) => s.type !== 'qualite').reduce((s, x) => s + x.minutes, 0) + q.reduce((s, x) => s + x.minutes * 0.62, 0);
  return {
    week, label: week === 4 ? 'Semaine allégée (assimilation)' : `Semaine ${week} – progression`,
    days, minutes, km: Math.round(days.reduce((s, d) => s + (d.km || 0), 0)),
    easyPct: Math.round((easyMin / minutes) * 100), quality: q.length,
  };
}

export function buildBlock(o) { return [1, 2, 3, 4].map((week) => buildWeek({ ...o, week })); }

/** Estimation à partir des 4 dernières semaines d'activités */
export function estimateFromHistory(acts, sport) {
  const since = Date.now() - 28 * 864e5;
  const recent = acts.filter((a) => a.sport === sport && a.start >= since && a.stats);
  if (!recent.length) return null;
  const hours = recent.reduce((s, a) => s + a.stats.moving, 0) / 3600 / 4;
  const days = Math.max(2, Math.min(7, Math.round(recent.length / 4)));
  const kmWeek = recent.reduce((s, a) => s + a.stats.distance, 0) / 1000 / 4;
  let level = 'debutant';
  if (sport === 'course') level = kmWeek < 15 ? 'debutant' : kmWeek < 35 ? 'regulier' : 'expert';
  if (sport === 'velo') level = hours < 3 ? 'debutant' : hours < 7 ? 'regulier' : 'expert';
  if (sport === 'marche') level = hours < 2 ? 'debutant' : hours < 5 ? 'regulier' : 'expert';
  const out = { hours: Math.max(1, Math.round(hours * 2) / 2), days, level, count: recent.length, kmWeek: Math.round(kmWeek) };
  if (sport === 'course') {
    // VMA estimée depuis le meilleur 5 km (≈ 92 % VMA) ou 1 km (≈ 100 %)
    const b5 = Math.min(...recent.map((a) => a.stats.best?.[5000] ?? Infinity));
    const b1 = Math.min(...recent.map((a) => a.stats.best?.[1000] ?? Infinity));
    const v = Math.max(isFinite(b5) ? (5000 / b5) * 3.6 / 0.92 : 0, isFinite(b1) ? (1000 / b1) * 3.6 / 1.0 : 0);
    if (v > 6) out.vma = Math.round(v * 2) / 2;
  }
  return out;
}
