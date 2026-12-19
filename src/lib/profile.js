// Profil altimétrique lisible : ligne colorée selon la pente, survol synchronisé avec la carte,
// onglets séparés Altitude / Allure-Vitesse / FC (au lieu de 3 axes superposés).
import Chart from 'chart.js/auto';
import { cumulative, smooth } from './geo.js';

export const GRADE_SCALE = [
  [-Infinity, -8, '#1d4ed8', 'Descente raide'], [-8, -3, '#60a5fa', 'Descente'], [-3, 3, '#22c55e', 'Plat'],
  [3, 6, '#eab308', '3–6 %'], [6, 10, '#f97316', '6–10 %'], [10, 15, '#dc2626', '10–15 %'], [15, Infinity, '#7f1d1d', '> 15 %'],
];
export const gradeColor = (g) => GRADE_SCALE.find(([a, b]) => g >= a && g < b)[2];

const css = (v, d) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || d;

/** Échantillonne le tracé à pas constant (≈ 350 points) avec pente, vitesse, FC */
export function sampleProfile(points, speed = null) {
  const cum = cumulative(points);
  const total = cum.at(-1) || 1;
  const N = Math.min(350, Math.max(20, points.length));
  const ele = smooth(points.map((p) => p.ele ?? null), 5);
  const out = [];
  let j = 0;
  for (let k = 0; k <= N; k++) {
    const d = (k / N) * total;
    while (j < cum.length - 2 && cum[j + 1] < d) j++;
    const t = (d - cum[j]) / (cum[j + 1] - cum[j] || 1);
    const lerp = (a, b) => (a == null || b == null ? a ?? b : a + (b - a) * t);
    out.push({
      km: d / 1000, ele: lerp(ele[j], ele[j + 1]),
      lat: lerp(points[j].lat, points[j + 1]?.lat), lon: lerp(points[j].lon, points[j + 1]?.lon),
      speed: speed ? lerp(speed[j], speed[j + 1]) : null,
      hr: points[j].hr ?? null,
    });
  }
  // pente sur ±60 m (lisse les à-coups)
  const win = Math.max(1, Math.round((60 / total) * N));
  out.forEach((p, i) => {
    const a = out[Math.max(0, i - win)], b = out[Math.min(out.length - 1, i + win)];
    const dd = (b.km - a.km) * 1000;
    p.grade = dd > 0 && a.ele != null && b.ele != null ? ((b.ele - a.ele) / dd) * 100 : 0;
  });
  const valid = out.filter((p) => p.ele != null).map((p) => p.ele);
  return { samples: out, total, min: valid.length ? Math.min(...valid) : 0, max: valid.length ? Math.max(...valid) : 0, maxGrade: Math.max(...out.map((p) => p.grade)) };
}

const paceFmt = (s) => `${Math.floor(s / 60)}'${String(Math.round(s % 60)).padStart(2, '0')}`;

/**
 * Monte le panneau dans `el`. opts : { sport, speed (m/s par point), onHover(p|null), compact }
 * Renvoie { destroy }.
 */
export function mountProfile(el, points, opts = {}) {
  const prof = sampleProfile(points, opts.speed);
  const S = prof.samples;
  const hasSpeed = !!opts.speed, hasHR = S.some((p) => p.hr);
  const up = S.reduce((t, p, i) => t + (i && p.ele > S[i - 1].ele ? p.ele - S[i - 1].ele : 0), 0);
  el.innerHTML = `
    <div class="prof">
      <div class="prof-head">
        <div class="prof-kpis"><span><small>Alt. min</small><b>${Math.round(prof.min)} m</b></span><span><small>Alt. max</small><b>${Math.round(prof.max)} m</b></span><span><small>Pente max</small><b>${Math.round(prof.maxGrade)} %</b></span>${opts.compact ? '' : `<span><small>Dénivelé</small><b>+${Math.round(up)} m</b></span>`}</div>
        ${hasSpeed || hasHR ? `<div class="seg prof-tabs"><button class="chip on" data-m="ele">Altitude</button>${hasSpeed ? `<button class="chip" data-m="speed">${opts.sport === 'velo' ? 'Vitesse' : 'Allure'}</button>` : ''}${hasHR ? '<button class="chip" data-m="hr">Fréquence cardiaque</button>' : ''}</div>` : ''}
      </div>
      <div class="prof-box"><canvas></canvas><div class="prof-tip hidden"></div></div>
      <div class="prof-legend">${GRADE_SCALE.map(([, , c, l]) => `<span><i style="background:${c}"></i>${l}</span>`).join('')}</div>
    </div>`;
  const canvas = el.querySelector('canvas');
  const tip = el.querySelector('.prof-tip');
  let chart;
  const draw = (mode) => {
    chart?.destroy();
    el.querySelector('.prof-legend').classList.toggle('hidden', mode !== 'ele');
    const ink = css('--mut', '#78716c'), grid = css('--line', '#e7e5e4'), acc = css('--or', '#C8102E');
    const pace = mode === 'speed' && opts.sport !== 'velo';
    const y = (p) => mode === 'ele' ? p.ele : mode === 'hr' ? p.hr : pace ? (p.speed > 0.8 ? Math.min(900, 1000 / p.speed) : null) : p.speed != null ? p.speed * 3.6 : null;
    const data = S.map((p) => ({ x: p.km, y: y(p) }));
    if (mode !== 'ele') { const sm = smooth(data.map((d) => d.y), 9); data.forEach((d, i) => (d.y = sm[i])); }
    const vals = data.map((d) => d.y).filter((v) => v != null).sort((a, b) => a - b);
    // allure / vitesse / FC : on ignore les 3 % extrêmes (arrêts, sauts GPS)
    const q = (f) => vals[Math.min(vals.length - 1, Math.max(0, Math.round(f * (vals.length - 1))))];
    const lo = mode === 'ele' ? vals[0] : q(0.03), hi = mode === 'ele' ? vals.at(-1) : q(0.97);
    const pad = Math.max(mode === 'ele' ? 15 : 3, (hi - lo) * 0.15);
    const line = {
      data, pointRadius: 0, pointHoverRadius: 6, pointHoverBorderWidth: 3, pointHoverBackgroundColor: '#fff',
      borderWidth: mode === 'ele' ? 3.5 : 2.2, tension: 0.25, spanGaps: true, fill: false, order: 0,
      borderColor: mode === 'ele' ? '#22c55e' : mode === 'hr' ? '#dc2626' : '#2563eb',
      segment: mode === 'ele' ? { borderColor: (c) => gradeColor(S[c.p1DataIndex].grade) } : undefined,
    };
    // remplissage dessiné à part (sans segments) pour éviter les rayures
    const area = {
      data, pointRadius: 0, pointHoverRadius: 0, borderWidth: 0, tension: 0.25, spanGaps: true, fill: 'start', order: 1,
      backgroundColor: (c) => {
        const a = c.chart.chartArea; if (!a) return 'transparent';
        const g = c.chart.ctx.createLinearGradient(0, a.top, 0, a.bottom);
        const col = mode === 'ele' ? acc : mode === 'hr' ? '#dc2626' : '#2563eb';
        g.addColorStop(0, col + '40'); g.addColorStop(1, col + '05'); return g;
      },
    };
    const ds = [line, area];
    chart = new Chart(canvas, {
      type: 'line', data: { datasets: ds },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false, parsing: false, normalized: true,
        interaction: { mode: 'index', intersect: false, axis: 'x' },
        layout: { padding: { top: 6, right: 6 } },
        scales: {
          x: { type: 'linear', min: 0, max: prof.total / 1000, grid: { color: grid, drawTicks: false }, border: { display: false }, ticks: { color: ink, padding: 6, maxTicksLimit: 8, callback: (v) => `${+v.toFixed(1)} km` } },
          y: {
            reverse: pace, ...(mode === 'ele' ? { suggestedMin: lo - pad, suggestedMax: hi + pad } : pace ? (() => { const st = hi - lo > 300 ? 60 : 30; return { min: Math.floor((lo - pad) / st) * st, max: Math.ceil((hi + pad) / st) * st }; })() : { min: Math.max(0, Math.floor(lo - pad)), max: Math.ceil(hi + pad) }), beginAtZero: false,
            grid: { color: grid, drawTicks: false }, border: { display: false },
            ticks: { color: ink, padding: 6, maxTicksLimit: 6, ...(pace ? { stepSize: 60 } : {}), callback: (v) => (mode === 'ele' ? `${Math.round(v)} m` : mode === 'hr' ? `${Math.round(v)}` : pace ? paceFmt(v) : `${Math.round(v)}`) },
          },
        },
        plugins: {
          legend: { display: false },
          tooltip: { enabled: false },
        },
        onHover: (e, els) => {
          if (!els.length) return;
          const i = els.find((x) => x.datasetIndex === 0)?.index ?? els[0].index, p = S[i];
          tip.classList.remove('hidden');
          tip.innerHTML = `<b>km ${p.km.toFixed(2)}</b> · ${Math.round(p.ele ?? 0)} m · <span style="color:${gradeColor(p.grade)}">●</span> ${p.grade > 0 ? '+' : ''}${p.grade.toFixed(1)} %${p.speed ? ` · ${opts.sport === 'velo' ? (p.speed * 3.6).toFixed(1) + ' km/h' : paceFmt(1000 / p.speed) + '/km'}` : ''}${p.hr ? ` · ❤️ ${p.hr}` : ''}`;
          const x = chart.scales.x.getPixelForValue(p.km);
          tip.style.left = `${Math.min(Math.max(x, 70), canvas.clientWidth - 70)}px`;
          opts.onHover?.(p);
        },
      },
      plugins: [{
        id: 'cursor',
        afterDraw: (c) => {
          const a = c.getActiveElements(); if (!a.length) return;
          const x = a[0].element.x, { top, bottom } = c.chartArea, ctx = c.ctx;
          ctx.save(); ctx.strokeStyle = ink; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(x, top); ctx.lineTo(x, bottom); ctx.stroke(); ctx.restore();
        },
      }],
    });
  };
  canvas.addEventListener('mouseleave', () => { tip.classList.add('hidden'); opts.onHover?.(null); });
  canvas.addEventListener('touchend', () => setTimeout(() => { tip.classList.add('hidden'); opts.onHover?.(null); }, 1500));
  el.querySelectorAll('.prof-tabs .chip').forEach((b) => (b.onclick = () => { el.querySelectorAll('.prof-tabs .chip').forEach((c) => c.classList.toggle('on', c === b)); draw(b.dataset.m); }));
  draw('ele');
  return { destroy: () => chart?.destroy() };
}
