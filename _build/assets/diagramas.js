// Dibuja los bloques mermaid con la paleta del sitio y los repinta al cambiar entre claro y oscuro
(() => {
  const mq = matchMedia('(prefers-color-scheme:dark)'), els = [...document.querySelectorAll('pre.mermaid')], src = els.map(e => e.textContent);
  const OSC = { '#fde8d0': '#4a3015', '#9a4a00': '#f0a35c', '#d9efe0': '#1d3d2a', '#1c6b3c': '#72c794', '#f8dada': '#4a2222', '#a82a2a': '#f08a8a', '#dbe8f6': '#1f3850', '#2b5f94': '#8ab8e6', '#1d2329': '#eef1f3' };
  const claro = { background: '#f6f7f4', primaryColor: '#ffffff', primaryTextColor: '#1d2329', primaryBorderColor: '#7b8790', lineColor: '#5b6670', secondaryColor: '#f0f1ee', tertiaryColor: '#e9ece8', clusterBkg: '#e9ece8', clusterBorder: '#c3c9cb', titleColor: '#1d2329', edgeLabelBackground: '#f6f7f4', noteBkgColor: '#fde8d0', noteBorderColor: '#9a4a00', noteTextColor: '#1d2329' };
  const oscuro = { darkMode: true, background: '#1a2025', primaryColor: '#2a323a', primaryTextColor: '#eef1f3', primaryBorderColor: '#7f8c97', lineColor: '#a4afb8', secondaryColor: '#232a30', tertiaryColor: '#20272d', clusterBkg: '#20272d', clusterBorder: '#46515b', titleColor: '#eef1f3', edgeLabelBackground: '#1a2025', noteBkgColor: '#4a3015', noteBorderColor: '#f0a35c', noteTextColor: '#eef1f3' };
  // Si sobra poco ancho se reduce hasta un 15%; si sobra más, el recuadro se desplaza para no perder legibilidad
  const ajustar = e => {
    const s = e.firstElementChild, w = s.viewBox.baseVal.width, h = s.viewBox.baseVal.height, libre = e.parentElement.clientWidth - 32, k = Math.min(1, Math.max(.85, libre / w));
    // Títulos de los recuadros a la izquierda y con halo, para que no los tapen las flechas
    for (const c of s.querySelectorAll('.cluster')) {
      const r = c.querySelector('rect'), t = c.querySelector('text.cluster-label'); if (!r || !t) continue;
      t.setAttribute('x', +r.getAttribute('x') + 10); t.style.cssText += `;text-anchor:start;paint-order:stroke;stroke:${(mq.matches ? oscuro : claro).clusterBkg};stroke-width:6px;stroke-linejoin:round`;
      c.parentNode.parentNode.append(t); // por encima de las flechas
    }
    s.setAttribute('width', Math.floor(w * k)); s.setAttribute('height', Math.ceil(h * k));
  };
  const pintar = async () => {
    const d = mq.matches;
    mermaid.initialize({ startOnLoad: false, theme: 'base', fontFamily: 'system-ui, sans-serif', themeVariables: { fontSize: '14px', ...(d ? oscuro : claro) },
      flowchart: { useMaxWidth: false, nodeSpacing: 28, rankSpacing: 38, padding: 10, wrappingWidth: 300 }, sequence: { useMaxWidth: false, actorMargin: 30, width: 150 } });
    for (const [i, e] of els.entries()) {
      try { const { svg } = await mermaid.render('dg' + i, d ? src[i].replace(/#[0-9a-f]{6}/g, c => OSC[c] || c) : src[i]); e.innerHTML = svg; e.classList.add('listo'); ajustar(e); }
      catch (err) { console.error('Diagrama ' + i + ': ' + err.message); }
    }
    document.documentElement.dataset.diagramas = 'listos';
    if (location.hash) document.getElementById(decodeURIComponent(location.hash.slice(1)))?.scrollIntoView();
  };
  pintar(); mq.addEventListener('change', pintar);
})();
