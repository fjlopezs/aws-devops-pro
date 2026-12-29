const $=s=>document.querySelector(s),norm=s=>s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const store={get(k,d){try{return JSON.parse(localStorage.getItem('dop:'+k))??d}catch{return d}},set(k,v){try{localStorage.setItem('dop:'+k,JSON.stringify(v))}catch{}}};
$('#menu').onclick=()=>$('#nav').classList.toggle('open');
const done=store.get('done',{}),paint=()=>document.querySelectorAll('nav a').forEach(a=>a.classList.toggle('ok',!!done[(a.getAttribute('href')||'').replace('.html','')]));
document.querySelectorAll('[data-done]').forEach(c=>{c.checked=!!done[c.dataset.done];c.onchange=()=>{done[c.dataset.done]=c.checked;store.set('done',done);paint()}});paint();
let T;$('#q').oninput=e=>{clearTimeout(T);T=setTimeout(()=>{const ws=norm(e.target.value).split(/\s+/).filter(w=>w.length>1),box=$('#hits');box.replaceChildren();if(!ws.length)return;
IDX.map(r=>{r.n??=norm(r[4]);r.h??=norm(r[3]);if(!ws.every(w=>r.n.includes(w)))return null;return{r,s:ws.reduce((a,w)=>a+(r.h.includes(w)?20:0)+Math.min(r.n.split(w).length,8),0)}}).filter(Boolean).sort((a,b)=>b.s-a.s).slice(0,25).forEach(({r})=>{const a=document.createElement('a');a.href=r[0]+'.html#'+r[1];a.textContent=r[3];const s=document.createElement('small');s.textContent=r[2];a.append(s);a.onclick=()=>$('#nav').classList.remove('open');box.append(a)});
if(!box.children.length)box.textContent='Sin resultados'},150)};
$('nav a.on')?.scrollIntoView({block:'nearest'});

const seen=store.get('seen',{}),vids=[...document.querySelectorAll('.vid')],paintSeen=()=>{vids.forEach(d=>d.classList.toggle('ok',!!seen[d.dataset.vid]));if($('#seen'))$('#seen').textContent='Vistos: '+vids.filter(d=>seen[d.dataset.vid]).length+' de '+vids.length+'.'};
vids.forEach(d=>{const v=d.querySelector('video'),c=d.querySelector('[data-seen]'),mark=x=>{seen[d.dataset.vid]=c.checked=x;store.set('seen',seen);paintSeen()};
c.checked=!!seen[d.dataset.vid];c.onchange=()=>mark(c.checked);v.onended=()=>mark(true);
v.onplay=()=>vids.forEach(o=>{if(o!==d)o.querySelector('video').pause()});d.ontoggle=()=>{if(!d.open)v.pause()};
d.querySelectorAll('[data-t]').forEach(b=>b.onclick=()=>{const go=()=>{v.currentTime=+b.dataset.t};if(v.readyState)go();else v.addEventListener('loadedmetadata',go,{once:true});v.play().catch(()=>{});v.scrollIntoView({block:'nearest'})})});paintSeen();
