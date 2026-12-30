# Traspaso — Genial Learn (para el nuevo chat)

> Fecha: 22-dic-2026 (datos revisados el 29-dic-2026). Escrito por el modelo anterior para que el siguiente continúe sin perder contexto.
> **Tu misión (nuevo modelo):** revisar todo el proyecto, mejorar el flujo de trabajo y la calidad de la salida, y corregir todos los problemas que encuentres. Lee este archivo completo, luego `LEEME.md`, y después el código.

---

## 0-A. Revisión del 29-dic-2026 (tercera sesión)

**Corregido**
- Importar con "Reemplazar todo" y borrar un curso prometían una copia que no se hacía (solo se copiaba al abrir). Ahora el servidor copia antes de guardar cualquier cambio que quite un área, un curso o 5 videos o más (`backupBeforeLoss`). Las copias llevan milisegundos para no pisarse.
- Importar biblioteca: tres botones (Combinar, Reemplazar, Cancelar). Al combinar, los cursos nuevos conservan sus secciones.
- Una carpeta vigilada dentro de otra duplicaba los videos. Un archivo borrado durante la búsqueda la detenía.
- Títulos web cortados en el apóstrofo ("Don't" quedaba "Don") y traducciones que perdían texto en párrafos de más de 1400 letras (`texto.js`).
- Conversaciones de Geni y galería del Estudio: si el archivo se daña, se aparta en vez de empezar de cero encima.
- Whisper se cierra solo si se cierra el programa (`GL_WATCH_PARENT`). El buscador por significado ya no deja un proceso suelto si tarda en arrancar.
- Cambiar la carpeta de descargas a otro disco no movía los videos; ahora sí, y en el momento.
- Instagram: una publicación en varias colecciones las conserva todas (`collections`). **Para las ya importadas hay que volver a importar.**
- Guardados: la ventana abría desplazada y tapaba el video; "Tu nota" repetía la descripción (tampoco se le manda a Geni); "En tu biblioteca" dejaba la ventana encima; textos cortados en el celular.
- Lo que llegaba con una ventana abierta no se veía al cerrarla. Las tarjetas se abren con el teclado (Tab y Enter). `urlKey` ignora `utm_*`, `igsh`, `fbclid`.

**Comprobado** en una copia de los datos: 11 páginas a 375 px sin desbordes ni errores de consola; 29 pruebas. **Sin probar**: Whisper completo, Gemini, descargas y mover entre discos.

**División de archivos (hecha)**: `main.js` quedó en 11 módulos y `styles.css` en 12 archivos en `public/css/`. Nada cambió a la vista: los estilos, sumados en orden, son idénticos byte a byte. (Después se corrigió el modo oscuro.)
- Los `<link>` de `index.html` van en ese orden a propósito: cada archivo puede corregir a los anteriores.
- Los módulos registran sus eventos en funciones `mount…()` que `main.js` llama en orden. No registrar eventos sueltos al cargar un módulo: hay importaciones circulares.

**Modo oscuro**: una regla para oscuro va siempre dos veces, en `:root[data-theme="dark"]` (elegido a mano) y en `@media (prefers-color-scheme: dark)` con `:root:not([data-theme="light"])` (automático). Se corrigieron las que solo tenían la primera.

**Pedido por el usuario el 29-dic-2026 (siguiente paso)**: guardar enlaces desde el celular, estando en Instagram, directo a Guardados (Compartir → Genial Learn) en vez de guardarlos allá. Usa Android y guarda también fuera de casa; no necesita verlos al momento, así que basta una lista de espera en internet que el PC recoja al abrir el programa.

**Cursitos (hecho el 29-dic-2026, falta el uso real)**: pestaña que agrupa los videos cortos de Guardados (reels y publicaciones de Instagram, Facebook, shorts de YouTube; no los videos normales de YouTube) por lo que enseñan, y recuerda los que lleva tiempo sin abrir. Pedido por el usuario con estos ejemplos: organizar fotos (PC, celular, Drive), gimnasio, productividad.
- Servidor: `cursitos.js` (rutas `POST /api/saved/cursitos/{assign,organize,describe,update,move}`). Datos en `data/saved/<biblioteca>.json`: `cursitos[]` y `cursito` en cada enlace (`""` = leído sin encajar; sin el campo = por leer).
- Interfaz: `public/js/cursitos.js`, `public/css/cursitos.css`, cuadro "Para repasar" en Inicio (`features.js`) y botón Siguiente en la ventana de cada video (`saved.js`).
- Probado con IA simulada (`test/cursitos.test.js` y navegador). **Con Gemini real no se ha corrido**: gasta cuota y lo inicia el usuario con el botón "Organizar".
- Siguiente fase: agrupar por lo que se DICE en el video (descargar audio, transcribir con Whisper y borrarlo). Probar antes con unos 20: Instagram puede frenar las descargas.

**Pendiente**: cola común de trabajos. En `data/embeddings` hay 420 archivos de videos que ya no existen: no se usan, se pueden borrar con permiso del usuario.

---

## 0. Revisión del 22-dic-2026 (segunda sesión)

**Corregido**
- `data.json` dañado se reemplazaba por una biblioteca vacía. Ahora `storage.js` aparta el dañado y recupera la última copia. Guardados también tiene copias.
- El servidor se cerraba si el reproductor pedía un minuto fuera del archivo, y podía cerrarse si Windows bloqueaba Python o un archivo al guardar.
- "Archivo o carpeta de este PC" no se guardaba. Borrar un área con "Locales" apagado no se guardaba. Exportar JSON con "Locales" apagado dejaba fuera los videos locales.
- Edición simultánea: antes se perdía lo local; ahora se combina (`public/js/merge.js`). Sin conexión, se reintenta.
- WhatsApp: día/mes con "p. m." se leía al revés. Ahora decide con todo el chat. **Lo ya importado no se corrige solo.**
- Facebook `/watch?v=`: todos quedaban como un solo enlace. **Para recuperar los perdidos hay que volver a importar.**
- Guardados: "En tu biblioteca" llevaba a un enlace roto; la actualización cada 4 s quitaba el foco al escribir; carpetas vigiladas en la raíz de un disco no reproducían.
- `reveal` y `settings` de Guardados solo funcionan desde el PC.
- Geni responde por palabras si falla el buscador por significado.

**Nuevo**: clasificación por lotes desde la app (`POST /api/saved/classify-batch`, máx. 30 ids; reemplaza a `/classify`), pruebas (`npm test`, 23) y variable `GL_DATA_DIR` para usar otra carpeta de datos.

**Sin probar en el PC del usuario**: descargas con nombres con tildes o emojis (se fuerza UTF-8 en Python), Whisper y Gemini reales.

**Sigue pendiente**: cola común de trabajos.

**Copia del código anterior**: `data/respaldos/codigo-antes-2026-12-22.zip`.

---

## 1. Ubicaciones (carpetas y archivos)

| Qué | Ruta |
|---|---|
| **Proyecto (código)** | `D:\Genial.studio\programa` |
| Datos del usuario (NO subir a git) | `D:\Genial.studio\programa\data` |
| Videos descargados desde Guardados | `D:\Genial.studio\Videos guardados` (una subcarpeta por tema) |
| Proyecto de referencia del Estudio (API openradio/ElevenLabs que se copió) | `D:\Genial.studio\elevenlabs api` |
| Exportaciones de WhatsApp/Instagram del usuario (datos personales) | `C:\Users\godbl\OneDrive\Desktop\borrar` |
| Memoria persistente de Claude Code para este proyecto | `C:\Users\godbl\.claude\projects\D--Genial-studio-programa\memory\` (`MEMORY.md`, `genial-learn-project.md`, `openradio-api.md`, `windows-tooling-quirks.md`) |
| Repositorio GitHub (privado) | https://github.com/Arzayus/geniallearn (rama `main`) |
| Configuración del servidor de vista previa | `D:\Genial.studio\programa\.claude\launch.json` (nombre `genial-learn`, puerto 4747) |

### Carpetas que debes añadir al chat nuevo
1. **Obligatoria:** `D:\Genial.studio\programa` (todo el código y `data/`).
2. **Recomendada:** `D:\Genial.studio\Videos guardados` (para revisar/probar las descargas).
3. **Opcional:** `D:\Genial.studio\elevenlabs api` (solo si vas a ampliar el Estudio: diálogo, música, efectos).
4. **No hace falta** añadir `Desktop\borrar`: contiene chats y exportaciones personales; solo si el usuario quiere reimportar.

---

## 2. Qué es

Organizador **local**, visual y minimalista de cursos, tutoriales y videos (YouTube, web y archivos locales) con sus recursos. Todo en español. Corre en el PC del usuario (Windows 11) y se abre en el navegador en `http://localhost:4747`; desde el celular (misma WiFi) en modo lectura o con **PIN** para editar.

- Arranque: icono **"Genial Learn"** del escritorio (`C:\Users\godbl\OneDrive\Desktop\Genial Learn.lnk`, creado con `Crear acceso directo.bat`; abre `Genial Learn.bat` minimizado). Si ya está corriendo, solo abre la pestaña. También doble clic en `Genial Learn.bat`, o en Claude Code `preview_start` con el nombre `genial-learn` (nunca con Bash).
- Dos bibliotecas: `main` "Estudio creativo" (`data/data.json`) y "Biblia" (`data/lib-92d41320c5e1.json`), listadas en `data/libraries.json`.

---

## 3. Arquitectura

**Servidor**: Node 25, `http` plano (sin Express), sin compilación. Dependencia única: `@anthropic-ai/sdk`.

| Archivo | Rol |
|---|---|
| `server.js` (~1100 líneas) | Rutas `/api/*`, estáticos, carpetas vigiladas, transcripción, miniaturas (ffmpeg), PIN, `pyCmd()`, `runCmd()` |
| `storage.js` | Lectura y escritura segura de los JSON, copias y recuperación |
| `texto.js` | Entidades HTML, etiquetas meta y trozos para traducir |
| `ai.js` | Proveedores de IA: Gemini (`gemini-3.8-flash`, el preferido del usuario), Claude, OpenAI, LM Studio, Ollama. Reintentos, esquemas JSON, mensajes de cuota legibles |
| `geni.js` | Asistente "Geni": chat sobre la biblioteca con búsqueda semántica (embeddings) y conversaciones |
| `studio.js` | Panel "Estudio" (derecha): imágenes, voces y TTS con openradio.io (cookie de sesión en el servidor) |
| `saved.js` | Pestaña "Guardados": importadores, metadatos, temas, clasificación con Geni, descargas |
| `tools/transcribe.py`, `tools/embed.py` | Whisper y embeddings (Python en `tools/whisper`, un venv) |
| `tools/venvrun.py` | Ejecuta scripts con el Python **base** y los paquetes del venv (ver Smart App Control) |
| `tools/ytdl.py` | Envoltorio de yt-dlp para descargar videos |

**Cliente**: módulos ES sin framework en `public/js/`:
`main.js` (arranque), `nucleo.js` (rutas, `render`, `save`), `acciones.js` (botones `data-action`), `eventos.js` (clics, teclado, pegar), `arrastrar.js`, `pasos.js` (paso a paso), `formularios.js` (áreas, cursos, recursos, mover), `reproductor.js`, `transcripcion.js`, `carpetas.js`, `apariencia.js`, `views.js` (vistas por ruta hash; cada una devuelve `{title, crumbs, html}`), `store.js` (estado, guardado con `rev`, `api()`), `ui.js` (`openModal`, `toast`, `confirmModal`), `util.js` (iconos SVG, `esc`, colores), `features.js`, `geni.js`, `studio.js`, `saved.js`, `merge.js` (combina ediciones simultáneas). Estilos en `public/css/` (12 archivos; el orden de carga importa).

**Datos** (`data/`): `data.json`/`lib-*.json` biblioteca · `config.json` claves API, cookie openradio, hash del PIN, carpeta de descargas · `saved/<lib>.json` Guardados · `thumbs/`, `images/`, `transcripts/`, `embeddings/`, `geni/`, `studio/`, `backups/`, `respaldos/`.

**Seguridad de la API**: toda ruta `/api/*` exige la cabecera `x-genial-learn: 1`. Editar exige acceso local o PIN (`x-pin`). Listas de solo lectura antes del chequeo `canEdit`: `GENI_READ`, `STUDIO_READ` y `GET /api/saved`. El cliente nunca ve claves, solo booleanos.

---

## 4. Funciones (fases hechas)

1. **Base**: Áreas → Cursos → elementos (video, recurso), pasos con check y minuto, prompts (con botón "Abrir" en modal), recursos por categoría, capturas, temas (#), búsqueda exacta (`Ctrl K`), favoritos, recientes, bandeja "Sin organizar", importar favoritos del navegador, marcador "+ Genial Learn".
2. **Carpetas locales + transcripción**: subtítulos de YouTube sin descargar, Whisper para archivos locales. Interruptor **"Locales"** arriba que oculta los videos locales en todo el programa (incluido Geni).
3. **Geni**: asistente con proveedores intercambiables; acortar prompts; sugerir temas.
4. **Estudio** (openradio.io): imágenes (modelos, precio, generación, galería local, límite real de 4000 caracteres, "Acortar con Geni"), voces con filtros, TTS (`eleven_v3`/`eleven_turbo_v2_5`, `/tts-long` si supera 5000).
5. **Guardados** (`#/saved`), aparte de la biblioteca:
   - Importa el chat de WhatsApp "conmigo mismo" (.zip/.txt) y la exportación de Instagram (tres formatos: JSON viejo `string_map_data`, HTML, y JSON nuevo `label_values` con texto mal codificado que corrige `fixText`).
   - 1353 enlaces (1242 Instagram, 44 YouTube, 67 Facebook), desde 2020; 13 temas; 2 videos descargados.
   - Metadatos en segundo plano (oEmbed de Instagram y YouTube, etiquetas og de Facebook), miniaturas en caché.
   - **Fecha de subida** (`publishedAt`): Instagram se decodifica del código del enlace (`id>>23 + 1314220021721` ms); YouTube se lee de la página (`publishDate`, `hl=en`); Facebook no la tiene.
   - Filtros: red, tema, por ver/favoritos, autor, fecha, colección, año de subida; orden por guardado o subida. Paginación de 120 en 120.
   - **Temas propios de Guardados** (no tocan las áreas): chip "+ Nuevo tema", opción en el selector del video, editor con colores, sugerencias de Geni, "Clasificar con Geni" en lotes de 30.
   - **Descargar video** (yt-dlp): queda en `Videos guardados\<Tema>\` (o `Sin tema`); si cambia el tema, `placeFiles()` mueve el archivo. Botón "Mostrar en carpeta" y "Carpeta de descargas" configurable.

---

## 5. Reglas y preferencias del usuario (respetar siempre)

- Responder y escribir la interfaz **en español**. El usuario prefiere que se pregunte cuando falta información de diseño.
- Quiere trabajar con **Gemini 3.8** (no hay vuelta automática a un modelo local; se reintenta Gemini).
- **No cambiar configuraciones de seguridad del sistema.** Smart App Control de Windows bloquea el `python.exe` del venv: usar `pyCmd()` + `venvrun.py` (Python base de uv en `C:\Users\godbl\AppData\Roaming\uv\python\cpython-3.11-windows-x86_64-none`). Instalar paquetes con `uv pip install --python <python base> --target tools/whisper/Lib/site-packages <paquete>`.
- **No usar las cookies del navegador del usuario sin permiso.** Por eso las descargas de YouTube no funcionan todavía (piden "confirmar que no eres un bot").
- **Generar con openradio gasta créditos**: pedir permiso antes de cualquier prueba real (la prueba completa de imagen/TTS sigue pendiente).
- Clasificar muchos Guardados con Geni gasta cuota de Gemini: avisar antes.
- Las exportaciones de WhatsApp/Instagram son datos personales: extraer solo los enlaces y borrar las copias temporales.
- **Nunca subir a git**: `data/`, `node_modules/`, `tools/whisper/`, `tools/models/` (ya en `.gitignore`). Commit/push solo si el usuario lo pide.
- Git en la unidad D necesita `-c safe.directory=D:/Genial.studio/programa` en cada comando (no cambiar la config global sin preguntar).
- No adivinar códigos ni contraseñas.

---

## 6. Peculiaridades del entorno (Windows)

- En el primer chat las herramientas **Write/Edit fallaban**; el 29-dic Read y Edit ya funcionaron con normalidad. Si vuelven a fallar, se trabajó con heredocs de bash y un script de parches propio (`node patch.js <archivo> <parches>` con bloques `<<<<OLD … ==== … >>>>NEW`). **Ojo:** si un bloque no coincide, ese script **no aplica ninguno**; revisa la salida "faltan".
- Tras reiniciar el servidor, matar procesos Python huérfanos:
  `Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'transcribe\.py|embed\.py' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }`
- Probar en una pestaña aparte del navegador integrado: el usuario suele estar usando la principal. En pestañas en segundo plano `requestAnimationFrame` no corre (no usarlo para medir).
- ffmpeg está en el PATH (WinGet). yt-dlp + yt-dlp-ejs están en `tools/whisper/Lib/site-packages`.

---

## 7. Estado de git

- Guardados y las correcciones del 22 y 29-dic se subieron en `e4f78ec`. Preguntar al usuario antes de hacer commit/push.

---

## 8. Problemas conocidos y pendientes

**Errores / limitaciones**
- YouTube: la descarga falla por la verificación anti-bots (haría falta la sesión del usuario, con su permiso).
- Facebook: los enlaces `share/v` a menudo exigen sesión (sin vista previa); no hay fecha de subida.
- Fechas de WhatsApp: el formato día/mes vs mes/día se adivina; hay ~2 casos dudosos.
- ~1260 Guardados sin tema; la cola de metadatos tarda ~1,5 s por enlace.
- Las etiquetas repetidas de la barra lateral son a propósito: hacen continua la animación.

**Pendientes pedidos o propuestos**
- Prueba completa del Estudio con openradio (pedir permiso: gasta créditos).
- Más herramientas del Estudio: diálogo, efectos de sonido, música, diccionario.
- Opcional: sesión de YouTube para descargas, descarga por lotes, ver el video descargado dentro de la app.

**Preguntas al usuario sin respuesta** (no hacer nada sin su sí)
- ¿Conectar su sesión de YouTube (cookies) para que funcionen las descargas de YouTube?
- ¿Abrir Genial Learn sola al encender el PC? (sería un acceso directo en la carpeta de Inicio de Windows; se quita borrándolo).

---

## 9. Sugerencias de mejora para el nuevo modelo (prioridad aproximada)

1. **Pruebas automáticas**: hechas para importadores, datos y rutas (`test/`). Falta cubrir la interfaz.
2. **Ordenar el código**: archivos ya divididos. Falta unir las reglas de estilo que se pisan (p. ej. "Agregar enlace" en `video.css`) y unificar variables CSS.
3. **Robustez del servidor**: cola de trabajos común (metadatos, transcripción, descargas) con estado visible; límites de tamaño y validación de entradas; manejo de errores uniforme.
4. **Rendimiento**: índices en memoria para búsquedas por URL y texto; render incremental en vistas grandes.
5. **Seguridad**: revisar que ninguna ruta de edición quede fuera de `canEdit`; la ruta `reveal` abre el Explorador (solo debe funcionar en el PC); el PIN viaja en cabecera sin HTTPS (aceptable en LAN, documentarlo).
6. **Calidad de Geni**: prompts de clasificación y sugerencia; usar las descripciones completas. (Clasificar solo lo filtrado ya está hecho: avisa cuántas consultas gastará, muestra avance y se puede detener.)
7. **Accesibilidad y móvil**: revisar contraste, foco del teclado en modales y la vista de Guardados en el celular.
8. Mantener `LEEME.md` al día (ya incluye Guardados, temas, descargas y recuperación de datos).

Antes de cambiar algo grande, verifica en el navegador integrado (`preview_start` → pestaña nueva → `#/saved`, etc.) y comprueba la consola.
