"""Valida los bancos de preguntas: esquema, coherencia y reparto de respuestas."""
import collections, glob, json, os, sys
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
bad, ids, stems = 0, set(), {}
for f in sorted(glob.glob('preguntas/*.json')):
    qs = json.load(open(f, encoding='utf-8')); letters = collections.Counter(); doms = collections.Counter(); longest = singles = 0
    for q in qs:
        e = []
        o, a = q.get('options', {}), q.get('answer', [])
        if q.get('id') in ids: e.append('id duplicado')
        ids.add(q.get('id'))
        if not a or not set(a) <= set(o): e.append('answer')
        if set(q.get('why_not', {})) != set(o) - set(a): e.append('why_not')
        if q.get('type') == 'single' and (len(a) != 1 or len(o) != 4): e.append('single')
        if q.get('type') == 'multiple' and (len(a) not in (2, 3) or len(o) not in (5, 6) or 'choose' not in q['question'].lower()): e.append('multiple')
        if q.get('type') not in ('single', 'multiple'): e.append('type')
        if not str(q.get('task', '')).startswith(str(q.get('domain'))): e.append('task')
        if not q.get('explanation') or not q.get('refs'): e.append('explanation/refs')
        s = q.get('question', '')
        if s in stems: e.append('enunciado repetido con ' + stems[s])
        stems[s] = q.get('id')
        if e: bad += 1; print(f, q.get('id'), e)
        letters.update(a); doms[q.get('domain')] += 1
        if q.get('type') == 'single' and a and a[0] in o: singles += 1; longest += len(o[a[0]]) == max(map(len, o.values()))
    print(f, len(qs), 'dominios', dict(sorted(doms.items())), 'letras', dict(sorted(letters.items())), f'correcta=mas larga {longest}/{singles}')
sys.exit(bool(bad))
