# Dream Diary – instrucciones para Claude Code

## Qué es
Dream Diary es un videojuego para que niños de 10 años en adelante aprendan a HABLAR inglés de forma natural. Es más videojuego que curso: nada de explicaciones teóricas, todo se aprende en contexto y hablando.

Historia: un niño o niña soñador tiene un diario mágico y un perrito. Lo que escribe en el diario lo lleva a mundos fantásticos. Las aventuras se llaman "The Adventures of [nombre del niño]". El primer mundo es un castillo medieval y trabaja el verb to be.

El dueño del proyecto es Oscar. Diseñó el juego en otra herramienta y ahora lo construye contigo por fases.

## Reglas de trabajo
- Háblale a Oscar en español, con palabras sencillas. No es programador: explícale qué hiciste y cómo probarlo, sin jerga.
- Todo el contenido que ve el niño en el juego va en inglés. Los subtítulos de traducción y la ayuda del guía van en español latino.
- Construye SOLO lo de la fase actual (ver docs/fase-1.md). Lo demás del diseño (docs/diseno-general.md) es contexto: no lo construyas todavía.
- Antes de descargar modelos 3D, sonidos o librerías de internet, dile a Oscar qué vas a descargar y de dónde, y espera su sí.
- Trabaja en pasos pequeños. Al terminar cada paso, dile a Oscar cómo probarlo en el navegador.
- Si algo del diseño no está claro, pregúntale a Oscar en vez de inventarlo.

## Tecnología (decidida)
- Juego 3D en el navegador con Three.js (un solo código para web y, más adelante, app).
- Proyecto con Vite. TypeScript.
- Estilo visual final: animado tipo película (cabeza un poco grande, ojos expresivos, colores cálidos). En la Fase 1 se vale usar figuras simples o modelos gratuitos de baja complejidad como relleno; el arte 3D final llega después. Las imágenes de referencias/ muestran la personalidad y los colores de los personajes.

## Voz (decidido)
- Reconocimiento de voz: en la Fase 1 se usa el del navegador (Web Speech API). Funciona en Chrome; no en Firefox.
- La voz va en un módulo SEPARADO del juego, con una interfaz propia (por ejemplo `SpeechRecognizer` con `start()`, `stop()` y un evento de resultado). Más adelante se cambiará por un servicio como Azure Speech sin tocar el resto del juego.
- El narrador, en la Fase 1, usa la síntesis de voz del navegador (speechSynthesis) para simular las 4 voces. También en un módulo separado, porque luego se cambiará por voces grabadas o de mejor calidad.
- Validar la intención y palabras clave, no el acento perfecto. Ejemplo: para "I am Sofia" basta con reconocer el nombre o "I am / my name is".
- Si el reconocimiento tarda, el personaje muestra una animación o texto de "listening…".

## Privacidad (obligatorio)
- Son niños. Antes de usar el micrófono, una pantalla pide el permiso de un padre o madre.
- No guardar grabaciones de voz en ningún lado. No hay servidor propio en la Fase 1.
- Lo único que se guarda (en el navegador) es el nombre, el avatar, el perrito y las opciones escogidas.
