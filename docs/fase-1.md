# Fase 1 – Muestra pequeña (lo que hay que construir ahora)

Objetivo: una versión mini del juego, jugable de principio a fin en 5 a 10 minutos, para comprobar que hablarle al juego en inglés funciona y es divertido. Se prueba en Chrome, en computador.

## Qué incluye

### 1. Pantalla de inicio (Escena 0)
- Permiso de padre o madre para usar el micrófono (texto corto y un botón "Soy padre o madre y autorizo"). Sin ese permiso no se activa el micrófono.
- El niño escoge su guía: Mateo o Valentina.
- El niño escoge la voz del narrador entre 4: The Storyteller, The Wise Lady, The Old Wizard, The Captain. Puede escuchar una muestra de cada una.
- Selector de subtítulos: inglés + español (por defecto), solo inglés, sin subtítulos.

### 2. La intro (Escenas 1 a 6)
Seguir el guion de docs/guion-intro.md: el cuarto de noche, el nombre, el espejo para crear el avatar, el perrito, "Castle!" y la entrada al diario.
- El nombre del niño y el del perrito se dicen por voz y se confirman o corrigen escribiéndolos.
- Avatar: niño o niña; tono de piel, peinado, color de pelo, ojos, pecas, lentes, hoyuelos, color del traje y la capa. En la Fase 1 basta con que estas opciones cambien colores y piezas simples del modelo de relleno.
- Perrito: 6 razas (Golden, Beagle, Corgi, mestizo peludo, samoyedo, husky siberiano), pelaje, ojos, orejas y collar. En la Fase 1 pueden ser variaciones de color y forma del mismo modelo de relleno.

### 3. El patio del castillo
- Una sola zona pequeña y delimitada: el patio con la puerta del castillo.
- Cámara en tercera persona a distancia media.
- El niño camina y corre (teclado en computador). El perrito lo sigue.
- Comandos al perrito por voz: "Sit", "Jump", "Spin", "Bark" (y que entienda variantes como "sit down"). El perro hace la acción.
- Cada vez que el niño habla bien en inglés en contexto gana +2 monedas. Mostrar el contador de monedas.

### 4. Conversación con Hugo the Guard
- Al acercarse a Hugo aparece una burbuja sobre él que indica que se puede hablar.
- Hugo: "Who are you? Tell me your name!" (¿Quién eres? ¡Dime tu nombre!)
- El niño responde con to be ("I am [Name]" o "My name is [Name]").
- Si acierta: Hugo responde "Welcome, [Name]! You can go in." y abre la puerta. +2 monedas.
- Esta es la mini prueba final de la muestra.

### 5. Ayuda del guía (Mateo o Valentina)
- Botón de "Ayuda" siempre visible.
- El guía aparece de la nada (remolino de tinta) si el niño toca Ayuda o si falla 2 veces seguidas.
- Ayuda en 3 pasos, en español:
  1. Pista: qué tiene que hacer. Ej.: "Dile al guardia cómo te llamas."
  2. Frase recomendada en inglés con su significado. Ej.: "I am Sofia." (Yo soy Sofía)
  3. Repetir conmigo: el guía dice la frase despacio y el niño la repite.
- Usar la ayuda no quita monedas: al decir la frase igual gana +2.

### 6. Subtítulos
- Todo lo que dicen el narrador y los personajes sale con subtítulo según el modo escogido.

## Qué NO incluye (fases siguientes)
Combate, enemigos, tiendas, frutas, desgaste de equipo, caballos, bosque, demás habitantes, compras con monedas. No construirlos todavía.

## Cómo saber que la Fase 1 está lista
- Se puede jugar de la pantalla de inicio hasta que Hugo abre la puerta sin errores.
- El micrófono no se activa sin el permiso del padre o madre.
- El juego reconoce el nombre, "Castle", los 4 comandos del perro y la respuesta a Hugo, con distintos acentos de niños.
- El guía aparece y ayuda en los 3 pasos.
- Los subtítulos funcionan en los 3 modos.
- El reconocimiento de voz y el narrador están en módulos separados, listos para cambiarse después.
- No se guarda ninguna grabación.
