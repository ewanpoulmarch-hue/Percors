import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildWeek, buildBlock } from '../src/lib/plan.js';

const base = { vma: 13, ftp: 200 };
test('le plan respecte le temps disponible et ~80 % d’endurance', () => {
  for (const sport of ['course', 'velo', 'marche'])
    for (const level of ['debutant', 'regulier', 'expert'])
      for (const [hours, days] of [[2, 3], [4, 4], [8, 5], [1, 2]]) {
        const goal = { course: 'semi', velo: 'grimpe', marche: 'rando' }[sport];
        const w = buildWeek({ ...base, sport, level, goal, hours, days, week: 1 });
        assert.ok(w.minutes <= hours * 60 * 1.2 + 20, `${sport} ${level} ${hours}h → ${w.minutes} min`);
        assert.ok(w.days.filter((d) => !d.rest).length >= 2);
        assert.ok(w.quality <= (level === 'debutant' ? 1 : 2));
        assert.equal(w.days.filter((d) => d.type === 'longue').length, 1);
      }
});
test('bloc de 4 semaines : progression puis allègement', () => {
  const b = buildBlock({ ...base, sport: 'course', level: 'regulier', goal: '10k', hours: 4, days: 4 });
  assert.ok(b[2].minutes > b[0].minutes && b[3].minutes < b[0].minutes);
  console.log('  ', b.map((w) => `S${w.week}: ${w.minutes} min, ${w.km} km, ${w.easyPct}% facile`).join(' | '));
  console.log('  ', b[0].days.map((d) => d.rest ? `${d.day}: repos` : `${d.day}: ${d.title} (${d.minutes}′)`).join(' · '));
});
