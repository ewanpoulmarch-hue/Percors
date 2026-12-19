// Bibliothèque d'exercices pour progresser + adaptation au parcours.
// Principes retenus (sources dans le README) :
//  - 70 à 80 % du volume en endurance fondamentale (aisance respiratoire, on peut parler)
//  - débutant : 1 séance de qualité / semaine, courte et ludique (fartlek, 30/30, 1'/1')
//  - confirmé : 1 à 2 séances de qualité (VMA, seuil, côtes, pyramide)
//  - vélo : endurance Z2 + cadence, sweet spot 88–94 % FTP, seuil, VO2max, force en côte (cadence basse)
//  - marche : marche fondamentale → marche rapide (~6 km/h), marche fractionnée, marche nordique 5–7 km/h, dénivelé
import { cumulative, smooth } from './geo.js';

export const LEVELS = { debutant: 'Débutant', regulier: 'Régulier', expert: 'Expert' };
export const SPORTS = { course: 'Course à pied', marche: 'Marche / randonnée', velo: 'Vélo' };

// need : 'any' | 'hill' | 'flat' | 'long'
const LIB = {
  course: {
    debutant: [
      { id: 'ef', name: 'Endurance fondamentale', need: 'any', goal: 'Construire la base aérobie', steps: [['Course/marche en aisance respiratoire', '30–40 min', 'ef']], tip: 'Vous devez pouvoir parler. Alternez 4 min course / 1 min marche si besoin.' },
      { id: 'fartlek', name: 'Fartlek libre', need: 'any', goal: 'Découvrir les changements d’allure', steps: [['Échauffement', '10 min', 'ef'], ['6–8 accélérations libres (lampadaire, arbre…)', '20–40 s', 'vma'], ['Récup en trottinant', 'aussi long que l’effort ×2', 'rec'], ['Retour au calme', '10 min', 'ef']] },
      { id: '3030', name: '30/30', need: 'flat', goal: 'Première séance de VMA', steps: [['Échauffement', '15 min', 'ef'], ['2 séries de 6 × 30 s vite / 30 s trot', '', 'vma'], ['Récup entre séries', '3 min', 'rec'], ['Retour au calme', '10 min', 'ef']], tip: 'À introduire après 2–3 mois de course régulière.' },
      { id: 'cotes_courtes', name: 'Côtes courtes', need: 'hill', goal: 'Puissance et foulée', steps: [['Échauffement', '15 min', 'ef'], ['6 × 20 s en montée, dynamique', '', 'vma'], ['Redescente en marchant', '', 'rec'], ['Retour au calme', '10 min', 'ef']] },
    ],
    regulier: [
      { id: 'ef', name: 'Footing endurance', need: 'any', goal: '70–80 % de votre volume', steps: [['Footing', '45–60 min', 'ef']] },
      { id: '10x400', name: '10 × 400 m', need: 'flat', goal: 'VMA courte', steps: [['Échauffement + gammes', '20 min', 'ef'], ['10 × 400 m', '95–100 % VMA', 'vma'], ['Récup', '1 min 30 trot', 'rec'], ['Retour au calme', '10 min', 'ef']] },
      { id: 'pyramide', name: 'Pyramide', need: 'flat', goal: 'Varier VMA et seuil', steps: [['Échauffement', '20 min', 'ef'], ['200-400-600-800-600-400-200 m', '90–100 % VMA', 'vma'], ['Récup = moitié du temps d’effort', '', 'rec'], ['Retour au calme', '10 min', 'ef']] },
      { id: 'cotes', name: 'Côtes moyennes', need: 'hill', goal: 'Force-endurance', steps: [['Échauffement', '20 min', 'ef'], ['8–10 × 30–45 s en côte', '≈ 95 % VMA', 'vma'], ['Redescente trottinée', '', 'rec'], ['Retour au calme', '10 min', 'ef']] },
      { id: 'longue', name: 'Sortie longue', need: 'long', goal: 'Endurance', steps: [['Sortie longue', '1h15–1h30', 'ef']] },
    ],
    expert: [
      { id: '5x1000', name: '5 × 1000 m', need: 'flat', goal: 'Allure 10 km', steps: [['Échauffement + gammes + lignes droites', '25 min', 'ef'], ['5 × 1000 m', '90–92 % VMA', 'seuil2'], ['Récup', '2 min', 'rec'], ['Retour au calme', '15 min', 'ef']] },
      { id: 'seuil', name: '3 × 3 km au seuil', need: 'flat', goal: 'Seuil / semi', steps: [['Échauffement', '20 min', 'ef'], ['3 × 3 km', '85–88 % VMA', 'seuil'], ['Récup', '3 min', 'rec'], ['Retour au calme', '10 min', 'ef']] },
      { id: 'cotes_longues', name: 'Côtes longues', need: 'hill', goal: 'Puissance aérobie en montée (trail)', steps: [['Échauffement', '20 min', 'ef'], ['6 × 2 min en montée', '≈ 90 % VMA', 'seuil2'], ['Redescente lente', '', 'rec'], ['Retour au calme', '10 min', 'ef']] },
      { id: 'fartlek_code', name: 'Fartlek codifié', need: 'any', goal: 'Changements de rythme', steps: [['Échauffement', '15 min', 'ef'], ['3 × (3’-2’-1’) rapide / 1’ trot', '85–100 % VMA', 'vma'], ['Retour au calme', '10 min', 'ef']] },
      { id: 'longue_spe', name: 'Sortie longue avec fin spécifique', need: 'long', goal: 'Marathon / semi', steps: [['Endurance', '1h15', 'ef'], ['Allure marathon', '20–30 min', 'am'], ['Retour au calme', '5 min', 'ef']] },
    ],
  },
  velo: {
    debutant: [
      { id: 'z2', name: 'Endurance Z2', need: 'any', goal: 'Base aérobie', steps: [['Sortie souple', '1h–1h30', 'z2']], tip: 'Cadence 85–95 tr/min, petit braquet.' },
      { id: 'cadence', name: 'Agilité / cadence', need: 'flat', goal: 'Coup de pédale', steps: [['Échauffement', '15 min', 'z2'], ['6 × 1 min à 105–110 tr/min', 'facile', 'z3'], ['Récup', '2 min', 'rec'], ['Retour au calme', '15 min', 'z2']] },
      { id: 'cotes_decouverte', name: 'Découverte des côtes', need: 'hill', goal: 'Apprendre à grimper', steps: [['Échauffement', '20 min', 'z2'], ['Montées assises, régulier', 'Z3', 'z3'], ['Récup en descente', '', 'rec']] },
    ],
    regulier: [
      { id: 'sweetspot', name: 'Sweet spot 2 × 15 min', need: 'any', goal: 'Hausser la FTP', steps: [['Échauffement', '15 min', 'z2'], ['2 × 15 min', '88–94 % FTP', 'ss'], ['Récup', '5 min', 'rec'], ['Retour au calme', '15 min', 'z2']] },
      { id: 'force', name: 'Force en côte', need: 'hill', goal: 'Force musculaire', steps: [['Échauffement', '20 min', 'z2'], ['4–6 montées gros braquet, 50–60 tr/min', 'FC en Z2–Z3', 'z3'], ['Récup en descente', '', 'rec']] },
      { id: 'endurance_longue', name: 'Sortie longue', need: 'long', goal: 'Endurance', steps: [['Endurance', '2h–3h', 'z2']] },
    ],
    expert: [
      { id: 'seuil', name: 'Seuil 2 × 20 min', need: 'any', goal: 'FTP', steps: [['Échauffement', '20 min', 'z2'], ['2 × 20 min', '95–100 % FTP', 'seuil'], ['Récup', '5 min', 'rec'], ['Retour au calme', '15 min', 'z2']] },
      { id: 'vo2', name: 'VO2max 5 × 4 min', need: 'hill', goal: 'Puissance maximale aérobie', steps: [['Échauffement', '20 min', 'z2'], ['5 × 4 min en côte', '110–120 % FTP', 'vo2'], ['Récup', '4 min', 'rec'], ['Retour au calme', '15 min', 'z2']] },
      { id: 'overunder', name: 'Over-under', need: 'flat', goal: 'Tolérance lactique', steps: [['Échauffement', '20 min', 'z2'], ['3 × 12 min alternant 2’ à 95 % / 1’ à 105 % FTP', '', 'seuil'], ['Récup', '5 min', 'rec']] },
      { id: 'longue_tempo', name: 'Sortie longue + tempo', need: 'long', goal: 'Endurance spécifique', steps: [['Endurance', '2h', 'z2'], ['Tempo', '30 min à 80–85 % FTP', 'z3']] },
    ],
  },
  marche: {
    debutant: [
      { id: 'fond', name: 'Marche fondamentale', need: 'any', goal: 'Régularité', steps: [['Marche à allure confortable', '30–45 min', 'mf']], tip: 'Dos droit, respiration régulière, chaussures adaptées.' },
      { id: 'fractionnee', name: 'Marche fractionnée', need: 'flat', goal: 'Cardio', steps: [['Échauffement', '10 min', 'mf'], ['6 × (3 min rapide / 2 min normale)', '', 'mr'], ['Retour au calme', '5 min', 'mf']] },
    ],
    regulier: [
      { id: 'rapide', name: 'Marche rapide 6 km/h', need: 'flat', goal: 'Vitesse de marche', steps: [['Échauffement', '10 min', 'mf'], ['Marche rapide continue', '30–40 min ≈ 6 km/h', 'mr'], ['Retour au calme', '5 min', 'mf']] },
      { id: 'nordique', name: 'Marche nordique', need: 'any', goal: 'Corps entier', steps: [['Marche nordique', '45–60 min, 5–7 km/h', 'mr']], tip: 'Poussée active sur les bâtons, bras tendus vers l’arrière.' },
      { id: 'denivele', name: 'Montées actives', need: 'hill', goal: 'Préparer la rando en montagne', steps: [['Échauffement', '10 min', 'mf'], ['Montées à rythme soutenu sans s’arrêter', '', 'mr'], ['Descentes contrôlées', '', 'rec']] },
    ],
    expert: [
      { id: 'rando_course', name: 'Rando-course', need: 'hill', goal: 'Trail / montagne', steps: [['Marche active en montée, course en descente et sur le plat', '1h30+', 'mr']] },
      { id: 'longue', name: 'Randonnée longue', need: 'long', goal: 'Endurance', steps: [['Randonnée', '3h+ avec sac chargé', 'mf']] },
      { id: 'nordique_frac', name: 'Marche nordique fractionnée', need: 'flat', goal: 'Intensité', steps: [['Échauffement', '10 min', 'mf'], ['8 × (2 min très rapide / 1 min normale)', '', 'mr'], ['Retour au calme', '10 min', 'mf']] },
    ],
  },
};

/** Allures / cibles personnalisées */
export function targets(sport, s) {
  if (sport === 'course') {
    const p = (pct) => { const kmh = s.vma * pct; const sec = 3600 / kmh; return `${Math.floor(sec / 60)}'${String(Math.round(sec % 60)).padStart(2, '0')}"/km`; };
    return { ef: `EF ${p(0.65)}`, vma: `VMA ${p(0.97)}`, seuil: `Seuil ${p(0.86)}`, seuil2: `${p(0.91)}`, am: `AM ${p(0.8)}`, rec: 'récup' };
  }
  if (sport === 'velo') {
    const w = (a, b) => `${Math.round(s.ftp * a)}–${Math.round(s.ftp * b)} W`;
    return { z2: `Z2 ${w(0.56, 0.75)}`, z3: `Z3 ${w(0.76, 0.87)}`, ss: `SS ${w(0.88, 0.94)}`, seuil: `Seuil ${w(0.95, 1.05)}`, vo2: `VO2 ${w(1.1, 1.2)}`, rec: 'récup' };
  }
  return { mf: '4,5–5 km/h', mr: '6–7 km/h', rec: 'récup' };
}

/** Découpe le profil en segments plats et en côtes */
export function analyseRoute(points) {
  const cum = cumulative(points);
  const ele = smooth(points.map((p) => p.ele ?? null), 7);
  const hills = [], flats = [];
  let i = 0;
  const grade = (a, b) => (ele[a] != null && ele[b] != null && cum[b] > cum[a] ? ((ele[b] - ele[a]) / (cum[b] - cum[a])) * 100 : 0);
  // côtes : on étend tant que la pente moyenne reste > 3.5 %
  while (i < points.length - 1) {
    let j = i + 1;
    while (j < points.length - 1 && grade(j - 1, j + 1) > 2.5) j++;
    if (cum[j] - cum[i] >= 120 && grade(i, j) >= 3.5) hills.push({ from: i, to: j, start: cum[i], length: cum[j] - cum[i], grade: grade(i, j), gain: ele[j] - ele[i] });
    i = j;
  }
  i = 0;
  while (i < points.length - 1) {
    let j = i + 1;
    while (j < points.length - 1 && Math.abs(grade(j - 1, j + 1)) < 2) j++;
    if (cum[j] - cum[i] >= 400) flats.push({ from: i, to: j, start: cum[i], length: cum[j] - cum[i] });
    i = j;
  }
  hills.sort((a, b) => b.gain - a.gain);
  flats.sort((a, b) => b.length - a.length);
  return { total: cum[cum.length - 1], hills, flats };
}

/** Propose des séances adaptées au parcours, au sport et au niveau */
export function suggestSessions(points, sport, level, s) {
  const a = analyseRoute(points);
  const tg = targets(sport, s);
  const longKm = sport === 'velo' ? 50 : sport === 'marche' ? 12 : 14;
  const lib = LIB[sport][level];
  return lib.map((x) => {
    let fit = 1, where = 'Sur tout le parcours.', segment = null;
    if (x.need === 'hill') {
      const h = a.hills[0];
      if (h) { segment = h; where = `Côte au km ${(h.start / 1000).toFixed(1)} : ${Math.round(h.length)} m à ${h.grade.toFixed(1)} % (+${Math.round(h.gain)} m). Montée en effort, redescente en récupération.`; }
      else { fit = 0.2; where = 'Pas de côte marquée sur ce parcours : choisissez un parcours avec plus de dénivelé.'; }
    } else if (x.need === 'flat') {
      const f = a.flats[0];
      if (f) { segment = f; where = `Portion plate au km ${(f.start / 1000).toFixed(1)} (${Math.round(f.length)} m) : faites-y les répétitions en aller-retour.`; }
      else { fit = 0.5; where = 'Peu de plat : faites les efforts au ressenti plutôt qu’à l’allure.'; }
    } else if (x.need === 'long') {
      fit = a.total / 1000 >= longKm * 0.8 ? 1 : 0.4;
      where = fit === 1 ? 'Le parcours a la longueur adaptée.' : `Parcours court pour une sortie longue (visez ≥ ${longKm} km).`;
    }
    return { ...x, fit, where, segment, steps: x.steps.map(([label, dose, zone]) => ({ label, dose, zone: tg[zone] || '' })) };
  }).sort((p, q) => q.fit - p.fit);
}

export function weeklyPlanHint(sport, level) {
  const q = level === 'debutant' ? 1 : 2;
  return `Conseil : ${q} séance${q > 1 ? 's' : ''} de qualité par semaine maximum, le reste (70–80 % du volume) en endurance${sport === 'velo' ? ' Z2' : ' fondamentale'}.`;
}
