# 00 · actuacion-curvas-camara — TCIA 0.2.0: personajes que actúan según el relato, dibujo con curvas y cámara automática

| Repo(s) | `tcia` (público: `SOLARE-TI/tcia`). Sin pareja |
|---|---|
| **Módulo** | Motor (`engine/`), contrato, validador, skill, ejemplos y pruebas. Va en `specs/shared/` porque lo comparten los cuatro frentes de D14 |
| **Plan aprobado** | 2026-12-03, con las cuatro decisiones del usuario de ese día (§1) |
| **Rama y base** | Integración en `feat/0.2-actuacion-curvas-camara`. Base: `d34e437` (TCIA 0.1.0). Cada frente trabaja en su carpeta hermana (D14) |
| **Riesgo** | Medio-alto: cambia el aspecto de todo lo que se dibuja, la forma de moverse de todos los personajes y la composición de cada fotograma (cámara). No toca producción ni datos; nada se publica sin aprobación |
| **Orden** | Spec y contrato (los hace quien encarga) → cuatro frentes a la vez (D14) → integración y ejemplos → auditoría → revisión visual del usuario → publicación, solo con aprobación expresa |
| **Pantalla hermana** | La animación de la 0.1.0: misma interfaz (título, decisiones, final); cambian el dibujo, la actuación y el encuadre |

---

## 1. Qué se pide · qué NO

### Pedido del usuario (2026-12-03, tal cual)

> Quiero que mejoremos esta skill, no se siente como videos propiamente, sino cómo muñecos muy
> exagerados. Quiero que al diseñar a los personajes dependiendo de la historia, los movimientos y
> expresiones sean coherentes con el drama o el relato. Y los dibujos, deben ser menos poligonizados,
> mejor dibujados en los vértices.

### Plan aprobado (copiado tal cual)

```
PLAN · TCIA 0.2: personajes que actúan y dibujo con curvas

Qué vas a notar
  Todo se dibuja con curvas suaves y una sombra plana por parte, sin facetas
  ni esquinas de polígono. Las manos tienen dedos y codos y rodillas se doblan
  en curva. Pelo, falda y bufanda siguen el movimiento con algo de retraso.
  Cada personaje lleva un temperamento que Claude elige según la historia
  (enérgico, tranquilo, tímido, gruñón, orgulloso o torpe). Ese temperamento
  cambia cómo camina, cómo espera y el tamaño de sus gestos.
  La emoción se ve en todo el cuerpo: alguien triste camina lento y encorvado
  y alguien enojado pisa fuerte. Quien escucha mira a quien habla.
  Intensidad 1 = expresión natural, 2 = clara, 3 = caricatura con efectos.
  Hay 3 emociones nuevas: decidido, tierno y avergonzado.
  Aplastar y estirar queda solo para saltos y caídas.

Qué se toca
  Contrato    Formato 2 del guion: tono de la historia, temperamento y
              3 emociones nuevas. Los guiones del formato 1 siguen sirviendo.
  Motor       Dibujo de personas, animales, caras y las 34 piezas del
              escenario; actuación según temperamento, emoción y tono.
  Validador   Acepta los formatos 1 y 2 y revisa los campos nuevos.
  Skill       Cómo elegir tono, temperamento e intensidad; guía de actuación.
  Ejemplos    Se vuelven a armar los 5 y se suma 1 de tono tierno.

En el celular
  Sigue siendo solo de escritorio, como se decidió en la 0.1: en un celular
  la animación se ve más pequeña, con franjas negras. Se revisa a 1280 y
  1920 px.

Cómo se reparte
  Dos ingenieros a la vez, cada uno en su propia copia del repo: uno en el
  dibujo y otro en la actuación, el contrato y la skill. Al final se vuelven a
  armar los ejemplos y un tercero audita.

Cómo se comprueba
  Las pruebas actuales siguen en verde (fluidez, globos que no tapan cabezas,
  menos de 12 ms por fotograma) y hay pruebas nuevas: ningún polígono en los
  personajes, y cada temperamento y emoción cambia la pose de forma medible.
  Al final revisas tú los 6 ejemplos con una lista de qué mirar.

Riesgo y orden de salida
  Medio: cambia el aspecto de todo. No se publica nada: la 0.2.0 queda en una
  rama, y subirla al repo público es decisión tuya.
```

### Decisiones del usuario sobre el plan (2026-12-03)

1. **Tono por historia.** Claude elige el tono según el relato: comedia (por defecto, como hoy),
   aventura, tierno o drama. En tierno y en drama baja la exageración y no se exige un gag por escena.
   Se sigue sin violencia y apto para toda la familia.
2. **Curvas y sombra plana.** Contornos curvos, cada parte con su color plano y una zona de sombra, sin
   facetas ni degradados. TCIA deja de describirse como «lowpoly»; la palabra se sigue aceptando para
   activar la skill.
3. **Cámara automática en esta misma entrega.** Se acerca un poco en los diálogos y hace un primer
   plano en las reacciones. Esto amplía el plan: hace falta un frente más (D14), y el riesgo sube de
   medio a medio-alto.
4. **Capturas autorizadas mientras se dibuja.** Solo de los ejemplos de TCIA, en una carpeta temporal
   fuera del repo, borradas al terminar. La revisión final sigue siendo del usuario.

Por la decisión 3 el reparto pasa de dos ingenieros a cuatro frentes (D14). La decisión 1 hace que el
ejemplo nuevo tenga tono **drama**, y que el tono **tierno** lo lleve un ejemplo de prueba que ya
existe (D13). Ninguno de los dos cambios altera lo que el usuario verá.

### Qué NO entra en esta entrega

- Cortes de cámara dentro de una escena: la cámara solo se mueve de forma continua (D10). Tampoco
  hay paneos ni zoom pedidos a mano, salvo el plano de un beat (`shot`).
- Diseño para celular o tableta (sigue lo decidido en la 0.1).
- Acciones, tipos de personaje o piezas nuevas. Lo único que se amplía del catálogo es lo de D2.
- Física simulada con estado entre fotogramas: el movimiento secundario se calcula desde la línea
  de tiempo (D7), así que un fotograma suelto en cualquier instante da siempre lo mismo.
- Audio, narrador, subtítulos, guardar progreso, exportar a vídeo.
- Publicar la versión: lo autoriza el usuario después de la auditoría (§7).

---

## 2. Diagnóstico

Comprobado contra `d34e437`.

**Por qué se ve poligonal.**

- Ningún dibujo usa curvas: no hay un solo `h('path'` en `engine/src/draw/*.mjs`, y el
  `engine.html` armado no contiene ningún `<path`. Todo es `polygon` o `polyline`.
- `ngon()` (`engine/src/draw/svg.mjs:92`) fuerza 16 vértices como mínimo en lo redondo, y las cabezas
  usan 20 (`engine/src/draw/person.mjs` `headPoly`). Las esquinas se suavizan con `roundPoly`, que
  pone de 2 a 4 vértices por esquina (`svg.mjs` `roundPoly`). El resultado son siluetas de lados
  rectos.
- Cada parte se pinta con facetas de hasta 3 tonos (`svg.mjs` `facets` y `faceted`), con
  `FACET_CONTRAST = 0.45` (`svg.mjs:17`). Son esas facetas las que dan el aspecto lowpoly.
- Brazos, piernas y cuello son `polyline` de grosor constante (`svg.mjs:357`, `limb`). En el codo y en
  la rodilla doblan en ángulo y no adelgazan hacia la mano ni hacia el pie: se ven como tubos.
- Las manos son una manopla de 6 vértices con un pulgar de 4 (`person.mjs` `handPart`), y los
  zapatos, un bloque de 6 vértices (`shoePart`).

**Por qué se mueve como un muñeco.**

- Toda acción que no sea saltar, caer o `sit.flop` aplasta y estira el cuerpo entero con
  `comicEnvelope` (`engine/src/pose.mjs:1201`; amplitudes en `ENVELOPE`, `pose.mjs:127`). Hablar,
  señalar, pensar, saludar y caminar deforman a la persona desde los pies hasta la cabeza.
- La respiración en reposo también aplasta el cuerpo entero (`pose.mjs:1337`, `setSquash(p, breathe(…))`).
- Los tics del reposo son tres al azar, iguales para todos (`pose.mjs:1315`), y la mirada en reposo
  sigue un calendario aleatorio (`idleState`). Quien escucha no mira a quien habla: la mirada sale
  solo de `pose.face.look` (`engine/src/draw/scene.mjs:725`).
- La emoción solo agrega efectos de bucle (`applyEmotion`, `pose.mjs:1376`): con `droop`, la cabeza y
  los brazos caen en reposo, pero el paso es el mismo para alguien triste que para alguien feliz.
- Con la intensidad por defecto (2), las emociones ya disparan efectos de caricatura
  (`contract/catalog.json`, `emotions.*.levels.2`): `happy` 2 da `bounce` (salta sin parar en su
  sitio), `surprised` 2 da `jump_back` y `jaw_drop`, y `angry` 2 da `red_face` y `shake`. Además,
  `run` siempre pone polvo, líneas de velocidad y derrape (`pose.mjs:1206-1212`).
- Los ejemplos usan sobre todo la intensidad 3 (por ejemplo, `rulo-salta-la-ciudad` la usa en 18 de
  sus 40 beats con emoción), porque la regla de comedia (SKILL.md, «Hard rules») y
  `references/comedy-guide.md` empujan a la reacción exagerada en cada escena.
- No hay nada que distinga a un personaje de otro por su carácter. El guion
  (`contract/script.schema.json`, `$defs.character`) solo tiene `id`, `name`, `kind` y `look`.

**Lo que condiciona la solución.**

- El formato del guion es el 1 en todas partes: el validador exige `tcia === 1`
  (`scripts/lib/validate.mjs:83`), el motor declara `FORMAT = 1` (`engine/src/core.mjs:4`) y
  `<meta name="tcia-format" content="1">` (`engine/template.html:6`), y el armador compara los dos
  (D11 de la 0.1, `scripts/lib/inject.mjs:12`).
- La cámara es fija: el árbol de la escena son capas una al lado de la otra, en coordenadas del
  viewBox (`scene.mjs` `buildSceneView`, alrededor de la línea 213). Los globos van en esa misma capa
  de mundo (`scene.mjs:223`). Las cajas de `data-tcia-boxes` (`engine/src/dom.mjs:265`) están en
  coordenadas del viewBox.
- `path` está permitido desde la 0.1 (D13.2: comandos M, L, H, V, C, S, Q, T y Z, sin `A`), así que
  dibujar con curvas no exige cambiar esa regla.
- Hay pruebas que fijan textos y conteos que esta entrega cambia: el frontmatter exacto de SKILL.md
  (`tests/repo/docs.test.mjs`, `FRONTMATTER`), «smooth silhouettes» y «siluetas suaves» en los
  README, `plugin.json` y `marketplace.json` con «lowpoly» (`tests/repo/layout.test.mjs`), los
  conteos del catálogo (`tests/contract/catalog.test.mjs:39-50`), 5 ejemplos
  (`tests/examples/coverage.test.mjs:120`, `tests/examples/examples.test.mjs:37`), el motor de
  prueba `engine-format-2.html` (`tests/build/build.test.mjs:99`) y el tope de 350 KB
  (`tests/engine/build-sync.test.mjs:36`). Hoy `engine.html` pesa 319 KB.

---

## 3. Decisiones

Salvo que se diga otra cosa, valen las decisiones de la 0.1
(`specs/shared/2026-11-25/00_primera-version.md`, que aquí se llama «la 0.1»). Donde una decisión de
este spec choca con la 0.1, prevalece este spec. Los criterios de este spec se numeran desde A80
para no confundirse con los de la 0.1; las pruebas los citan así.

### D1 · Formato 2 del guion

El formato 2 es el formato 1 más tres campos opcionales y tres emociones:

| Campo | Dónde | Qué es | Sin él |
|---|---|---|---|
| `tone` | `meta` | Id de `catalog.tones`: `comedy`, `adventure`, `tender` o `drama` | `comedy` |
| `temperament` | cada `characters[i]` | Id de `catalog.temperaments`: `energetic`, `calm`, `shy`, `grumpy`, `proud` o `clumsy` | `catalog.kinds[kind].temperament` |
| `shot` | cada beat, también en los de reacción | Id de `catalog.shots`: `wide`, `medium` o `close`. Pide un plano para el grupo del beat (D10) | La cámara elige (D10) |

Y además las emociones `determined`, `tender` y `embarrassed`, que sirven tanto en `cast[].emotion`
como en `beat.emotion`.

- `tcia` vale `1` o `2`. Con `1` no se puede usar nada de lo nuevo: cada uso da `E_FORMAT` en su
  ruta, con el mensaje `"<campo>" needs "tcia": 2.` (`"tone"`, `"temperament"` o `"shot"`) o
  `Emotion "<id>" needs "tcia": 2.`. Con cualquier otro valor, `E_FORMAT` en `/tcia` con
  `Unsupported format: "tcia" must be 1 or 2 (found <valor>).`
- **Grupos.** Como mucho un beat de cada grupo (D8 de la 0.1) lleva `shot`. Si hay más, el error
  nuevo `E_SHOT` va en el segundo, con `<path>: only one beat per group may choose the shot.`
- Un beat de reacción admite `shot`. El mensaje de `E_REACTION` pasa a ser: `<path>: a reaction beat
  (no action) only accepts emotion, intensity, target, duration, together and shot; remove "<field>".`
- **El tono no cambia tiempos.** Tampoco el temperamento ni el plano: las duraciones de D9 de la 0.1
  y sus cifras de referencia (A26 y A36 de la 0.1) no se mueven.
- Un guion del formato 1 se arma con el motor nuevo: se dibuja con curvas, con tono `comedy` y con
  el temperamento por defecto de cada tipo.

### D2 · Catálogo (`contract/catalog.json`, `catalogVersion` 2, `format` 2)

Lo escribe quien encarga antes de que empiecen los frentes (§6). Contenido nuevo o cambiado:

- **`tones`** (4). Cada uno tiene `aliases` (es/en), `exaggeration`, `cartoonEffects`,
  `gagEveryScene` y `description`:

  | Id | `exaggeration` | `cartoonEffects` | `gagEveryScene` |
  |---|---|---|---|
  | `comedy` | 1 | `all` | true |
  | `adventure` | 0.75 | `intensity3` | true |
  | `tender` | 0.5 | `none` | false |
  | `drama` | 0.4 | `none` | false |

- **`temperaments`** (6): `energetic`, `calm`, `shy`, `grumpy`, `proud` y `clumsy`, cada uno con
  `aliases` y `description`. Los números con que el motor los actúa son del motor (D6).
- **`shots`** (3): `wide`, `medium` y `close`, con `aliases`, `scale` (1, 1.3 y 1.75) y `description`.
- **`kinds.<tipo>.temperament`**: `boy` y `girl` → `energetic`; `man`, `woman`, `old_man` y
  `old_woman` → `calm`; `dog` → `energetic`; `cat` → `calm`; `bird` → `energetic`.
- **`emotions`** (9). Los niveles quedan así:

  | Emoción | 1 | 2 | 3 |
  |---|---|---|---|
  | `happy` | `smile` | `grin` | `grin` + `bounce`, `sparkles` |
  | `sad` | `sad` + `droop` | `sad` + `droop`, `tears` | `sob` + `droop`, `tear_streams` |
  | `angry` | `annoyed` | `furious` | `furious` + `red_face`, `shake`, `steam` |
  | `surprised` | `wide` | `shocked` + `jump_back` | `shocked` + `jump_back`, `jaw_drop`, `eyes_pop` |
  | `scared` | `worried` | `worried` + `sweat_drops`, `tremble` | `terrified` + `tremble`, `sweat_drops`, `pale_face`, `hair_stand` |
  | `neutral` | `neutral` | `neutral` | `neutral` |
  | `determined` (nueva) | `focused` | `focused` | `fierce` |
  | `tender` (nueva) | `soft` | `soft` + `blush` | `adoring` + `blush` |
  | `embarrassed` (nueva) | `sheepish` + `blush` | `sheepish` + `blush`, `sweat_drops` | `mortified` + `blush`, `sweat_drops` |

- **`faces`** (17): las 11 de antes más `focused`, `fierce`, `soft`, `adoring`, `sheepish` y
  `mortified`, cada una con su `description`.
- **`effects`** (16): los 15 de antes más `blush` (`loop`, dos óvalos rosados en las mejillas). Cada
  efecto lleva ahora `register`, que vale `natural` o `cartoon`:
  - `natural`: `droop`, `tears`, `sweat_drops`, `tremble` y `blush`;
  - `cartoon`: los otros 11.
- **`approximations`** (43). Salen `enamorado → happy 2` y `avergonzado → scared 1`, que pasan a ser
  alias de `tender` y de `embarrassed`. Entran 7 entradas, de tres categorías nuevas: `tone`
  (terror o suspenso → `drama`; historia de amor → `tender`), `temperament` (curioso o juguetón →
  `energetic`; perezoso o dormilón → `calm`; valiente → `energetic`) y `shot` (zoom → `close`; paneo
  → `wide`, con la nota de que la cámara se mueve sola). La forma de `to` es `{"tone": …}`,
  `{"temperament": …}` o `{"shot": …}`.
- Las reglas de alias de la 0.1 (D6) valen también para estos ámbitos nuevos: tonos, temperamentos,
  planos y las tres emociones.

### D3 · Esquema (`contract/script.schema.json`)

- `tcia`: `{"enum": [1, 2]}`.
- `$defs.meta.properties.tone`, `$defs.character.properties.temperament` y
  `$defs.beat.properties.shot`: `{"$ref": "#/$defs/catalogId"}`, cada uno con su `description`.
- Solo con las palabras clave de D10.2 de la 0.1. Que un campo nuevo pida el formato 2 lo comprueba
  el validador, no el esquema (D11).

El ejemplo del contrato (`contract/example.tcia.json`) pasa al formato 2 sin cambiar ninguna
duración: `meta.tone: "comedy"`, temperamentos en los dos personajes (Nico `energetic`, Rocky
`clumsy`), la emoción `determined` para Nico en el reparto de `the_jump` (antes `happy`), y un
`shot: "close"` en el abrazo de `end_brave`. No se agrega ni se quita ningún beat, así que las cifras
de D9 de la 0.1 siguen valiendo.

### D4 · Dibujo con curvas y sombra plana (frente A)

**Primitivas (`engine/src/draw/svg.mjs`).**

- `smoothPath(points, { closed, tension, sharp })` devuelve el atributo `d` de un `path` que pasa
  por los puntos con curvas de Bézier cúbicas (Catmull-Rom convertida a Bézier). La tensión por
  defecto, `CURVE_TENSION`, la exporta el motor. `sharp` es la lista de índices que quedan como
  esquina. Solo usa los comandos `M`, `C`, `L` y `Z`.
- `roundedPath(points, r)` devuelve un contorno de lados rectos con las esquinas redondeadas con `Q`
  de radio `r`. Sirve para lo construido: edificios, ventanas, puertas y muebles.
- `part()` y `multiPart()` dibujan cada parte con tres elementos `path`, en este orden:
  1. relleno de la silueta con el tono base, sin trazo;
  2. sombra plana (D4, «sombra»);
  3. contorno de tinta (`stroke` `INK`, `fill="none"`, uniones y puntas redondas).

  Como mucho hay 2 rellenos por `g[data-part]` además de la tinta.
- **Sombra.** Es una media luna pegada al borde de la silueta, del lado contrario a la luz (la luz
  sigue arriba a la izquierda). Su ancho máximo es `CEL_WIDTH` × el lado mayor de la caja de la
  parte, y se afina hasta 0 en sus dos extremos. Se arma con los puntos del borde que miran a la
  sombra y esos mismos puntos desplazados hacia adentro por la normal. El color es
  `mix(base, sombra, CEL_SHADE)`, con los tonos `[claro, base, sombra]` de la paleta. El motor exporta
  `CEL_SHADE` (0 a 1) y `CEL_WIDTH`. Con `withCelShade(0, fn)` no se dibuja la sombra: un solo
  relleno por parte.
- `FACET_CONTRAST`, `withFacetContrast`, `facets` y `facetTone` desaparecen. Las pruebas que los
  usaban pasan a `CEL_SHADE` (A87).
- Nada de degradados, filtros, `clipPath` ni arcos `A` (A34 de la 0.1 no cambia). El radio de un
  `circle` sigue en 14 como máximo.

**Personas (`person.mjs`).**

- **Cabezas.** `circle` y `oval` son elipses de 4 Béziers. `square`, `tall_rect`, `trapezoid` y
  `triangle_down` se dibujan con `smoothPath` y esquinas muy redondeadas: la forma sigue siendo
  geométrica y marcada, pero sin vértices a la vista.
- **Extremidades.** Brazo, pierna y cuello son, cada uno, un solo `path` cerrado que se recalcula en
  cada fotograma. La línea central es una curva de Bézier que pasa por hombro, codo y muñeca (o cadera,
  rodilla y tobillo). Sobre ella se arma una cinta (`ribbon`) que se afina: en el codo o la rodilla
  queda en 0,9 del ancho de la raíz, y en la muñeca o el tobillo, en 0,75. Las puntas son redondas.
  Al doblarse, el codo y la rodilla son una curva, no un ángulo. Cada extremidad lleva su sombra
  (una franja del lado de la sombra) y su contorno. La raíz sigue escondida bajo el torso, y la mano
  y el pie siguen pegados al punto exacto de la muñeca y del tobillo, con las mismas cifras (A73 de
  la 0.1).
- **Mangas y pantalones cortos.** Siguen siendo cintas sobre la extremidad (`data-cloth`), con
  curvas.
- **Manos.** Mano de caricatura con 3 dedos visibles y pulgar, en `path`, dentro de
  `g[data-part="hand…"]`, con sus partes `fingers` y `thumb`. Hay tres formas (`open`, `fist` y
  `point`), que se muestran u ocultan como hoy (`pose.hand`). En reposo la mano está abierta y algo
  curvada.
- **Pies.** Zapato con puntera curva, suela plana y talón. La suela queda en el suelo como hoy.
- **Pelo, ropa y accesorios.** Cada peinado, prenda y accesorio se vuelve a dibujar con
  `smoothPath`, conservando la silueta y los colores de la 0.1. El pelo de atrás, la coleta, las
  trenzas, la melena, la falda y la punta de la bufanda se dibujan como grupos que pueden girar sobre
  su raíz (`k` propio), porque el movimiento secundario de D7 los mueve.

**Caras (`face.mjs`).**

- Ojos: elipses suaves con párpado curvo cuando hace falta, pupila en `circle` y brillo.
- Cejas: trazos curvos afinados en las puntas.
- Bocas: curvas abiertas para sonreír y fruncir, y formas cerradas suaves con lengua y dientes para
  la boca abierta.
- Las 11 caras de antes conservan lo que describe el catálogo. Las 6 nuevas se dibujan según su
  `description`.
- `blush` (`effects.mjs`) son dos óvalos `clothing.pink` mezclados con la piel al 50 %, sin
  contorno, bajo los ojos.

**Animales (`animal.mjs`).** El mismo tratamiento: cuerpo, cabeza, orejas y hocico con
`smoothPath`, y patas y cola como cintas afinadas con curvas. El pico del ave se queda anguloso,
pero con las puntas suavizadas.

**Escenario (`scenery.mjs`), objetos, efectos y globos.**

- Lo orgánico va con curvas `smoothPath`: árboles, pinos, arbustos, rocas, nubes, colinas, agua,
  arena, montañas, flores y hierba.
- Lo construido va con `roundedPath`, con un radio de esquina de 3 a 10 px: edificios, casas,
  ventanas, puertas, faroles, bancas, muebles, rampas, cercas y señales.
- La sombra plana es la misma de las partes.
- Los objetos (`items.mjs`) y los efectos (`effects.mjs`) también van con curvas: gotas, vapor,
  destellos, estrellas, polvo y líneas de velocidad.
- Las sombras de suelo bajo personajes y piezas pasan a ser elipses en `path`.
- Globos (`balloon.mjs`): el de diálogo es un rectángulo muy redondeado con la cola curva; el de
  pensamiento, una nube de bultos curvos con 3 círculos.
- Los ids del catálogo, sus capas y sus tamaños no cambian.

**Lámina (`TCIA_SHEET`).** Con `TCIA_SHEET` apuntando a una carpeta temporal fuera del repo,
`draw.test.mjs` escribe la lámina SVG: 9 emociones × 3 intensidades × 3 esqueletos, los 6
temperamentos en reposo, los 6 peinados con las 6 cabezas, poses con el codo y la rodilla doblados
90° o más, y las poses finales de `fall`. Es lo que revisa el usuario (A91).

### D5 · Tono: cuánto se exagera (frente B)

Cada tono da al motor su `exaggeration` (`X`) y su `cartoonEffects` desde el catálogo.

- **Aplastar y estirar.** Solo lo hacen `jump` (todas las variantes), `fall` (todas), `sit.flop`, el
  arranque y el frenado de `run`, y la toma de una reacción (D5, «Reacciones»). En todos ellos, lo que
  `sy` se aparta de 1 se multiplica por `X`. Con `comedy` (`X` = 1) las curvas de `jump`, `fall` y
  `flop` son las de la 0.1, y A35 de la 0.1 sigue valiendo.
- **Sin deformar el cuerpo.** `walk`, `talk`, `think`, `wave`, `point`, `give`, `pick_up`, `hug` y
  `sit.normal` no lo deforman: la raíz se queda en `sy` = 1. `comicEnvelope` y `ENVELOPE` desaparecen.
  La anticipación y el seguimiento de esas acciones se hacen con las articulaciones: un contramovimiento
  de inclinación, agacharse, cabeza o brazos antes del gesto, y un pequeño pasarse de largo después.
- **Efectos de emoción.** Se dibujan los efectos del nivel filtrados por `cartoonEffects`:
  - `all`: todos;
  - `intensity3`: los `cartoon` solo con intensidad 3;
  - `none`: ningún `cartoon`.

  Los `natural` siempre se dibujan, y su amplitud se multiplica por `max(X, 0.6)`.
- **Efectos de movimiento** (`data-fx`):

  | Tono | Efectos |
  |---|---|
  | `comedy` | Los de la 0.1 (A56 de la 0.1) |
  | `adventure` | `speed_lines` solo en `run.dash`, en `pick_up.snatch` y en los saltos acrobáticos. `dust`, `skid` y `dizzy` como en la 0.1. Sin el temblor antes de un salto alto |
  | `tender` y `drama` | Sin `speed_lines`, `skid` ni `dizzy`, y sin el temblor antes del salto. `dust` solo al aterrizar de un `jump` y en el impacto de un `fall`. Tras una caída, los ojos quedan cerrados 0,6 s en lugar de las estrellas |

- **Reacciones.** La pausa de A59 de la 0.1 se mantiene. Después, la toma se escala según la
  intensidad:
  - 1: solo la cabeza, los ojos y una inclinación de 3° o menos;
  - 2: el torso y los brazos, sin deformar la raíz;
  - 3: la toma completa de la 0.1, con aplastar y estirar multiplicado por `X`.

  En `comedy`, `surprised` y `scared` con intensidad 2 también hacen la toma completa.

### D6 · Temperamento y lenguaje corporal de la emoción (frente B)

El motor tiene una tabla por temperamento y otra por emoción. Las dos se aplican a toda pose: en
reposo, durante las acciones y en los tres esqueletos. Los números son del motor y se exportan para
las pruebas (`TEMPERAMENTS`, `EMOTION_BODY`). Los valores de abajo son orientativos; la prueba exige
las diferencias medibles de A95 y A96.

**Temperamento.** Cada uno fija la amplitud de los gestos (`amp`), el ritmo (`tempo`), la postura
de reposo, los tics y el paso:

| Id | `amp` | `tempo` | Postura en reposo | Tics y mirada | Paso |
|---|---|---|---|---|---|
| `energetic` | 1,25 | 1,25 | Erguido, brazos sueltos | Cambia el peso de pie cada 2–4 s, golpecito con el pie, mira a su alrededor a menudo | Despega más el pie (×1,2), rebota más (×1,3) |
| `calm` | 0,85 | 0,85 | Recto y quieto | Pocos tics (cada 6–10 s), respiración más lenta (×1,25), mirada fija | Rebote suave (×0,7) |
| `shy` | 0,7 | 0,9 | Cabeza baja (+6°), algo encogido, manos juntas delante | Baja la mirada y aparta los ojos | Pasos más cortos (×0,85), despega menos el pie |
| `grumpy` | 0,9 | 0,9 | Brazos cruzados, cabeza algo baja | Suspira (hombros abajo) y ladea la cabeza cada 5–8 s | Pesado: rebota menos (×0,6) y balancea poco los brazos (×0,6) |
| `proud` | 1,1 | 1 | Pecho afuera (inclinación −6°), mentón arriba (−6°), manos en la cadera | Se acomoda y vuelve a la pose cada 5–8 s | Balancea mucho los brazos (×1,3), pecho afuera |
| `clumsy` | 1,15 | 1,05 | Brazos algo abiertos y desparejos | Pierde el equilibrio un momento cada 4–7 s (se inclina ±7° y abre los brazos) | Desigual: una pierna sube más que la otra (×1,3 y ×0,9) y los brazos se balancean de forma irregular |

En perros y gatos, el temperamento mueve la cola (alta y moviéndose, baja o quieta), las orejas, la
altura de la cabeza y el ritmo del reposo. En el ave, la cola, la cabeza y el ritmo de los
saltitos.

**Emoción.** Cada emoción define una postura que se aplica con peso `k` = 0,5, 0,8 y 1 según la
intensidad:

| Emoción | Cuerpo | Paso |
|---|---|---|
| `happy` | Pecho arriba, cabeza arriba | Despega más el pie (×1,2), rebota más (×1,3), balancea más los brazos (×1,2) |
| `sad` | Inclinado hacia adelante (+8°), cabeza baja (+12°), brazos colgando | Despega menos el pie (×0,6), pasos más cortos (×0,8), casi sin balancear los brazos (×0,4) |
| `angry` | Inclinado hacia adelante (+6°), cabeza baja, puños | Pisada fuerte, brazos rígidos |
| `surprised` | Echado atrás, cabeza arriba, brazos algo abiertos | — |
| `scared` | Algo agachado, echado atrás, manos delante del pecho | Pasos cortos y rápidos |
| `determined` | Inclinado hacia adelante (+5°), mentón abajo, puños | Pasos largos (×1,1), balancea más los brazos |
| `tender` | Cabeza ladeada, manos juntas en el pecho (intensidad 2 o más) | Paso suave |
| `embarrassed` | Cabeza baja (+10°), hombros arriba, mano detrás de la cabeza (intensidad 2 o más) | Pasos cortos |
| `neutral` | Sin cambio | Sin cambio |

**Cómo se combinan.**

- Los factores del temperamento y de la emoción se multiplican, y las inclinaciones se suman. Todo
  tiene un tope: paso entre ×0,7 y ×1,2, despegue entre ×0,5 y ×1,4, balanceo entre ×0,3 y ×1,5,
  inclinación entre −12° y +16°.
- Prioridad sobre los brazos: la acción en curso, después la postura de la emoción con intensidad 2
  o más, después la postura de reposo del temperamento.
- El paso se modula dentro del cálculo de la marcha (`gait`): el largo del paso cambia el número de
  pasos, y los pies apoyados siguen fijos en el mundo. A77 de la 0.1 sigue valiendo.
- **Rodillas.** Ni el temperamento ni la emoción doblan la rodilla de la pierna apoyada en reposo ni
  al caminar, salvo `scared` (exclusión de A78 de la 0.1, que sigue). El encogimiento de `shy` y de
  `embarrassed` se hace con los hombros, la cabeza y la inclinación, no con las rodillas.

**Reposo vivo.** Reemplaza el punto 3 del anexo de comedia de la 0.1.

- La respiración ya no deforma el cuerpo entero: sube y baja el pecho (escala vertical del torso de
  1 ± 0,012 sobre la cadera) y mueve la cabeza 1–2 px. La raíz queda en `sy` = 1. El periodo sale de
  `breathPeriod` por el temperamento y la emoción (`sad` ×1,3, `scared` ×0,6).
- Parpadeo cada 2–5 s, como en la 0.1, salvo `shy` (1,5–3,5 s) y `calm` (3–6 s).
- Los tics son los del temperamento, no tres al azar.
- Todo es determinista: el generador con semilla de la 0.1.

### D7 · Mirada, escucha y movimiento secundario (frente B)

**A quién mira cada uno.** En cada fotograma, cada personaje en escena tiene un objetivo de mirada.
Se busca en este orden y gana el primero que exista:

1. **Quien habla** (tiene un globo en pantalla) mira al `target` de su beat. Si no tiene, mira al
   personaje en escena más cercano en la dirección en que mira; si no hay ninguno, al frente.
2. **Quien escucha** (en escena, sin acción propia, o en un beat de reacción sin `target`) mira a
   quien habla, desde 0,2 s después de que aparece el globo hasta 0,3 s después de que se va.
3. **Si alguien se mueve en el grupo en curso** (`walk`, `run`, `jump`, `fall`, `give`, `hug`, `point`
   o `pick_up`), los demás lo miran a él.
4. **Si no**, el calendario de miradas del temperamento.

**Cómo mira.**

- Las pupilas se desplazan hacia el objetivo. Si el objetivo queda detrás, miran hacia atrás.
- La cabeza gira hacia él hasta ±8°, según la diferencia de altura entre las dos cabezas.
- El cambio de mirada se mezcla en 0,25 s.
- El cuerpo no gira: la dirección en que mira el personaje sigue siendo la del estado (D8 de la 0.1).

**Por temperamento.** `shy` mira a quien habla 1,0 s y baja la mirada otros 1,0 s, alternando.
`grumpy` mira con los ojos y gira la cabeza la mitad. `proud` mira con el mentón alto.

**Asentir.** 0,3 s antes de que se vaya un globo, cada oyente con `happy`, `tender`, `neutral` o
`determined` asiente una vez: cabeza +8° y vuelta, en 0,45 s; con `sad` lo hace más despacio. `shy`
no asiente.

**Movimiento secundario.** El pelo de atrás (melena, coleta, trenzas, moño), la falda, la punta de
la bufanda, las orejas caídas del perro y las colas giran sobre su raíz:

- giro `θ = clamp(−kv·vx − ka·ax, −15°, 15°)`, donde `vx` y `ax` son la velocidad y la aceleración
  horizontales de la raíz del personaje en el mundo;
- después de aterrizar de un `jump`, un rebote amortiguado de 0,5 s.

`vx` y `ax` se calculan desde la línea de tiempo (la posición de la raíz en `t`, `t − 1/60` y
`t − 2/60`), nunca desde fotogramas ya dibujados. Así un fotograma suelto da lo mismo que en la
reproducción. Tras frenar una carrera, el giro vuelve a menos de 1° en 0,8 s.

### D8 · Caras con intensidad graduada (frente A y frente B)

- Intensidad 1 es una expresión natural y legible. La exigencia de caricatura desde la intensidad 1
  (A58 de la 0.1) se reemplaza por A90: cara de intensidad 1 distinta de `neutral` al menos un 10 % en
  ojos o boca, e intensidad 3 con otra cara (otro id) que la de intensidad 1 en toda emoción menos
  `neutral`.
- La transición de caras de A75 de la 0.1 sigue valiendo, y ahora también entre las 17 caras.

### D9 · Lo que pasa con la regla de comedia (frente D)

- «Comedy at all times» pasa a ser «Tone follows the story». Claude elige `meta.tone` según el pedido:
  - `comedy` si es para reír o si el pedido no dice nada;
  - `adventure` si hay retos, carreras o hazañas con emoción;
  - `tender` si es una historia de cariño, amistad o familia;
  - `drama` si hay pérdida, despedida o conflicto serio.

  Si el usuario pide un tono, se usa ese.
- Con `comedy` y `adventure`, cada escena lleva al menos un gag, como en la 0.1. Con `tender` y
  `drama` no se exige gag. El humor que aparezca es amable, y los finales pueden ser agridulces pero
  nunca crueles, oscuros ni de castigo.
- Siempre, con cualquier tono: apto para toda la familia, sin violencia real, sin burlas a grupos y
  nada solo para adultos. El terror se aproxima a `drama` (D2) y se avisa.
- El repaso del paso 6 del Workflow se hace por tono: el gag de cada escena con `comedy` o
  `adventure`, y el momento dramático de cada escena con `tender` o `drama` (quién siente qué y con
  qué beat se ve).

### D10 · Cámara automática (frente C)

**Qué es.** Una cámara 2D que se acerca y se desplaza: un centro `(cx, cy)` en coordenadas del
escenario y una escala `s`, de 1 a `MAX_CAMERA_SCALE` (1,8). Lo que se ve es el rectángulo
`[cx − 960/s, cy − 540/s, cx + 960/s, cy + 540/s]`, que nunca sale del escenario
`[0, 0, 1920, 1080]`: el centro se ajusta para que quede dentro. Con `s` = 1 se ve el escenario
entero, como en la 0.1.

**Árbol SVG.**

- La escena pasa a ser `g[data-scene]` con dos hijos:
  - `g[data-camera]`, el mundo: las capas `sky`, `far`, `ground`, `shadows`, `back`, `front`, `fx`,
    `cast` e `items`;
  - `g[data-layer="balloons"]`, en la pantalla, fuera de la cámara.
- La transformación del mundo es `translate(960,540) scale(s) translate(−cx,−cy)`.
- **Paralaje.** El cielo y la capa lejana se mueven menos. Llevan una transformación propia que
  compensa la del mundo, de modo que su centro se desplaza `PARALLAX_SKY` (0,25) y `PARALLAX_FAR`
  (0,55) del desplazamiento de la cámara, y su escala es `1 + (s − 1) × factor`. Con cualquier cámara
  válida, estas dos capas siguen cubriendo toda la pantalla (A107).

**Planos.** Antes de los globos, al construir la escena, el motor arma un plan de cámara por grupo de
beats. Para cada grupo hay un plano, una caja que encuadrar y un movimiento. El plano es el primero
que se cumpla de esta lista:

1. Un beat del grupo tiene `shot`: ese plano.
2. En el grupo hay un desplazamiento (`walk` o `run`; `jump` con `to`; `jump.cartwheel`), una
   entrada o salida de escena, un `fall`, un `jump` con `height: high`, o actúan o son destino 3
   personajes o más: `wide`.
3. Es un grupo de reacciones con una emoción de intensidad 3: `close` sobre quien reacciona. En
   `comedy` también con `surprised` o `scared` de intensidad 2.
4. El grupo tiene globo: `medium` sobre quien habla y su `target` (o el personaje en escena más
   cercano a 2 marcas o menos), en un plano de dos. Con `tender` o `drama`, si quien habla tiene una
   emoción de intensidad 2 o más, `close` sobre él.
5. Si no, se mantiene el plano anterior si los que actúan siguen cabiendo con su margen. Si no caben,
   `wide`.

**Encuadre.** La caja que encuadrar es la unión de las cajas de cuerpo de los personajes del plano,
muestreadas cada 1/15 s durante todo el grupo.

- Con globo, se le suma arriba el alto del globo más 60 px sobre la cabeza de quien habla.
- Se le da un margen de 80 px a cada lado (60 px en `close`).
- `s = min(scale del plano, 1920 / ancho, 1080 / alto)`, entre 1 y `MAX_CAMERA_SCALE`. El centro es
  el de la caja, ajustado al escenario.
- Si la cámara nueva se aparta de la actual menos del 6 % en escala y menos de 60 px en el centro, se
  queda la actual.

**Movimiento.** Siempre continuo, sin cortes. Cada movimiento empieza al inicio de su grupo y parte de
donde esté la cámara en ese momento. Con el plan armado, la cámara en `t` es una función pura de `t`.

- Acercarse a `close` dura 0,35 s con frenado suave (`comedy` y `adventure`), o 1,0 s con arranque y
  frenado suaves (`tender` y `drama`).
- Cualquier otro movimiento dura 0,8 s, con arranque y frenado suaves.
- Si el grupo es más corto que el movimiento, el movimiento sigue en el grupo siguiente.
- En cada fotograma a 60 fps, el centro avanza como mucho `MAX_CAMERA_STEP_PX` (40) y la escala
  cambia como mucho `MAX_CAMERA_SCALE_STEP` (0,06).

**Inicio y final de escena.**

- La escena empieza con la cámara ya en el encuadre de su primer grupo. El fundido desde negro tapa
  el cambio.
- Al terminar el último grupo, durante la cola de escena (`sceneTailSeconds`, 0,8 s), la cámara vuelve
  a `wide` en 0,6 s. Así, en `deciding` y en `ended` la cámara está en `wide` (`s` = 1, centro
  960,540), y el título se ve siempre en `wide`.

**Globos y composición.**

- Los globos se planean como en la 0.1, pero con las cajas pasadas a coordenadas de pantalla con la
  cámara de cada muestra.
- El texto mide siempre 40 px en pantalla, sea cual sea el plano.
- R2 de la 0.1, A67 y A79 (globo que no tapa cabezas, tope del cruce con cuerpos, cola corta hacia
  quien habla, dentro del lienzo) se miden en coordenadas de pantalla.
- `MAX_BODY_OVERLAP` y `MAX_TAIL_PX` siguen siendo constantes del motor, en unidades de pantalla.

**Coordenadas de las pruebas.**

| Coordenadas | Qué se mide |
|---|---|
| Del escenario, antes de la cámara | Uniones, continuidad de las articulaciones y pies que no patinan (A72–A78 de la 0.1) |
| De pantalla, después de la cámara | Composición (A66–A71 y A79 de la 0.1) y `data-tcia-boxes` |

**Ganchos.**

- `<html data-tcia-camera="cx,cy,s">` se actualiza siempre (`cx` y `cy` con 1 decimal, `s` con 3).
- `renderStill` (Node) incluye la cámara.
- `frame()` del `Player` no cambia. La cámara es del dibujo (`scene.mjs`), no de la lógica de
  `core.mjs`, salvo que `compileScene` copia `shot` en el beat compilado.

**Rendimiento.** Cambia una transformación por capa en cada fotograma. A50 de la 0.1 (menos de 12 ms)
sigue valiendo, ahora con cámara.

**Ajustes al implementar (2026-12-03, decididos por quien encarga con el informe del frente C).**
Prevalecen sobre lo de arriba donde lo contradigan.

- **El movimiento cabe en su grupo.** Un movimiento dura su tiempo nominal o el del grupo, si este es
  más corto; solo se alarga, en pasos de ×1,08, lo justo para respetar `MAX_CAMERA_STEP_PX` y
  `MAX_CAMERA_SCALE_STEP`. Ya no «sigue en el grupo siguiente»: así un grupo corto termina en su plano
  (A103, A104).
- **Margen del `close`.** Si con 60 px no se alcanza la escala del plano, el margen baja hasta
  `CAMERA_TIGHT_PX` (32 px de pantalla).
- **Cuerpos pegados al borde.** Si un cuerpo del grupo queda a menos de `CAMERA_EDGE_PX` (20 px) del
  lado o del techo del escenario, el grupo va en `wide`, porque más cerca no se cumple A105.
- **Histéresis.** No se aplica cuando el destino es `wide`; en un `shot` pedido, solo si la escala
  cambia 0,015 o menos; y siempre exige que la cámara actual siga conteniendo los cuerpos con 30 px de
  holgura.
- **Suelo de la cámara.** `cy` tiene un mínimo para que el pie de la capa lejana nunca suba por
  encima del suelo. Detrás del cielo va un fondo plano que, según lo medido, nunca se ve.
- **Regla 2 antes que la 3.** Se mantiene el orden de la lista: un grupo de reacciones de intensidad
  3 en el que actúan o son destino 3 personajes o más va en `wide`, para no dejar fuera de cuadro a
  quien miran. A104 se mide sobre los grupos a los que no les toca `wide` por la regla 2.
- **Gancho.** `data-tcia-camera` escribe los números sin ceros de sobra (`960,540,1`,
  `738.5,612,1.3`).

### D11 · Validador (frente D)

- Formato (V4 de la 0.1): `tcia` 1 o 2, con los mensajes de D1. Con `tcia: 1`, una fase nueva
  revisa, después del esquema, cada uso de lo nuevo y da `E_FORMAT` en su ruta.
- `E_CATALOG` (V10) cubre también `tone`, `temperament` y `shot`, con sus sugerencias y aproximaciones
  (D10.4 de la 0.1). Ejemplos:
  - «tierno» en `meta.tone` → `tender`;
  - «tímido» en `temperament` → `shy`;
  - «primer plano» en `shot` → `close`;
  - «terror» en `meta.tone` → aproximación a `drama`.
- `E_SHOT` es nuevo, con su fixture malo (A18 de la 0.1 exige uno por código).
- `E_REACTION` cambia el mensaje (D1).
- Las estadísticas, los caminos y los segundos (D9 y D10.5 de la 0.1) no cambian.
- `references/errors.md` explica `E_SHOT` y los mensajes nuevos de `E_FORMAT`.

### D12 · Motor y armador: formatos

- `engine/src/core.mjs`: `FORMAT = 1` se reemplaza por `FORMATS = [1, 2]`, y
  `ENGINE_VERSION = '0.2.0'`.
- `prepare` normaliza:
  - `meta.tone`: `comedy` por defecto;
  - `temperament`: el de su tipo por defecto;
  - `shot`: queda en el beat compilado.
- `engine/template.html`: `<meta name="tcia-format" content="1 2">` y
  `<meta name="tcia-engine" content="0.2.0">`.
- Armador (D11 de la 0.1, paso 3): `engineFormats(html)` lee la lista separada por espacios, y el
  formato del guion tiene que estar en ella. Si no, `E_ENGINE_FORMAT` con
  `Engine supports formats <lista con coma y espacio>; the script is format <M>.`.
- El fixture de prueba pasa a ser `engine-format-3.html` (`content="3"`) y da, con un guion del
  formato 1, `Engine supports formats 3; the script is format 1.`.
- `engine.html` puede pesar hasta **420 KB** (A40 de la 0.1 decía 350).

### D13 · Ejemplos (frente D, con los motores de A, B y C integrados)

Pasan a ser 6:

| Ejemplo | Idioma | `tcia` | Tono | Qué cambia |
|---|---|---|---|---|
| `rulo-salta-la-ciudad` | es | 2 | `comedy` | Temperamentos (Rulo `energetic`, más uno `grumpy` y uno `proud` en el resto del reparto). Intensidades revisadas: la 3 solo en el gag de cada escena. Al menos un `shot` |
| `rulo-and-the-mountain-race` | en | 2 | `adventure` | Temperamentos. Al menos un uso de `determined` |
| `test-people-actions` | es | 2 | `comedy` | Las 9 emociones con las 3 intensidades, los 6 temperamentos repartidos entre personas y los 3 planos |
| `test-animals-places` | en | 2 | `tender` | Temperamentos en perro, gato y ave (al menos `energetic`, `calm` y `shy`) |
| `test-flow-max` | pt | **1** | (comedia por defecto) | Nada: prueba que el formato 1 sigue sirviendo |
| **nuevo** | es | 2 | `drama` | Historia original (abajo) |

**El ejemplo nuevo.** Su `request.txt` va en español. Premisa: Lina, una niña tímida, se muda de
ciudad y tiene que despedirse de su amigo Tomás (niño enérgico), de don Aurelio, el cuidador gruñón
del parque, y de su perra Canela (tranquila). Requisitos:

- 3 a 5 escenas principales, 2 decisiones y 3 finales;
- usa `tender`, `embarrassed`, `determined` y `sad` con intensidades 1, 2 y 3;
- 3 temperamentos distintos o más;
- al menos 2 `shot: "close"` explícitos;
- finales agridulces o esperanzadores, ninguno oscuro ni cruel, sin violencia;
- puede tener humor amable, pero no se le exige gag;
- nombres inventados y slug en kebab-case que no nombre ninguna obra existente;
  `forbidden-terms.test.mjs` tiene que pasar.

**Cobertura.** Los 6 juntos cubren lo de A43 de la 0.1 más cada tono, temperamento, plano y emoción
× intensidad, al menos una vez (A111). Los 6 HTML se vuelven a armar con el motor integrado.

### D14 · Frentes, carpetas y propiedad de archivos

Cuatro frentes a la vez, cada uno en su carpeta hermana del repo (regla 4 del workspace), creada desde
`d34e437` con su rama:

| Frente | Carpeta y rama | Archivos que le pertenecen |
|---|---|---|
| **A · Dibujo** | `../tcia-dibujo`, `feat/0.2-dibujo` | `engine/src/draw/svg.mjs`, `person.mjs`, `animal.mjs`, `face.mjs`, `items.mjs`, `effects.mjs` (formas y dibujo de `blush`), `scenery.mjs`, `balloon.mjs` (forma). En `scene.mjs`, solo la sombra de suelo de las piezas y `fxGeometry` si cambian las medidas de la cabeza. `registry.mjs`: las caras y el efecto nuevos. Pruebas: `svg-rules`, `draw`, `catalog-coverage`, `helpers/svgcheck.mjs`, `helpers/joints.mjs`, `helpers/drawn.mjs` y las partes de `fluidity.test.mjs` de A72–A74 |
| **B · Actuación** | `../tcia-actuacion`, `feat/0.2-actuacion` | `engine/src/pose.mjs`. En `scene.mjs`: `emotionFx`, `rawPose`, `solvePose`, `updateFace` y lo nuevo de mirada, asentir y movimiento secundario. En `core.mjs`: `prepare` y `resolveLook` (tono y temperamento). Pruebas: `pose.test.mjs`, el resto de `fluidity.test.mjs` y un archivo nuevo, `acting.test.mjs` |
| **C · Cámara** | `../tcia-camara`, `feat/0.2-camara` | En `scene.mjs`: `buildSceneView` (árbol de cámara), `updateScene` (transformaciones de cámara, cajas en pantalla), `planBalloons` y `chooseBalloon` (en pantalla) y lo nuevo de plan de cámara. `dom.mjs`: `data-tcia-camera` y cajas. En `core.mjs`: `compileScene`, solo para copiar `shot`. Pruebas: `composition.test.mjs`, `browser.test.mjs` y un archivo nuevo, `camera.test.mjs` |
| **D · Contrato, validador, skill y ejemplos** | `../tcia-skill`, `feat/0.2-skill` | `scripts/` (validador y armador), `references/`, `SKILL.md`, `README.md`, `README.es.md`, `CLAUDE.md`, `plugin.json`, `package.json`, `marketplace.json`, `engine/template.html` (metas), `examples/*/*.tcia.json` y `request.txt` (no los HTML), y las pruebas de `tests/contract`, `tests/validator`, `tests/build`, `tests/examples`, `tests/repo` y `tests/engine/timing.test.mjs` |

**Fronteras entre frentes** (para que los parches se integren sin choques):

- **A–B, la pose.** B escribe en la pose y A lo dibuja. Si un campo no está, se dibuja como en la 0.1.
  Campos nuevos de la pose:
  - `chest` (escala vertical del torso sobre la cadera; sin él, 1);
  - `hairSwing`, `skirtSwing` y `scarfSwing` (grados de giro del pelo de atrás, de la falda y de la
    punta de la bufanda, cada uno sobre su raíz);
  - `earSwing` y `tailSwing` (grados que se suman a las orejas caídas y a la cola de perro, gato y
    ave);
  - `hand`, que puede valer `'open'`, `'fist'` o `'point'` (sin él, `'open'`).

  A no cambia ninguna pose y B no cambia ningún dibujo. La mirada (`face.look`) y el giro de cabeza
  (`head`) siguen siendo campos de la 0.1.
- **A–C, los globos.** `balloon.mjs` es de A, pero `balloonSize`, `balloonExtent`, `balloonLayout`,
  `balloonBoxes`, `placeBalloon` y `trackOffset` conservan su firma y su geometría de ubicación (tamaño
  del globo y punto de la cola). A cambia la forma; C les pasa cajas en coordenadas de pantalla desde
  `scene.mjs`. En `scene.mjs`, A solo toca `shadowNode` y la línea de la sombra de suelo de las piezas
  dentro de `buildSceneView`; el resto de `buildSceneView` es de C.
- **B–C, el tono y la mirada.** B normaliza en `prepare` `story.meta.tone` (id; por defecto
  `comedy`) y `story.characters[id].temperament`. C lee `story.meta.tone || 'comedy'`. C copia
  `shot` en el beat compilado (`compileScene`), con el mismo nombre. B calcula la mirada dentro de
  `solvePose`, que recibe el fotograma, y no dentro de `updateScene`.

Reglas de los frentes:

- **El contrato ya está escrito.** `catalog.json`, `script.schema.json`, `example.tcia.json` y este
  spec se copian en cada carpeta al crearla, junto con el cambio de formatos de `core.mjs`
  (`FORMATS = [1, 2]`, `ENGINE_VERSION = '0.2.0'`, `prepare` acepta 1 y 2, `story.format` es el
  del guion) y su prueba en `tests/engine/core.test.mjs`, idénticos en las cuatro carpetas. Ningún frente los cambia; si a uno le falta algo, para y
  lo pide.
- **Un frente no edita archivos de otro.** Si necesita algo de otro frente, deja un comentario
  `// TODO(0.2-<frente>)` en su propio código y lo informa.
- **Las funciones compartidas no se renombran.** En `scene.mjs` y `core.mjs` cada frente toca solo sus
  funciones. Las firmas que usan los otros (`solveActor`, `measureActor`, `rawPose`, `sampleScene`)
  no cambian de forma: se agregan campos, no se quitan.
- **Sin commits.** Al terminar, cada frente deja sus cambios sin confirmar en su carpeta. La
  integración se hace con parches (`git add -A` y `git diff --cached --binary` en la carpeta del
  frente, y `git apply --3way` en la rama de integración). Por eso no puede haber archivos generados a
  medias: `assets/engine.html` y los HTML de `examples/` los regenera la integración.
- **Pruebas.** Cada frente corre las de su área y deja anotado lo que falla por culpa de otro frente
  (por ejemplo, conteos del catálogo para A, B y C, que arregla D). Nada escribe dentro del repo:
  todo va a `os.tmpdir()`.
- **Capturas.** Solo el frente A, y quien integra para comparar el antes y el después. Solo de los
  ejemplos y de la lámina, en una carpeta temporal fuera del repo, borradas al terminar
  (decisión 4).
- **Sin dependencias**, solo `.mjs`, Node 22 o más nuevo (reglas fijas de `CLAUDE.md`).

### D15 · Documentación y versión (frente D)

- **SKILL.md, frontmatter** (exacto, fijado en `docs.test.mjs`):
  - `description` cambia «a 2D lowpoly cartoon animation» por «a 2D cartoon animation with smooth
    curved drawings, characters that act the story's mood».
  - Se mantienen los disparadores «lowpoly cartoon» y «caricatura lowpoly», y se agregan «animated
    short», «dibujo animado» y «cortometraje animado».
  - Sigue siendo ≤ 1.536 caracteres, sin comillas simples.
  - Los demás campos no cambian.
- **SKILL.md, cuerpo** (menos de 500 líneas):
  - «Hard rules»: la regla de tono de D9 en lugar de «Comedy at all times»; se mantiene lo de humor
    familiar y sin violencia.
  - Workflow, paso nuevo «Design the cast» (antes de componer): temperamento y aspecto de cada
    personaje según su papel.
  - Workflow, paso 6: pasa a «Review gags and acting» (D9). Además se revisa que cada cambio de
    emoción tenga motivo y que la 3 se use poco: en `comedy`, para el gag; en los otros tonos, como
    mucho una por escena.
  - «Files to read» incluye `references/acting-guide.md`.
- **`references/acting-guide.md`** (nuevo, en inglés):
  - cómo elegir el tono;
  - tabla de temperamentos con lo que muestra el motor;
  - las intensidades (1 natural, 2 clara, 3 caricatura) y las 9 emociones con su cuerpo y su paso;
  - arcos de emoción a lo largo de las escenas;
  - quién mira a quién (es automático);
  - los planos: cuándo pedir `shot` y cuándo dejar que la cámara elija.

  Todos los ids que cita existen en el catálogo.
- **Otras referencias.**
  - `script-format.md`: formato 2.
  - `catalog-guide.md`: tonos, temperamentos, planos y las emociones nuevas.
  - `comedy-guide.md`: queda para `comedy` y `adventure`; se actualizan las intensidades de su tabla
    (por ejemplo, `jaw_drop` ahora es intensidad 3).
  - `story-craft.md`: el tono en las decisiones y los finales.
  - `report.md`: el informe da el tono, el temperamento de cada personaje y, por escena, el gag
    (`comedy` y `adventure`) o el momento dramático (`tender` y `drama`).
- **README.md y README.es.md.**
  - Describen el estilo con palabras propias: «flat cartoon with smooth curved outlines and one flat
    shadow per part» y «caricatura plana de contornos curvos y suaves, con una sombra plana por
    parte».
  - Explican tono, temperamento y cámara.
  - Siguen con la misma cantidad de `##`, en el mismo orden, y con los cuatro comandos de
    instalación.
  - `docs.test.mjs` pasa a buscar «smooth curved outlines» y «contornos curvos».
- **`CLAUDE.md`** (en inglés):
  - la regla de estilo pasa a «flat cartoon with smooth curved outlines, well-joined parts and one flat
    shadow per part, no gradients, acting that follows the story's tone»;
  - «Comedy at all times» pasa a la regla de tono de D9;
  - la tabla «Where to look» suma este spec para dibujo, actuación, cámara y formato.
- **Versión 0.2.0** en:
  - `plugins/tcia/.claude-plugin/plugin.json`: la `description` sin «lowpoly» («Interactive 2D
    cartoon animations…»), y `keywords` con `cartoon` en lugar de `lowpoly`;
  - `package.json`: la `description` sin «lowpoly»;
  - `.claude-plugin/marketplace.json`: las descripciones sin «lowpoly», y `tags` con `cartoon`;
  - `layout.test.mjs` se actualiza para que coincida.
- **Prompts de prueba.** `tests/repo/fixtures/prompts/es-drama.txt`, nuevo: un pedido de historia
  de despedida, en español, sin tono explícito.

---

## 4. Contrato

No hay API. El contrato es el del guion y el del catálogo: D1, D2 y D3. La interfaz motor ↔ armador
cambia en `tcia-format`, que pasa a ser una lista (D12).

## 5. Bocetos

No hay pantallas nuevas: título, decisiones y final se ven como en la 0.1, siempre en `wide`. Encuadres
de referencia para un diálogo de dos personajes, en `left` y `center`:

```
wide (s = 1)                         medium (s ≈ 1,3)                    close (s ≈ 1,75)
┌──────────────────────────────┐     ┌──────────────────────────────┐   ┌──────────────────────────────┐
│   (globo)                    │     │      (globo más grande        │   │         ( ¡¿Qué?! )          │
│    o     o                   │     │       en el mundo, igual      │   │            .--.              │
│   /|\   /|\        árbol     │     │       de 40 px en pantalla)   │   │           ( oo )             │
│   / \   / \                  │     │     O        O                │   │            \__/              │
│______________________________│     │    /|\      /|\               │   │           /|  |\             │
                                      │____/_\______/_\______________ │   └──────────────────────────────┘
                                      └──────────────────────────────┘
```

En celular no hay diseño propio (decisión de la 0.1): el lienzo se escala con franjas.

## 6. Archivos

**Contrato (los escribe quien encarga, antes de los frentes):**

| Archivo | Cambio |
|---|---|
| `plugins/tcia/skills/tcia/contract/catalog.json` | D2 |
| `plugins/tcia/skills/tcia/contract/script.schema.json` | D3 |
| `plugins/tcia/skills/tcia/contract/example.tcia.json` | Formato 2 sin cambiar las duraciones (D3) |
| `engine/src/core.mjs` y `tests/engine/core.test.mjs` | `FORMATS = [1, 2]` y `ENGINE_VERSION` (D12), para que los cuatro frentes puedan leer el formato 2 desde el principio |
| `specs/shared/2026-12-03/00_actuacion-curvas-camara.md` | Este spec |

**Frentes:** los archivos de cada uno están en D14. Archivos nuevos:

- `plugins/tcia/skills/tcia/references/acting-guide.md`
- `tests/engine/acting.test.mjs` y `tests/engine/camera.test.mjs`
- `tests/validator/fixtures/bad/E_SHOT__two-shots.{tcia,expect}.json`
- los fixtures de `E_FORMAT` (uno con `tone` en `tcia: 1` y otro con `tcia: 3`) y el fixture de
  `E_REACTION` actualizado
- `tests/build/fixtures/engine-format-3.html`, que reemplaza a `engine-format-2.html`
- `tests/repo/fixtures/prompts/es-drama.txt`
- `examples/<slug-nuevo>/{<slug>.tcia.json, <slug>.html, request.txt}`

**Integración:** `assets/engine.html` (`npm run build:engine`) y los 6 `examples/*/*.html`
(`npm run build:examples`). `layout.test.mjs` suma este spec a `EXACT`.

## 7. Antes de desplegar

- Nada se despliega: TCIA no corre en servidores. Publicar es subir a `SOLARE-TI/tcia`, que es
  **público**, crear la etiqueta `v0.2.0` y el release con `tcia-skill.zip` (D20 de la 0.1). Se hace
  solo con aprobación expresa del usuario, después de la auditoría y de su revisión visual.
- Orden: integración en `feat/0.2-actuacion-curvas-camara` → `npm test` completo → `claude plugin
  validate . --strict` y `claude plugin validate ./plugins/tcia --strict` → auditoría → revisión del
  usuario → commit y PR (solo si el usuario lo pide) → release.
- **Volver atrás.** Mientras no se mezcle, `main` sigue en la 0.1.0. Ya publicada, los usuarios que
  fijaron la 0.1.0 siguen en ella, y se puede publicar una 0.2.1 que revierta.
- Los guiones del formato 1 que tengan los usuarios siguen validando y armándose (A84). Se verán con
  el dibujo nuevo.

## 8. Criterios de aceptación

«Pasa» = código de salida 0, desde la raíz del repo. Los criterios de la 0.1 siguen vigentes salvo
los que este spec reemplaza o cambia (tabla al final).

**Contrato y validador**

- **A80.** El catálogo tiene 9 emociones, 17 caras, 16 efectos (cada uno con `register` `natural` o
  `cartoon`), 4 tonos con `exaggeration`, `cartoonEffects` y `gagEveryScene` de D2, 6 temperamentos,
  3 planos con `scale`, un `temperament` válido en cada tipo y 43 aproximaciones. Los alias son únicos
  en cada ámbito, incluidos los nuevos, y los demás conteos de la 0.1 no cambian.
  `tests/contract/catalog.test.mjs` pasa.
- **A81.** El esquema acepta `tcia` 1 y 2, y `meta.tone`, `characters[].temperament` y `beat.shot`
  opcionales, usando solo las palabras clave de D10.2 de la 0.1. El ejemplo del contrato es del
  formato 2, valida con `OK:` y da las cifras de D9 de la 0.1 (±0,01). `schema.test.mjs`,
  `outcomes.test.mjs` y `timing.test.mjs` pasan.
- **A82.** Con `tcia: 1`, cada uno de estos casos da `E_FORMAT` en la ruta indicada, con el mensaje
  de D1:

  | Caso | Ruta |
  |---|---|
  | `tone` | `/meta/tone` |
  | `temperament` | `/characters/<i>/temperament` |
  | `shot` | ruta del beat + `/shot` |
  | `emotion: "tender"` en un beat | ruta del beat + `/emotion` |
  | `emotion: "tender"` en el reparto | `/scenes/<i>/cast/<j>/emotion` |

  `tcia: 3` da `Unsupported format: "tcia" must be 1 or 2 (found 3).` en `/tcia`. Hay fixtures malos
  para estos casos y `rules.test.mjs` pasa.
- **A83.**
  - Dos beats de un mismo grupo con `shot` dan `E_SHOT` en el segundo.
  - Un beat de reacción con `shot` valida.
  - `meta.tone: "tierno"` da `E_SCHEMA` o `E_CATALOG` con sugerencia `tender`.
  - `temperament: "timido"` sugiere `shy`.
  - `shot: "primer plano"` sugiere `close`.
  - `meta.tone: "terror"` da `approximation.to = {"tone": "drama"}`.

  `suggest.test.mjs` y `rules.test.mjs` pasan.
- **A84.** Los guiones del formato 1 siguen sirviendo. Los fixtures buenos de la 0.1, el ejemplo
  `test-flow-max` y el ejemplo del contrato tal como estaba en `d34e437` validan sin errores y con las
  mismas estadísticas y segundos que en la 0.1, y se arman.
- **A85.** `engine.html` declara `tcia-format` `1 2` y `tcia-engine` `0.2.0`, y pesa 420 KB o menos.
  Con el motor de prueba `engine-format-3.html`, un guion del formato 1 da `E_ENGINE_FORMAT` con el
  mensaje de D12 y no se escribe nada. `build.test.mjs` y `build-sync.test.mjs` pasan.

**Dibujo**

- **A86.** En los dibujos de la cobertura (A33 de la 0.1) y en los fotogramas de todos los caminos
  cada 1/15 s:
  - Dentro de un personaje, una cara, un objeto, un efecto o un globo no hay ningún `polygon` ni
    `polyline`. Toda silueta es un `path`, y las siluetas de personajes y caras tienen al menos un
    segmento `C` o `Q`.
  - En las piezas del escenario no hay `polygon`. Las orgánicas de D4 tienen segmentos `C` o `Q`, y
    las construidas tienen las esquinas redondeadas con `Q` o `C`.

  `svg-rules.test.mjs` pasa.
- **A87.** Sombra plana:
  - El motor exporta `CEL_SHADE` (entre 0 y 1) y `CEL_WIDTH`.
  - Cada `g[data-part]` tiene como mucho 2 rellenos además de la tinta.
  - Con `withCelShade(0)`, un solo relleno.
  - El relleno de la sombra es `mix(base, sombra, CEL_SHADE)`.
  - El centroide de la sombra queda del lado contrario a la luz respecto del centroide de la parte
    (producto con `(0,6; 0,8)` mayor que 0).
  - No hay degradados (A34 de la 0.1).

  `draw.test.mjs` y `svg-rules.test.mjs` pasan, y la prueba imprime `CEL_SHADE` y `CEL_WIDTH`.
- **A88.** Extremidades:
  - Brazo, pierna, cuello, cola y patas son, en cada fotograma, un solo `path` cerrado de silueta
    (con su sombra y su contorno).
  - Su ancho en la raíz es al menos 1,15 veces su ancho en la punta.
  - Al aplanar el contorno con la precisión con que se escribe, ningún giro entre segmentos seguidos
    pasa de 40°, salvo en las dos puntas redondas.
  - Las uniones de A72 y A73 de la 0.1 siguen valiendo.

  `fluidity.test.mjs` o `svg-rules.test.mjs` pasan.
- **A89.** Las manos de las personas tienen las formas `open`, `fist` y `point`, y las partes
  `fingers` y `thumb` en `path`. Los zapatos tienen puntera curva y suela en el suelo (A69 de la 0.1
  sigue). `draw.test.mjs` pasa.
- **A90.** Caras:
  - Para cada emoción distinta de `neutral` y en los 3 esqueletos, la cara de intensidad 1 cambia el
    alto o el ancho de los ojos o de la boca al menos un 10 % respecto de `neutral`.
  - La cara de intensidad 3 tiene otro id que la de intensidad 1.
  - Las 17 caras se dibujan con curvas.

  `draw.test.mjs` pasa.
- **A91.** (Manual, usuario) La lámina de D4, generada con `TCIA_SHEET` en una carpeta temporal y
  revisada por el usuario, muestra:
  - siluetas curvas sin vértices a la vista, codos y rodillas doblados en curva, manos con dedos y
    una sombra plana por parte, sin costuras;
  - la intensidad 1 natural y la 3 de caricatura;
  - los 6 temperamentos distinguibles en reposo.

  La lámina se borra después.

**Actuación**

- **A92.** Exageración por tono. Para `jump` (todas), `fall` (todas) y `sit.flop`, en los 3
  esqueletos:
  - con `comedy`, A35 de la 0.1 sigue igual;
  - con `adventure`, `tender` y `drama`, lo que más se aparta `sy` de 1 es `X` × lo que se aparta con
    `comedy`, ±0,01;
  - `|sx·sy − 1| ≤ 0,05` siempre.

  `pose.test.mjs` pasa.
- **A93.** Sin deformar el cuerpo en los gestos. En `walk` (todas), `talk`, `think`, `wave`, `point`,
  `give`, `pick_up`, `hug` y `sit.normal`, en los 3 esqueletos, en todos los tonos y muestreando a
  60 fps, `sy` de la raíz queda en [0,985; 1,015]. En el primer 25 % de cada una, alguna articulación
  se mueve 3° o más (o `crouch` 0,02 o más): hay anticipación. Este criterio reemplaza a A55 (a)–(c)
  de la 0.1; A55 (d) y (e) siguen. `pose.test.mjs` pasa.
- **A94.** Efectos por tono:
  - Para cada tono, emoción e intensidad, los efectos que se dibujan son los del nivel filtrados por
    `cartoonEffects` (D5), y los `natural` aparecen siempre.
  - Con `comedy`, los efectos de movimiento son los de A56 de la 0.1.
  - Con `tender` y `drama`, en los fotogramas no aparece `speed_lines`, `skid` ni `dizzy`, y `dust`
    solo al aterrizar de un `jump` o en el impacto de un `fall`.
  - Con `adventure`, `speed_lines` solo aparece en `run.dash`, en `pick_up.snatch` o en un salto
    acrobático.

  `acting.test.mjs` y `draw.test.mjs` pasan.
- **A95.** Cuerpo de la emoción. Para cada emoción distinta de `neutral`, con intensidad 2, en reposo
  (10 s a 60 fps) y al caminar 2 marcas:
  - persona, en reposo: la inclinación o la cabeza se aparta de `neutral` 4° o más, o algún ángulo de
    brazo 10° o más;
  - persona, al caminar: `sad` despega el pie como mucho 0,75 veces lo de `neutral` y balancea los
    brazos como mucho 0,6 veces; `happy` rebota al menos 1,15 veces; `angry` y `determined` se
    inclinan 4° o más; `scared` agacha `crouch` 0,04 o más; `embarrassed` baja la cabeza 6° o más;
  - perro, gato y ave: la cola o la cabeza se apartan de `neutral` 8° o más.

  `acting.test.mjs` pasa.
- **A96.** Temperamento. Para cada esqueleto y cada temperamento, 10 s de reposo y 2 marcas de
  caminata, con emoción `neutral`:
  - `energetic` hace al menos 1,5 veces los tics de `calm`, y despega el pie al caminar al menos 1,1
    veces lo de `calm`;
  - `calm` hace como mucho 2 tics, y su periodo de respiración es al menos 1,15 veces el de
    `energetic`;
  - `shy` lleva la cabeza 4° o más abajo que `calm`, y sus pasos son como mucho 0,9 veces los de
    `calm` (más pasos en la misma distancia);
  - `grumpy`, en persona, tiene las dos muñecas delante del pecho, dentro del ancho del torso (brazos
    cruzados);
  - `proud` se inclina −4° o más y tiene la cabeza −4° o más;
  - `clumsy` hace al menos un tambaleo (inclinación de 5° o más que vuelve), y el despegue de sus dos
    piernas difiere un 20 % o más.

  En perro, gato y ave, la cola o la cabeza de `energetic`, `shy` y `calm` difieren entre sí 8° o
  más. `acting.test.mjs` pasa, e imprime los valores de `TEMPERAMENTS`.
- **A97.** Reposo vivo. Reemplaza A57 de la 0.1. Un personaje sin beat durante 10 s, en cada esqueleto
  y a 60 fps:
  - la raíz queda en `sy` = 1;
  - el pecho o la cabeza oscilan con el periodo de respiración de D6;
  - parpadea al menos 2 veces;
  - si nadie habla, mira en al menos 2 direcciones;
  - hace los tics de su temperamento;
  - dos corridas dan los mismos fotogramas.

  `pose.test.mjs` o `acting.test.mjs` pasan.
- **A98.** Mirada. En los 6 ejemplos y en todos los caminos, cada 1/15 s, cuando un globo de diálogo
  lleva 0,3 s o más en pantalla:
  - cada oyente en escena sin acción propia tiene las pupilas hacia el lado de quien habla, en
    pantalla y teniendo en cuenta hacia dónde mira; se exceptúa `shy` en su fase de mirar abajo;
  - quien habla mira hacia su `target` cuando lo tiene.

  `acting.test.mjs` pasa.
- **A99.** Movimiento secundario. Tras el frenado de cada `run` y el aterrizaje de cada `jump` de los
  ejemplos:
  - el giro del pelo de atrás, la falda y la cola se aparta de 0 al menos 3° y vuelve a menos de 1°
    en 0,8 s;
  - dos dibujos del mismo instante, uno suelto y otro en reproducción, dan los mismos números;
  - A76 de la 0.1 sigue valiendo.

  `acting.test.mjs` y `fluidity.test.mjs` pasan.
- **A100.** La pausa antes de la reacción (A59 de la 0.1) y la mezcla de caras (A75 de la 0.1) siguen
  valiendo con las 9 emociones y en los 6 ejemplos. `pose.test.mjs` y `fluidity.test.mjs` pasan.

**Cámara**

- **A101.** `<html>` lleva `data-tcia-camera="cx,cy,s"`. Con `#tcia=stop:title`, `stop:deciding@n` y
  `stop:ended` vale `960,540,1` (±0,5 en el centro y ±0,001 en la escala). `browser.test.mjs` pasa.
- **A102.** En cada escena de cada camino, en `t = duración − 0,15 s` la cámara está en `s ≤ 1,001`.
  `camera.test.mjs` pasa.
- **A103.** Para cada beat con `shot` de los 6 ejemplos y del ejemplo del contrato, al terminar el
  movimiento (o al final del grupo, si es más corto):
  - `s` está a ±0,02 del `scale` del plano o de la escala máxima que permite su caja (la prueba
    imprime cuál);
  - los personajes del plano están enteros en pantalla.

  `camera.test.mjs` pasa.
- **A104.** Planos automáticos en los ejemplos, sin `shot` explícito:
  - todo grupo con desplazamiento, `fall` o salto alto se ve con `s` = 1 (±0,001) una vez terminado
    el movimiento;
  - todo grupo de reacción con intensidad 3 que dura 0,6 s o más, y al que la regla 2 de D10 no
    manda a `wide`, llega a `s` ≥ 1,5;
  - en los ejemplos hay al menos 5 grupos con globo en `medium` (`s` entre 1,15 y 1,45).

  `camera.test.mjs` pasa, e imprime cuántos grupos hay de cada plano.
- **A105.** Siempre que `s` > 1, la vista queda dentro de `[0, 0, 1920, 1080]`. Terminado el
  movimiento, los cuerpos de quienes actúan en el grupo y la cabeza de quien habla quedan dentro de
  la pantalla con 20 px de margen o más. `camera.test.mjs` pasa.
- **A106.** Continuidad, a 60 fps dentro de cada escena:
  - entre dos fotogramas, `|Δcx|` y `|Δcy|` no pasan de `MAX_CAMERA_STEP_PX` y `|Δs|` no pasa de
    `MAX_CAMERA_SCALE_STEP`;
  - `cx`, `cy` y `s` pasan la prueba de picos de A76 de la 0.1.

  `camera.test.mjs` pasa e imprime las constantes.
- **A107.** Paralaje: el motor exporta `PARALLAX_SKY` y `PARALLAX_FAR`. Para muestras de cámara en los
  extremos (cada esquina con `s` = `MAX_CAMERA_SCALE`), las capas `sky` y `far` cubren la pantalla
  entera, sin franjas vacías en los bordes. `camera.test.mjs` pasa.
- **A108.** Composición con cámara. A66–A71 y A79 de la 0.1 pasan en coordenadas de pantalla, y el
  texto de los globos mide 40 px en pantalla con cualquier `s`. A72–A78 de la 0.1 pasan en
  coordenadas del escenario. `composition.test.mjs`, `fluidity.test.mjs` y `browser.test.mjs` pasan.
- **A109.** En modo automático a 1920×1080, `data-tcia-frame-ms` es menor que 12 en
  `test-people-actions` y en el ejemplo nuevo, en la máquina del auditor (se anota cuál).

**Ejemplos, skill y documentos**

- **A110.** `examples/` tiene exactamente 6 carpetas.
  - Idiomas: tres `es`, dos `en` y uno `pt`.
  - `test-flow-max` es `tcia: 1` y los otros cinco son `tcia: 2`, con los tonos de D13.
  - Cada guion valida, y armarlo da un HTML idéntico al confirmado.

  `examples.test.mjs` pasa.
- **A111.** Los 6 ejemplos juntos cubren A43 de la 0.1 y además cada tono, cada temperamento (cada
  uno en una persona al menos), cada plano y cada emoción × intensidad. `coverage.test.mjs` pasa.
- **A112.** El ejemplo nuevo cumple D13: `request.txt` en español, escenas, decisiones y finales,
  emociones e intensidades, temperamentos y planos. `coverage.test.mjs` comprueba lo que se puede
  contar. El auditor lo lee entero y confirma:
  - que los movimientos y expresiones siguen el relato;
  - que ningún final es oscuro ni cruel;
  - que no hay violencia;
  - que no nombra obras existentes.
- **A113.** SKILL.md:
  - frontmatter exactamente de D15;
  - menos de 500 líneas;
  - la regla de tono en «Hard rules»;
  - los pasos «Design the cast» y «Review gags and acting» en el Workflow;
  - `acting-guide.md` citado con `${CLAUDE_SKILL_DIR}` en «Files to read»;
  - siguen siendo dos las órdenes de terminal.

  `docs.test.mjs` pasa.
- **A114.** `references/acting-guide.md` existe, en inglés, con las secciones de D15, y todos los ids
  que cita están en `catalog.json`. `docs.test.mjs` lo comprueba con la lista de `REFERENCES`
  ampliada.
- **A115.** `report.md` pide el tono, el temperamento de cada personaje y, por escena, el gag o el
  momento dramático según el tono. `docs.test.mjs` pasa.
- **A116.** README, CLAUDE.md, `plugin.json`, `package.json` y `marketplace.json` son los de D15,
  versión `0.2.0`. `layout.test.mjs`, `docs.test.mjs` y `forbidden-terms.test.mjs` pasan.
- **A117.** `npm test` pasa entero, con Chrome disponible, sobre la rama integrada.
  `claude plugin validate . --strict` y `claude plugin validate ./plugins/tcia --strict` terminan en
  `Validation passed`.
- **A118.** (Manual, usuario) Revisión visual de los 6 ejemplos a 1280×720 y 1920×1080 con la lista
  de §9.
- **A119.** (Manual) Con `claude --plugin-dir ./plugins/tcia` y `es-drama.txt`:
  - Claude elige `drama` o `tender`;
  - pone un temperamento a cada personaje;
  - no exige gag en cada escena;
  - el informe da el tono, los temperamentos y el momento dramático de cada escena.

  Con `es-completo`, el tono sigue siendo `comedy` y cada escena tiene su gag.

**Criterios de la 0.1 que cambian**

| 0.1 | Ahora |
|---|---|
| A8 | Frontmatter de D15 (A113) |
| A15 | Conteos de A80 |
| A30 | Lista de formatos (A85) |
| A35 | Vale con `comedy`; los otros tonos, A92 |
| A40 | 420 KB (A85) |
| A41, A42 | 6 ejemplos (A110) |
| A43 | Ampliada (A111) |
| A48 | Siluetas curvas con sombra plana en lugar de «facetado leve»; capturas también en `medium` y `close` |
| A55 (a)–(c) | A93 |
| A56 | Vale con `comedy`; los otros tonos, A94 |
| A57 | A97 |
| A58 | A90 y A91 |
| A62–A65 | Gag por escena solo con `comedy` y `adventure` (D9); el auditor recorre los 5 ejemplos con esos tonos y el ejemplo nuevo por su momento dramático |
| A66–A71, A79 | En coordenadas de pantalla (A108) |
| A74 | A87 |

---

## 9. Auditoría y entrega

Se llena al terminar; no se escribe por adelantado. El auditor anota además el valor de cada
constante que imprimen las pruebas:

- de la 0.1: `MAX_BODY_OVERLAP`, `BLEND_MS`, `MAX_JOINT_STEP_PX`, `SPIKE_RATIO`, `SPIKE_MIN_PX`, el
  tope del pie apoyado, `MAX_REST_KNEE_DEG`, `TURN_HOP_S` y `MAX_TAIL_PX`;
- nuevas: `CEL_SHADE`, `CEL_WIDTH`, `CURVE_TENSION`, `MAX_CAMERA_SCALE`, `MAX_CAMERA_STEP_PX`,
  `MAX_CAMERA_SCALE_STEP`, `PARALLAX_SKY`, `PARALLAX_FAR` y los de `TEMPERAMENTS`.

Lista de revisión visual para el usuario (A118), que se completa con los nombres de los ejemplos al
integrar:

1. **Título de cada ejemplo.** El reparto en fila, con curvas, sin vértices a la vista, manos con
   dedos.
2. **Diálogo.** La cámara se acerca a quien habla y a quien escucha. Los oyentes miran a quien habla y
   asienten. El globo no tapa caras.
3. **Reacción de intensidad 3** (comedia). Primer plano rápido y la toma con efectos.
4. **Carrera y salto.** La cámara se abre. El pelo, la falda y la cola siguen el movimiento.
5. **Ejemplo de drama.** Movimientos lentos y contenidos, sin efectos de caricatura. Primeros planos
   suaves en los momentos emotivos.
6. **Temperamentos.** El tímido baja la mirada, el gruñón cruza los brazos, el orgulloso saca pecho y
   el torpe se tambalea.
7. **Decisiones y final.** La cámara abierta, los botones como en la 0.1.
