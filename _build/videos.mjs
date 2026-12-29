// Lee videos/DISCLAIMER.md: es la única fuente de la lista de vídeos y de sus problemas conocidos
import fs from 'node:fs'; import path from 'node:path';
import { Marked } from 'marked';
const m = new Marked({ gfm: true });
const cells = l => l.trim().replace(/^\||\|$/g, '').split(/\s\|\s/).map(c => c.trim());
const esc = s => s.replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const secs = t => t.split(':').reduce((a, n) => a * 60 + +n, 0);
export function leerVideos(R, bases) {
  const src = fs.readFileSync(path.join(R, 'videos/DISCLAIMER.md'), 'utf8');
  const sec = re => { const p = src.split(/^(?=#{1,3} )/m).find(p => re.test(p)); if (!p) throw new Error(`DISCLAIMER.md: falta la sección ${re}`); return p; };
  const rows = p => p.split('\n').filter(l => l.startsWith('|')).slice(2).map(cells);
  const list = rows(sec(/^## Vídeos/)).map(([ch, link, dur, n]) => {
    const [, title, file] = link.match(/^\[(.+)\]\((.+)\)$/), base = bases.find(b => b.startsWith(ch + '-'));
    if (!base) throw new Error(`Vídeo sin capítulo: ${title}`);
    if (!fs.existsSync(path.join(R, 'videos', file))) throw new Error(`Falta videos/${file}`);
    return { base, title, file, id: file.replace(/\.mp4$/, ''), dur, secs: secs(dur), n: n === 'Ninguno' ? 0 : +n, errors: [], notes: [] };
  });
  // La primera columna abrevia el título: "Pruebas" es "Pruebas en CI/CD"
  const find = s => { const r = list.filter(v => v.title === s || v.title.startsWith(s + ' ') || v.title.startsWith(s + ',')); if (r.length !== 1) throw new Error(`Problema sin vídeo único: ${s}`); return r[0]; };
  for (const [v, t, says, right] of rows(sec(/^### Errores/))) find(v).errors.push({ t, says, right });
  for (const [v, t, text] of rows(sec(/^### Simplificaciones/))) find(v).notes.push({ t, text });
  for (const v of list) {
    const all = [...v.errors, ...v.notes];
    if (all.length !== v.n) throw new Error(`${v.title}: la tabla dice ${v.n} problemas y hay ${all.length}`);
    for (const x of all) for (const t of x.t.match(/\d+:\d\d/g) || [x.t]) if (!(secs(t) < v.secs)) throw new Error(`${v.title}: minuto no válido ${t}`);
  }
  const md = re => m.parse(sec(re).replace(/^#+ .*\n/, ''));
  return { list, intro: md(/^# /), review: md(/^## Qué se ha revisado/), general: md(/^### Defectos generales/) };
}
const inl = s => m.parseInline(s);
const times = t => t.replace(/\d+:\d\d/g, x => `<button type="button" data-t="${secs(x)}" aria-label="Ir al minuto ${x}">${x}</button>`);
// Dos rutas: videos/ en GitHub Pages y ../videos/ al abrir html/ en local
export const bloque = (v, label, link = '') => `<details class="vid" data-vid="${v.id}"><summary><span>${label}</span><small>${v.dur}</small></summary>
<video controls preload="none" playsinline poster="assets/posters/${v.id}.jpg" aria-label="${esc(v.title)}"><source src="videos/${v.file}" type="video/mp4"><source src="../videos/${v.file}" type="video/mp4"></video>
<p class="meta">Generado con IA. Si no coincide con el capítulo, vale el capítulo.${link} <label><input type="checkbox" data-seen="${v.id}"> Visto</label></p>
${v.errors.length ? `<h4>Errores del vídeo</h4><ul>${v.errors.map(e => `<li><span class="t">${times(e.t)}</span><div><p><b>Dice:</b> ${inl(e.says)}.</p><p><b>Correcto:</b> ${inl(e.right)}.</p></div></li>`).join('')}</ul>` : ''}${v.notes.length ? `<h4>Le falta contexto</h4><ul>${v.notes.map(e => `<li><span class="t">${times(e.t)}</span><div><p>${inl(e.text)}.</p></div></li>`).join('')}</ul>` : ''}${v.n ? '' : '<p class="meta">Sin errores conocidos.</p>'}</details>`;
