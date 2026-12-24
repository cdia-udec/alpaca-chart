// Gantt: hitos, avance, dependencias, hoy, fases contraídas, ruta crítica e inferencia del tipo.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { plot, lint, resolve } from '../src/index.js';
import { ganttGallery, planProyecto, ampliacionSucursal } from '../examples/specs-gantt.js';
import { clean } from './helpers.js';

const [plan, semanas, sucursal] = ganttGallery.map((g) => g.spec);
const arrows = (svg) => (svg.match(/marker-end=/g) || []).length;
const descOf = (svg) => /<desc[^>]*>([^<]+)</.exec(svg)[1];
const axisLabels = (svg) => [.../<g class="pa-axis pa-axis-x">(.*?)<\/g>/.exec(svg)[1].matchAll(/>([^<]+)<\/text>/g)].map((m) => m[1]);
const gridX = (svg) => [.../<g class="pa-grid">(.*?)<\/g>/.exec(svg)[1].matchAll(/x1="([^"]+)"/g)].map((m) => m[1]);

test('gantt: milestones, progress, dependencies, today and the description', () => {
  const svg = plot(plan);
  assert.equal(arrows(svg), planProyecto.filter((r) => r.depende).length);
  assert.match(svg, />Hoy · 12 mar</);
  const desc = descOf(svg);
  assert.match(desc, /10 tareas en 4 fases/);
  assert.match(desc, /Hitos: Informe de hallazgos \(9 feb\), Puesta en marcha \(15 jun\)/);
  assert.match(desc, /Avance total: \d+%/);
});

test('gantt: the end is inclusive and the duration in days is told; a numeric axis (weeks) has no half steps', () => {
  const svg = plot({ type: 'gantt', locale: 'en', data: [{ task: 'A', start: '2026-03-03', end: '2026-03-05' }] });
  assert.match(svg, /3 days/);
  assert.match(svg, /Mar 3, 2026 – Mar 5, 2026/);
  assert.doesNotMatch(plot(semanas), />2,5</);
});

test('gantt: inferred from two dates per row, with aliases; lint flags backwards tasks and suggests today', () => {
  const data = [{ tarea: 'Diseño', inicio: '2026-01-05', fin: '2026-01-20' }, { tarea: 'Construcción', inicio: '2026-01-21', fin: '2026-02-20' }];
  assert.equal(resolve({ data }).type, 'gantt');
  for (const t of ['timeline', 'roadmap', 'cronograma']) assert.equal(resolve({ type: t, data }).type, 'gantt');
  const rep = lint({ type: 'gantt', data: [{ task: 'A', start: '2026-03-10', end: '2026-03-01' }] });
  assert.ok(rep.warnings.some((w) => w.code === 'gantt-backwards'));
  // La línea de hoy se propone sólo si hoy cae dentro del plan.
  assert.ok(!rep.suggestions.some((w) => w.code === 'gantt-today'));
  assert.ok(lint({ type: 'gantt', data: [{ task: 'A', start: '2001-01-01', end: '2999-01-01' }] }).suggestions.some((w) => w.code === 'gantt-today'));
});

test('gantt collapsed: a folded phase sums up in its header and hides its tasks, in both locales', () => {
  const svg = plot({ ...plan, collapsed: ['Construcción'] });
  assert.ok(clean(svg));
  assert.match(svg, /<g class="pa-gh" data-group="Construcción" data-collapsed="true"/);
  assert.match(svg, /<g class="pa-gh" data-group="Diseño" data-collapsed="false"/);
  assert.equal((svg.match(/class="pa-chev"/g) || []).length, 4);
  for (const t of ['Integración con el ERP', 'Panel de indicadores', 'Pruebas con usuarios']) assert.doesNotMatch(svg, new RegExp(`data-task="${t}"|>${t}<`), t);
  assert.match(svg, /data-task="Prototipo del agente"/);
  assert.match(svg, />· 3</);
  assert.match(svg, /3 tareas · 4%\nClic para expandir/);
  assert.match(svg, /2 tareas · 1 hito · 100%\nClic para contraer/);
  assert.match(descOf(svg), /Fase contraída: Construcción \(3\)/);
  const en = plot({ ...plan, locale: 'en', collapsed: true });
  assert.match(en, /2 tasks · 1 milestone · 100%\nClick to expand/);
  assert.match(descOf(en), /All phases collapsed/);
  assert.doesNotMatch(en, /data-task=/);
});

test('gantt collapsed: dependencies point at the folded phase, never twice', () => {
  assert.equal(arrows(plot({ ...plan, collapsed: ['Construcción'] })), 7);
  assert.equal(arrows(plot({ ...plan, collapsed: ['Diagnóstico', 'Construcción'] })), 5); // Diagnóstico pierde sus dos vínculos internos
  // Todas: Diagnóstico→Diseño, Diseño→Construcción (dos vínculos, una flecha) y Construcción→Cierre.
  assert.equal(arrows(plot({ ...plan, collapsed: true })), 3);
});

test('gantt collapsed: folding moves neither the axis nor the names column', () => {
  for (const width of [720, 390]) for (const spec of [plan, sucursal]) {
    const open = plot({ ...spec, width, collapsed: [] });
    for (const collapsed of [true, ['Diseño'], ['Permisos', 'Apertura']]) {
      const svg = plot({ ...spec, width, collapsed });
      assert.deepEqual(axisLabels(svg), axisLabels(open), `${width}`);
      assert.deepEqual(gridX(svg), gridX(open), `${width}`);
    }
  }
});

test('gantt: collapsible false, or no phases, leaves no controls', () => {
  const svg = plot({ ...plan, collapsible: false, collapsed: ['Cierre'] });
  assert.doesNotMatch(svg, /pa-chev|pa-hit/);
  assert.match(svg, /data-collapsed="true"/);
  const flat = plot({ ...semanas, collapsed: true });
  assert.ok(clean(flat));
  assert.doesNotMatch(flat, /data-group=|pa-chev/);
  assert.equal((flat.match(/data-task=/g) || []).length, 7);
});

test('gantt: critical path (zero slack in working days) and weekends', () => {
  const svg = plot({ ...sucursal, collapsed: [] });
  assert.match(descOf(svg), /Ruta crítica \(11 tareas\): Levantamiento del local → Planos y especificaciones → Permiso municipal → … → Marcha blanca → Apertura al público\./);
  assert.match(svg, />Ruta crítica</);
  assert.equal((svg.match(/url\(#[^)]*-arrow-c\)/g) || []).length, 10);
  assert.match(svg, /class="pa-weekends"/);
  assert.doesNotMatch(plot({ ...sucursal, collapsed: [], weekends: false }), /pa-weekends/);
  assert.doesNotMatch(plot(plan), /pa-weekends|Ruta crítica/); // más de 120 días y sin `critical`
  // Contraída, la fase crítica conserva su flecha crítica hacia la obra.
  assert.match(plot(sucursal), /url\(#[^)]*-arrow-c\)/);
  assert.equal(ampliacionSucursal.filter((r) => r.fase === 'Permisos').length, 4);
});

test('gantt: hours read as hours, years as years, and a missing field is an error', () => {
  const hours = [{ tarea: 'Montaje', inicio: '2026-03-02T08:00', fin: '2026-03-02T10:30' }, { tarea: 'Ensayo', inicio: '2026-03-02T10:30', fin: '2026-03-02T12:00' }];
  const svg = plot({ type: 'gantt', data: hours, today: '2026-03-02T11:15' });
  assert.match(svg, /2 h 30 min/);
  assert.match(svg, />Ahora · 11:15</);
  const years = plot({ type: 'gantt', data: [{ tarea: 'Puerto', inicio: 1920, fin: 1978 }, { tarea: 'Tren', inicio: 1890, fin: 1935 }] });
  assert.ok(axisLabels(years).includes('1920') && !years.includes('1.920'));
  assert.match(years, /58 años/);
  for (const k of ['progress', 'dependsOn', 'milestone']) assert.throws(() => plot({ type: 'gantt', data: hours, [k]: 'zz' }), /"zz"/);
});

test('gantt: a repeated task name links within its phase; unknown names and unreadable dates warn', () => {
  const data = ['Norte', 'Sur'].flatMap((fase, i) => [
    { tarea: 'Obra, etapa 1', inicio: `2026-03-0${2 + i}`, fin: `2026-03-0${6 + i}`, fase },
    { tarea: 'Entrega', inicio: `2026-03-1${i}`, fin: `2026-03-1${3 + i}`, fase, depende: 'Obra, etapa 1' }]);
  assert.equal(arrows(plot({ type: 'gantt', data })), 2);
  const bad = lint({ type: 'gantt', data: [...data, { tarea: 'X', inicio: 'pronto', fin: '2026-03-20', depende: 'Entrga' }] }).warnings;
  assert.match(bad.find((w) => w.code === 'gantt-dependency').fix, /Entrega/);
  assert.ok(bad.some((w) => w.code === 'date-dropped'));
});

test('gantt: reference pills never overlap and a long chain has a critical path', () => {
  const data = [{ tarea: 'A', inicio: '2026-03-02', fin: '2026-03-27' }];
  const svg = plot({ type: 'gantt', data, width: 360, refLines: [{ x: '2026-03-10', label: 'Comité' }, { x: '2026-03-11', label: 'Directorio' }] });
  const ys = [...svg.matchAll(/<rect x="[\d.]+" y="([\d.]+)"[^>]*rx="8.5"/g)].map((m) => +m[1]);
  assert.equal(ys.length, 2);
  assert.ok(Math.abs(ys[0] - ys[1]) >= 17);
  const chain = Array.from({ length: 5000 }, (_, i) => ({ tarea: 't' + i, inicio: '2026-03-02', fin: '2026-03-12', depende: i ? 't' + (i - 1) : null }));
  assert.doesNotThrow(() => plot({ type: 'gantt', data: chain, critical: true }));
});

test('gantt: fechas dd/mm, meses y duración incluyen su último día', () => {
  const tip = (data, o = {}) => /data-tip="([^"]*)"/.exec(plot({ type: 'gantt', data, ...o }))[1];
  assert.match(tip([{ tarea: 'A', inicio: '03/02/2025', fin: '05/02/2025' }]), /3 días/);
  assert.match(tip([{ tarea: 'A', inicio: '2025-03-03', duration: 3 }], { duration: 'duration' }), /5 mar/);
  assert.match(tip([{ tarea: 'A', inicio: '2025-03', fin: '2025-03' }, { tarea: 'B', inicio: '2025-05', fin: '2025-06' }]), /31 mar/);
});

test('gantt xDomain: lo que cae fuera no se dibuja en el borde; años sin separador; días sin hora', () => {
  const data = [['A', '2025-01-01', '2025-01-10'], ['B', '2025-03-01', '2025-03-10'], ['C', '2025-05-01', '2025-05-10']].map(([t, s, e]) => ({ t, s, e }));
  const base = { type: 'gantt', task: 't', start: 's', end: 'e' };
  const svg = plot({ ...base, data, xDomain: ['2025-02-15', '2025-04-01'], today: '2025-05-02' });
  assert.equal([...svg.matchAll(/data-task=/g)].length, 1);
  assert.ok(!svg.includes('Hoy'));
  assert.match(plot({ ...base, data: [{ t: 'A', s: 1950, e: 1970 }, { t: 'B', s: 1960, e: 2000 }], xDomain: [1955, 1990] }), />1960</);
  assert.ok(!plot({ ...base, data: [{ t: 'A', s: '2025-03-03', e: '2025-03-04' }, { t: 'B', s: '2025-03-04', e: '2025-03-06' }] }).includes('00:00'));
});
