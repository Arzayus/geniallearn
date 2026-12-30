# Genial Learn

Organizador local de cursos y tutoriales (YouTube y otras plataformas).

## Abrir
- Doble clic en **Genial Learn.bat**. Se abre en el navegador en http://localhost:4747
- La ventana negra que queda minimizada es el programa: si la cierras, se detiene.
- **Crear acceso directo.bat** pone un icono "Genial Learn" en tu escritorio (solo una vez).

## Uso rapido
- **Inicio**: el buscador grande muestra resultados mientras escribes (titulos, resumenes, pasos, prompts, recursos y descripciones). Filtra por area o toca un tema.
- **Recursos**: en cada video se agrupan en cuadros por categoria (Apps de pago, GitHub y codigo, Canales y comunidades, Documentos y guias, Videos, Herramientas y sitios). Clic en un cuadro para ver solo esos. La categoria se cambia con el icono de etiqueta.
- **Agregar**: pega un enlace con `Ctrl V` en cualquier parte, o boton **+ Agregar**. Titulo, canal, miniatura y duracion se llenan solos y se sugieren los temas.
- **Desde el navegador**: en Ajustes arrastra el boton **+ Genial Learn** a la barra de favoritos. En cualquier video, clic en el boton y se guarda.
- **Buscar**: `Ctrl K` o `/`. Busca en titulos, resumenes, pasos, prompts y descripciones. Los temas (#claude, #flow...) agrupan videos de cursos distintos.
- **Cada video**: Resumen (la idea general; puedes pegar el de Gemini), Paso a paso (con checks; "Pegar varios" convierte cada linea en un paso; si empieza con un minuto como 06:20 queda enlazado al video), Prompts (editar y copiar), Recursos, Capturas (`Ctrl V` para pegar una imagen), Relacionados.
- **Cursos**: arrastra las tarjetas para ordenarlas o sueltalas sobre un curso de la barra lateral para moverlas. Las secciones separan grupos dentro de un curso. Vista de cuadricula o de lista.
- **Bibliotecas**: el selector de arriba a la izquierda cambia entre bibliotecas separadas (por ejemplo "Estudio creativo" y "Biblia y espiritualidad"). Cada una tiene sus propias areas, cursos, temas y busquedas.
- **Importar favoritos**: Ajustes > Importar favoritos. Los videos de YouTube entran solos; del resto eliges cuales.

## Ver videos en espanol
Los videos de YouTube se reproducen dentro de la app. Para que suenen con el audio doblado al espanol, abre Genial Learn en **tu Chrome** (http://localhost:4747) con tu sesion de YouTube iniciada: el reproductor usa tu idioma. Tambien puedes cambiarlo en el engrane > Pista de audio.

## Celular
Mismo WiFi, abre la direccion que aparece en Ajustes > Abrir desde el celular. Solo lectura; para editar crea un PIN en Ajustes.

## Datos
Todo vive en la carpeta `data/`:
- `data.json` (biblioteca principal) y `lib-*.json` (las demas)
- `images/` capturas, `thumbs/` miniaturas
- `backups/` copia automatica cada vez que abres el programa y antes de borrar mucho (un area, un curso, 5 videos o mas, o reemplazar todo). Se guardan las ultimas 10 por biblioteca

Para respaldar o pasar a otro PC basta con copiar la carpeta completa del programa. Requiere Node.js.

## Videos locales y transcripcion
- **Ajustes > Carpetas de videos**: agrega las carpetas donde tienes videos. Los nuevos aparecen solos (al abrir el programa o con "Buscar videos nuevos"). Si un video esta en una subcarpeta con el mismo nombre de un curso, va a ese curso; si no, a Sin organizar.
- **Transcripcion automatica** en segundo plano: los videos de YouTube usan sus subtitulos; los locales se transcriben con Whisper en tu tarjeta grafica. Lo que esta en ingles se traduce al espanol.
- En cada video, el panel **Transcripcion** tiene buscador y cada frase lleva a ese minuto.
- El buscador de Inicio encuentra lo que se **dice** en los videos ("Lo dice en 06:04") y abre el video en ese momento.
- Whisper vive en `tools/whisper` (unos 2,5 GB). El modelo esta en la cache de HuggingFace de tu usuario. Si copias el programa a otro PC, `tools/whisper` se puede volver a instalar.
- Nota tecnica: Windows (Control inteligente de aplicaciones) bloquea la libreria cuBLAS del entorno, por eso se usa la que trae la app ASUS AICreator. Si no esta, se transcribe con el procesador (mas lento). Se puede indicar otra carpeta con la variable `GL_CUDA_DIR`.

## Guardados
- **Importar**: el chat de WhatsApp contigo mismo (Exportar chat > Sin archivos) o los Guardados de Instagram (.zip, .json o .html). No se duplica nada si importas otra vez.
- **Temas**: son solo de Guardados, no cambian tus areas. **Clasificar con Geni** trabaja sobre lo que estas viendo: usa los filtros para hacerlo por partes. Antes de empezar dice cuantas consultas gastara, muestra el avance y se puede detener.
- **Cursitos**: pestana aparte que junta tus videos cortos por lo que ensenan. **Organizar** usa Geni (dice antes cuantas consultas gastara) y se puede repetir cuando importes mas. "Tienes esto pendiente" y el cuadro "Para repasar" de Inicio te recuerdan los que llevas tiempo sin abrir.
- **Descargar video**: queda en `Videos guardados\<Tema>`. Si cambias el tema, el archivo se mueve solo. YouTube suele pedir sesion y no deja descargar.

## Si algo falla
- **Se cerro el programa mientras editabas**: no cierres la pestana; al abrirlo de nuevo, los cambios se guardan solos.
- **Editaste en el PC y en el celular a la vez**: se combinan los dos cambios.
- **Un archivo de datos se dano**: se recupera la ultima copia de `data/backups` y el danado queda en `data/` con `danado` en el nombre. Tambien hay copias de Guardados.
- El PIN del celular viaja por tu WiFi sin cifrar: usalo solo en redes de confianza.

## Pruebas (para programar)
`npm test` revisa importadores, datos y rutas en una carpeta temporal. No toca tu biblioteca ni gasta cuota de IA.
