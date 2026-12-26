"""Lista pares de preguntas con vocabulario muy parecido (enunciado + respuesta correcta)."""
import glob, itertools, json, os, re
os.chdir(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..'))
W = {}
for f in glob.glob('preguntas/*.json'):
    for q in json.load(open(f, encoding='utf-8')):
        W[q['id']] = set(re.findall(r'[a-z0-9]{4,}', (q['question'] + ' ' + ' '.join(q['options'][a] for a in q['answer'])).lower()))
for s, a, b in sorted(((len(W[a] & W[b]) / len(W[a] | W[b]), a, b) for a, b in itertools.combinations(sorted(W), 2)), reverse=True):
    if s < 0.42: break
    print(f'{s:.2f} {a} {b}')
