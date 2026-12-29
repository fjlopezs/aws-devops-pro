# AWS Certified DevOps Engineer - Professional (DOP-C02)

Material de estudio en español, con preguntas originales en inglés y explicaciones en español.
Contrastado con documentación oficial el 2026-12-26.

- Leer en línea: <https://fjlopezs.github.io/aws-devops-pro/>
- Leer en HTML: abrir `html/index.html` en el navegador. No necesita servidor.
- Leer en Markdown: `docs/`, en orden numérico. Empezar por `00a` y `00b`.
- Vídeos por capítulo: `videos/`. Generados con IA; leer antes [`videos/DISCLAIMER.md`](videos/DISCLAIMER.md), con los errores conocidos.
- Preguntas en Markdown: `preguntas/*.md`, con las respuestas en `*-respuestas.md`.

## Fuentes de verdad

- `docs/*.md`: capítulos.
- `preguntas/*.json`: bancos de preguntas.
- `videos/DISCLAIMER.md`: lista de vídeos y sus problemas conocidos. La web los muestra en cada capítulo.

`html/` y `preguntas/*.md` se generan a partir de ellos. No editarlos a mano.

    cd _build && npm install && npm run build   # regenerar
    python3 _build/validar.py                   # validar preguntas

Los diagramas son bloques `mermaid` dentro de `docs/*.md`. El sitio incluye la librería, así que funcionan sin conexión.

El progreso y los resultados se guardan en el navegador (localStorage).

Los datos marcados "(sin verificar)" no se pudieron confirmar en la documentación.
Los ejemplos de código no se han desplegado en AWS.
