// Genera html/ y preguntas/*.md a partir de docs/*.md, preguntas/*.json y videos/DISCLAIMER.md
import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { Marked } from 'marked'; import hljs from 'highlight.js';
import { leerVideos, bloque } from './videos.mjs';
const B = path.dirname(fileURLToPath(import.meta.url)), R = path.dirname(B), OUT = path.join(R, 'html');
fs.mkdirSync(OUT, { recursive: true });
for (const f of fs.readdirSync(OUT)) if (f.endsWith('.html')) fs.unlinkSync(path.join(OUT, f));
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const slug = s => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const GROUPS = [['Empieza aquí', /^00/], ['Dominio 1: SDLC (22%)', /^0[1-4]/], ['Dominio 2: IaC y configuración (17%)', /^0[5-8]/],
  ['Dominio 3: Resiliencia (15%)', /^(09|10|11)/], ['Dominio 4: Monitoreo (15%)', /^1[23]/], ['Dominio 5: Incidentes (14%)', /^1[4-6]/], ['Dominio 6: Seguridad (17%)', /^1[7-9]/]];
const docs = fs.readdirSync(path.join(R, 'docs')).filter(f => f.endsWith('.md')).sort().map(f => {
  const src = fs.readFileSync(path.join(R, 'docs', f), 'utf8');
  const heads = [], seen = {};
  const m = new Marked({ gfm: true }); 
  m.use({ renderer: {
    html(t) { return esc(t.text); },
    heading(t) { let id = slug(t.text) || 's'; if (seen[id] !== undefined) id += '-' + (++seen[id]); else seen[id] = 0;
      const inner = this.parser.parseInline(t.tokens); heads.push({ d: t.depth, id, h: inner.replace(/<[^>]+>/g, '') }); return `<h${t.depth} id="${id}">${inner}</h${t.depth}>\n`; },
    code(t) { const l = (t.lang || '').split(/\s/)[0]; if (l === 'mermaid') return `<div class="dg"><pre class="mermaid">${esc(t.text)}</pre></div>\n`; const h = l && l !== 'text' && hljs.getLanguage(l) ? hljs.highlight(t.text, { language: l }).value : esc(t.text);
      return `<pre><code class="hljs">${h}</code></pre>\n`; },
    link(t) { return `<a href="${esc(t.href)}"${/^https?:/.test(t.href) ? ' target="_blank" rel="noopener"' : ''}>${this.parser.parseInline(t.tokens)}</a>`; }
  } });
  let html = m.parse(src).replace(/<table>/g, '<div class="tw"><table>').replace(/<\/table>/g, '</table></div>');
  const base = f.replace(/\.md$/, '');
  return { base, html, heads, title: (heads.find(h => h.d === 1) || { h: base }).h, words: src.split(/\s+/).length, src };
});
const title = d => d.title;
const videos = leerVideos(R, docs.map(d => d.base)), vids = d => videos.list.filter(v => v.base === d.base);
const conVideo = d => d.html.replace('</h1>\n', '</h1>\n' + vids(d).map((v, i, a) => bloque(v, a.length > 1 ? `Vídeo resumen: ${v.title}` : 'Vídeo resumen')).join('\n'));
const sets = fs.readdirSync(path.join(R, 'preguntas')).filter(f => f.endsWith('.json')).sort().map(f => ({ name: f.replace('.json', ''), qs: JSON.parse(fs.readFileSync(path.join(R, 'preguntas', f), 'utf8')) }));
const isSim = s => s.name.startsWith('simulacro');
const nav = cur => `<nav id="nav"><a class="brand" href="index.html">DOP-C02</a><input id="q" type="search" placeholder="Buscar en todo" aria-label="Buscar"><div id="hits"></div>
${GROUPS.map(([g, re]) => { const ds = docs.filter(d => re.test(d.base)); return ds.length ? `<h4>${g}</h4>` + ds.map(d => `<a href="${d.base}.html"${d.base === cur ? ' class="on" aria-current="page"' : ''}>${title(d)}</a>`).join('') : ''; }).join('')}
<h4>Vídeos</h4><a href="videos.html"${cur === 'videos' ? ' class="on" aria-current="page"' : ''}>Vídeos por capítulo</a>
<h4>Preguntas</h4><a href="practica.html"${cur === 'practica' ? ' class="on"' : ''}>Práctica por dominio</a>${sets.filter(isSim).map(s => `<a href="${s.name}.html"${cur === s.name ? ' class="on"' : ''}>${s.name.replace('-', ' ').replace(/^s/, 'S')}</a>`).join('')}</nav>`;
const page = (cur, t, body, toc = '', extra = '') => `<!doctype html><html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${t} | DOP-C02</title><link rel="stylesheet" href="assets/style.css"></head><body><button id="menu" aria-label="Abrir menú">Menú</button>${nav(cur)}<main>${body}</main>${toc}<script src="assets/search.js"></script><script src="assets/app.js"></script>${extra}</body></html>`;
docs.forEach((d, i) => {
  const toc = `<aside><h4>En este capítulo</h4>${d.heads.filter(h => h.d === 2 || h.d === 3).map(h => `<a class="d${h.d}" href="#${h.id}">${h.h}</a>`).join('')}</aside>`;
  const p = docs[i - 1], n = docs[i + 1];
  fs.writeFileSync(path.join(OUT, d.base + '.html'), page(d.base, title(d), `<article>${conVideo(d)}</article><label class="done"><input type="checkbox" data-done="${d.base}"> Capítulo estudiado</label><div class="pn">${p ? `<a href="${p.base}.html">Anterior: ${title(p)}</a>` : '<span></span>'}${n ? `<a href="${n.base}.html">Siguiente: ${title(n)}</a>` : ''}</div>`, toc, d.html.includes('class="mermaid"') ? '<script src="assets/mermaid.min.js"></script><script src="assets/diagramas.js"></script>' : ''));
});
const segs = videos.list.reduce((a, v) => a + v.secs, 0), durTotal = `${Math.floor(segs / 3600)} h ${Math.round(segs % 3600 / 60)} min`;
fs.writeFileSync(path.join(OUT, 'videos.html'), page('videos', 'Vídeos por capítulo', `<article><h1>Vídeos por capítulo</h1><p>${videos.list.length} vídeos, ${durTotal} en total. <span id="seen"></span></p>${videos.intro}${GROUPS.map(([g, re]) => { const vs = videos.list.filter(v => re.test(v.base)); return vs.length ? `<h2>${g}</h2>` + vs.map(v => bloque(v, v.title, ` <a href="${v.base}.html">Ir al capítulo</a>`)).join('\n') : ''; }).join('')}<h2>Qué se ha revisado</h2>${videos.review}<h2>Defectos generales</h2>${videos.general}</article>`));
const total = sets.reduce((a, s) => a + s.qs.length, 0);
fs.writeFileSync(path.join(OUT, 'index.html'), page('index', 'Inicio', `<article><h1>AWS Certified DevOps Engineer - Professional</h1><p>Material de estudio para DOP-C02: ${docs.length} capítulos y ${total} preguntas originales con explicación.</p>${GROUPS.map(([g, re]) => { const ds = docs.filter(d => re.test(d.base)); return ds.length ? `<h2>${g}</h2><ul class="cards">` + ds.map(d => `<li><a href="${d.base}.html" data-ch="${d.base}">${title(d)}</a><span>${Math.max(1, Math.round(d.words / 200))} min de lectura</span></li>`).join('') + '</ul>' : ''; }).join('')}<h2>Vídeos</h2><ul class="cards"><li><a href="videos.html">Vídeos por capítulo</a><span>${videos.list.length} vídeos, ${durTotal}</span></li></ul><h2>Preguntas</h2><ul class="cards"><li><a href="practica.html">Práctica por dominio</a><span>${sets.filter(s => !isSim(s)).reduce((a, s) => a + s.qs.length, 0)} preguntas</span></li>${sets.filter(isSim).map(s => `<li><a href="${s.name}.html">${s.name.replace('-', ' ')}</a><span>${s.qs.length} preguntas, 180 min</span></li>`).join('')}</ul></article>`));
const quiz = (name, t, qs, exam) => fs.writeFileSync(path.join(OUT, name + '.html'), page(name, t, `<article><h1>${t}</h1><div id="quiz"></div></article>`, '', `<script>window.QUIZ=${JSON.stringify({ name, exam, qs }).replace(/</g, '\\u003c')}</script><script src="assets/quiz.js"></script>`));
quiz('practica', 'Práctica por dominio', sets.filter(s => !isSim(s)).flatMap(s => s.qs), false);
sets.filter(isSim).forEach(s => quiz(s.name, s.name.replace('-', ' ').replace(/^s/, 'S'), s.qs, true));
// Markdown: preguntas y respuestas en archivos separados
for (const s of sets) {
  const T = isSim(s) ? s.name : 'Preguntas ' + s.name.toUpperCase();
  fs.writeFileSync(path.join(R, 'preguntas', s.name + '.md'), `# ${T}\n\nRespuestas en \`${s.name}-respuestas.md\`.\n\n` + s.qs.map(q => `## ${q.id} (Dominio ${q.domain}, task ${q.task})\n\n${q.question}\n\n${Object.entries(q.options).map(([k, v]) => `- **${k}.** ${v}`).join('\n')}\n`).join('\n'));
  fs.writeFileSync(path.join(R, 'preguntas', s.name + '-respuestas.md'), `# ${T}: respuestas\n\n` + s.qs.map(q => `## ${q.id}: ${q.answer.join(', ')}\n\n${q.explanation}\n\n${Object.entries(q.why_not).map(([k, v]) => `- **${k}:** ${v}`).join('\n')}\n\n${(q.refs || []).map(r => `<${r}>`).join('  \n')}\n`).join('\n'));
}
// Índice de búsqueda por sección
const idx = [];
const soloTexto = h => h.replace(/<pre class="mermaid">([\s\S]*?)<\/pre>/g, (_, c) => [...c.matchAll(/&quot;(.*?)&quot;/g)].map(m => m[1].replace(/&lt;.*?&gt;/g, ' ')).join('. '));
for (const d of docs) { const parts = soloTexto(d.html).split(/(?=<h[1-4] id=)/); for (const p of parts) { const m = p.match(/^<h[1-4] id="([^"]+)">(.*?)<\/h/s); if (m) idx.push([d.base, m[1], title(d), m[2].replace(/<[^>]+>/g, ''), p.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')]); } }
fs.mkdirSync(path.join(OUT, 'assets'), { recursive: true });
fs.writeFileSync(path.join(OUT, 'assets/search.js'), 'window.IDX=' + JSON.stringify(idx).replace(/</g, '\\u003c'));
for (const f of ['style.css', 'app.js', 'quiz.js', 'diagramas.js']) fs.copyFileSync(path.join(B, 'assets', f), path.join(OUT, 'assets', f));
fs.cpSync(path.join(B, 'assets/posters'), path.join(OUT, 'assets/posters'), { recursive: true });
fs.copyFileSync(path.join(B, 'node_modules/mermaid/dist/mermaid.min.js'), path.join(OUT, 'assets/mermaid.min.js'));
console.log(`${docs.length} capítulos, ${docs.reduce((a, d) => a + d.words, 0)} palabras, ${videos.list.length} vídeos, ${total} preguntas`);
