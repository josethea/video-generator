# mytake·ai

De tu narración a un video de YouTube listo para subir (16:9 · 1080p · 30 fps · MP4).

1. **Subes tu audio** (mp3, wav, m4a…) y, si quieres, una pista de música.
2. **Whisper** (whisper.cpp, local) lo transcribe con marcas de tiempo por palabra.
3. **Claude o Codex** dividen el guion en escenas y proponen palabras clave de stock. Usan
   la sesión de tu CLI (`claude` / `codex`), sin API key. Si fallan, se divide por frases y pausas.
4. **Pexels + Pixabay** aportan imágenes y videos para cada escena.
5. **Editor por escenas**:
   - vista previa en vivo (Remotion Player) y timeline con forma de onda;
   - dividir, unir y arrastrar cortes, que se ajustan a la palabra más cercana;
   - cambiar el recurso: buscar en stock o subir uno propio;
   - movimiento (zoom y paneo), transiciones y texto destacado;
   - subtítulos (karaoke, palabra a palabra o clásico; fuente, colores y posición) y corrección de palabras;
   - marca del canal (logo, color y fuente) y música con ducking automático.
6. **Exportar**: render con Remotion a MP4 H.264 + AAC.

## Requisitos

```bash
brew install ffmpeg whisper-cpp
mkdir -p models && curl -L -o models/ggml-medium.bin \
  https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-medium.bin
# Silero VAD (~1 MB): detecta los silencios para cortar las escenas en las pausas
curl -L -o models/ggml-silero-v5.1.2.bin \
  https://huggingface.co/ggml-org/whisper-vad/resolve/main/ggml-silero-v5.1.2.bin
npm install
cp .env.example .env.local   # añade PEXELS_API_KEY y PIXABAY_API_KEY
```

- Claude Code (`claude`) y/o Codex (`codex`) instalados y con sesión iniciada.
- Claves gratuitas: https://www.pexels.com/api/ y https://pixabay.com/api/docs/

## Uso

```bash
npm run dev    # http://localhost:3000
```

La página de inicio muestra qué herramientas faltan. Los proyectos se guardan en `data/projects/<id>/`.

## Estructura

| Ruta | Qué hace |
| --- | --- |
| `lib/pipeline.ts` | transcribir → escenas → stock, con estado por paso |
| `lib/whisper.ts` | ffmpeg → wav 16 kHz → `whisper-cli -ml 1 -sow -oj` → palabras |
| `lib/scenes-ai.ts` | `claude -p` / `codex exec` + validación zod |
| `lib/stock.ts` | búsqueda y descarga en Pexels/Pixabay |
| `lib/scenes.ts` | dividir, unir, ajustar cortes a palabras y respaldo sin IA |
| `remotion/` | composición del video (escenas, subtítulos, logo, música con ducking) |
| `scripts/render.mjs` | render a MP4 en un proceso aparte |
| `components/editor/` | interfaz del editor |

## Límites de las APIs de stock

`lib/ratelimit.ts` mantiene cada API por debajo de su límite oficial. El registro de peticiones se guarda en `data/ratelimit.json` y sobrevive a reinicios.

| | Límite oficial | Tope de mytake | Además |
| --- | --- | --- | --- |
| Pexels | 200/hora, 20.000–25.000/mes | 180/hora; se detiene si quedan menos de 100 en el mes | lee `X-Ratelimit-*` (cuota mensual) |
| Pixabay | 100 por 60 s | 90/min y ≥700 ms entre peticiones | respeta `X-RateLimit-Remaining/Reset` |

- **Respuesta 429:** se espera lo que pide el proveedor y se reintenta una sola vez.
- **Caché:** los resultados se guardan 24 h en `data/cache/stock/` (Pixabay lo exige), así que repetir una búsqueda no gasta cupo.
- **Pipeline:**
  - hace como máximo 3 búsquedas por escena y se detiene en la primera con resultados;
  - si un proveedor se queda sin cupo, sigue con el otro;
  - si se quedan sin cupo los dos, espera y lo indica en pantalla.

### Más cupo para varios videos en paralelo

Con varios videos a la vez, el cupo gratuito se gasta antes:
- Pexels: 200 búsquedas por hora y 20 000 al mes.
- Pixabay: 100 búsquedas por minuto.

La vía correcta es pedir el aumento, que es gratis:
- **Pexels** quita los límites a las apps que cumplen sus términos; escríbeles desde [pexels.com/api](https://www.pexels.com/api/).
- **Pixabay** sube el límite a integraciones con caché, como esta; pídelo en [pixabay.com/api/docs](https://pixabay.com/api/docs/).

La app no rota varias API keys para esquivar el límite, porque Pexels corta el acceso a quien intenta saltárselo. Lo que sí hace:
- Guarda las búsquedas en caché 24 h, compartida entre videos, así que dos videos con la misma búsqueda gastan cupo una sola vez.
- Si una fuente se queda sin cupo, pasa a Openverse o Wikimedia.

## La IA elige la fuente de cada escena

No hay orden de fuentes que configurar. Al dividir el guion, Claude o Codex deciden para cada escena de dónde sale su imagen o video, entre las fuentes **disponibles** (las que no tienen API key no se ofrecen):

- **Google Imágenes (manual):** personajes concretos, hechos históricos o de actualidad, marcas, obras. La escena queda marcada en el editor con la búsqueda preparada; pegas la imagen. Mientras tanto se rellenan sugerencias de Wikimedia (y Brave, si hay clave).
- **Wikimedia Commons:** lugares, monumentos, mapas, banderas, documentos, archivo histórico.
- **Openverse:** fotos con licencia libre de temas concretos sin una persona concreta.
- **Pexels / Pixabay:** recursos genéricos (ambiente, acciones, emociones), en video si hay movimiento; se alternan para variar.
- **Brave:** búsqueda web de temas concretos, si configuras `BRAVE_API_KEY`.

Todas las búsquedas (`keywords` y `query`) se escriben en inglés, también la de Google. Cada escena guarda la fuente elegida, una búsqueda específica con nombres propios (`query`) y el motivo («Personaje: Pablo Escobar»), visibles en el editor.

- **Respaldo:** si la fuente elegida no encuentra nada o no tiene cupo, la escena prueba fuentes parecidas (Pexels ↔ Pixabay, Wikimedia → Openverse → Brave…). Como mucho 3 búsquedas por escena.
- **Sin IA:** se decide por reglas con los textos destacados (personaje, fecha o cita → Google; lugar → Wikimedia; el resto → Pexels/Pixabay).

- **Sin IA y en inglés:** las búsquedas se arman solo con nombres propios; las palabras clave genéricas salen del transcript y pueden quedar en su idioma.

### Completar las escenas de Google en lote

Arriba del editor, junto a «N escenas esperan imagen de Google», hay dos botones:

- **⬇ Búsquedas JSON** descarga `[{ "sceneId": 10, "searchTerm": "..." }, ...]`. Contiene solo las escenas pendientes, y `sceneId` es el número de escena que ves en la lista.
- **⬆ Importar ZIP** sube un ZIP con una imagen por escena, nombrada con su número: `10.jpg`, `5.png`, `12.webp`… También valen `010.jpg`, `scene_10.jpg`, `escena-10.png` o el id interno (`s_xxxx.jpg`), y las carpetas dentro del ZIP.
  - Se aceptan JPG, PNG, WebP, GIF y AVIF; el formato se comprueba por el contenido, no por la extensión.
  - Cada imagen se asigna a su escena con el encuadre de Google, y la escena deja de estar pendiente.
  - Lo que no encaja se lista al lado: una escena que no existe, un archivo que no es imagen o un duplicado.
  - Los números se leen con el orden actual de escenas. Si divides o unes escenas después de exportar, vuelve a exportar.

### Encuadre de las imágenes de Google

Las imágenes de una escena de Google Imágenes se muestran con **Blurred Background Fill + Framed Image Overlay**: la misma imagen, ampliada y desenfocada, rellena el 16:9 y encima va la imagen completa, sin recortar, con marco blanco y sombra. En el inspector («Encuadre de la imagen») puedes forzar pantalla completa o el encuadre enmarcado en cualquier escena con imagen.

### Modelo y effort de la IA

Donde se usa la IA (crear video, regenerar escenas, reintentar, sugerir el tipo de canal) eliges motor, modelo y effort. Claude ofrece Fable, Opus, Sonnet y Haiku, con effort de bajo a máximo (`claude --model --effort`). Codex lista los modelos de tu cuenta (`~/.codex/models_cache.json`) y sus niveles (`codex exec -m … -c model_reasoning_effort=…`). «Predeterminado» usa el de tu sesión. Si el motor elegido falla, se prueba el otro con su configuración por defecto. La última elección se recuerda.

La IA también decide dónde cortar las escenas: cambia de escena cuando cambia la idea visual, siguiendo el ritmo del voiceover (no hay un «ritmo» fijo que elegir).

## Imágenes de Google Imágenes

Google cerró su API de búsqueda de imágenes a clientes nuevos y se apaga el 1 de enero de 2027. Raspar Google va contra sus términos. Por eso la búsqueda se hace en tu navegador:

1. En el panel **Escena**, pulsa *Abrir Google Imágenes*. Se abre con las palabras clave y el filtro de licencias Creative Commons.
2. Trae la imagen a la escena de una de estas formas:
   - pega su dirección (sirven los enlaces `google.com/imgres?imgurl=…`);
   - arrástrala sobre la vista previa;
   - cópiala y pulsa ⌘V.
3. El servidor la descarga al proyecto. Bloquea redes privadas, limita a 40 MB y sigue como máximo 5 redirecciones.

Algunos sitios (p. ej. Wikimedia) rechazan las descargas automáticas. En ese caso, descarga la imagen y arrástrala.

## Música de fondo

Puedes elegir varias pistas al crear el video, o en la pestaña «Música» del editor, y ordenarlas con ↑ ↓:
- **Varias pistas:** suenan en ese orden y la lista se repite hasta el final (1 → 2 → 3 → 1 → 2 …).
- **Una sola pista:** se repite en bucle.

En cada cambio de pista hay un fundido corto, y el volumen baja solo mientras hablas (ducking).

## Varios videos a la vez

Al pulsar «Crear video» vuelves al inicio y el video se arma en segundo plano, así que puedes crear el siguiente enseguida. En el inicio, «En progreso» muestra cada video que se está creando («Paso 2 de 3 · Creando escenas», con el detalle) y cada render («Renderizando 47 %», «En cola para render»). Cuando algo termina aparece un aviso, y la tarjeta muestra «MP4 listo» con el botón para descargar, ya nombrado como el proyecto.

- **Turnos:** para que la CPU no se reparta entre todos y vaya todo más lento:
  - Whisper transcribe un video a la vez;
  - la IA divide escenas de hasta dos videos a la vez;
  - Remotion renderiza un video a la vez, con un lock en `data/.render-lock`.
  - El resto espera con el mensaje «En cola…».
- **Velocidad de render:** se usan la GPU del Mac (Chrome con `gl: angle`), un proceso por núcleo y el codificador H.264 por hardware (VideoToolbox, 8 Mbps). En un video de 60 s pasó de 66 s a 24 s. Se ajusta con `MYTAKE_RENDER_CONCURRENCY`, `MYTAKE_RENDER_BITRATE` y `MYTAKE_RENDER_GL` en `.env.local`.
- **Render:** corre en su propio proceso, así que sigue aunque cierres el editor o se reinicie el servidor.
- **Reinicio del servidor:** si se reinicia a mitad de una creación, el video continúa solo desde donde iba en cuanto abres el inicio.
- **Borrar:** borrar un video en cola o en progreso lo detiene y libera su turno.

## Borrar proyectos

Borrar un proyecto hace lo siguiente:
- detiene su pipeline (Whisper, Claude o Codex) y su render si están en marcha;
- elimina su carpeta `data/projects/<id>/` y el MP4 temporal del render, si quedó alguno;
- informa del espacio liberado.

Ningún proceso puede volver a crear la carpeta de un proyecto borrado.

## Licencias

- **Remotion** es gratis para personas y empresas de hasta 3 empleados; por encima hace falta licencia (remotion.dev/license).
- **Pexels y Pixabay** permiten uso comercial sin atribución obligatoria.
- **Música:** usa pistas libres de derechos.

## Canales y presets

Cada canal tiene un tipo (documentales, historia, noticias, deportes, vehículos, famosos…) y un preset con transiciones, movimientos de cámara, rótulos (tipos y cantidad), letras (subtítulos), paleta, plantilla, estilo visual (grade, viñeta, letterbox, grano) y notas de estilo para la IA. Al crear un canal, Claude o Codex sugieren el tipo a partir del nombre y la descripción; al elegirlo se carga su preset, que puedes ajustar. Los videos creados dentro del canal guardan una copia del preset (cambiar el canal después no altera los videos ya hechos). Los canales viven en `data/channels/`. Borrar un canal no borra sus videos: quedan "sin canal".

## Textos destacados

En el mismo paso en que la IA divide las escenas detecta los textos destacados que se dicen en la narración: Titular, Ficha de persona, Lugar (con bandera), Cifra (contador animado), Fecha, Línea temporal, Comparación, Lista, Cita y Frase. Cada uno aparece cuando se menciona, dura lo necesario para leerlo (2,5–6 s) sin salirse de su escena ni solaparse con otro. El canal decide qué tipos se permiten y cuántos. Sin IA se detectan solo años y cifras. En el editor (pestaña Escena) puedes añadirlos, editarlos, moverlos o borrarlos, y en la pestaña Estilo cambiar plantilla, paleta y look.

## Búsqueda web automática y pegado de imágenes

Además de Pexels y Pixabay, la IA puede usar tres buscadores de imágenes con **API oficial**. Cada escena recibe la primera imagen (la más relevante según el buscador) y guarda 4 más como alternativas:

- **Openverse**: imágenes con licencia libre (Creative Commons, dominio público) de Flickr, museos, Wikimedia… Sin API key. Límite anónimo: 100/min y 1.000/día (usamos 40/min y paramos al quedar 50 del día).
- **Wikimedia Commons**: personajes, lugares e historia. Sin API key; peticiones en serie, 100/min como máximo.
- **Brave (web)**: resultados de toda la web por relevancia, lo más parecido a una búsqueda de Google. Requiere `BRAVE_API_KEY` con la opción `image_search` en tu plan. Revisa la licencia de cada imagen.

Se guarda autor y licencia en el crédito de cada imagen. Las imágenes alojadas en **dominios bloqueados** (Getty, Shutterstock, Alamy, Adobe Stock, agencias de noticias…) se descartan y no se pueden importar por URL; la lista se edita en «Marca por defecto → Dominios bloqueados».

Google Imágenes sigue siendo un paso **manual**: Google no ofrece API de imágenes a clientes nuevos y sus resultados no se pueden extraer de forma automatizada. En la escena pendiente abre Google con la búsqueda preparada, en la imagen elegida usa «Copiar imagen» y pégala en el recuadro (o con «Pegar del portapapeles»): se asigna sola y puedes saltar a la siguiente escena pendiente.
