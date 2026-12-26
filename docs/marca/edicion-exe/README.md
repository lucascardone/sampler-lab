# Sampler Lab.exe (edición especial)

**La idea:** la app como un sistema operativo de otra internet, proyectado en la pantalla de un
recital. El nombre no cambia: se le suma `.exe`, como si fuera un programa que encontraste en una
compu vieja. Vive en su propia rama, `se-ninajirachi`, y abre directo así; en **Ajustes → Estilo** se
vuelve al Clásico, que queda como estaba.

![El Estudio en la edición .exe](estudio.jpg)

## Reglas

| Pieza | Qué es |
|---|---|
| Blanco `#FFFFFF` y el color del lugar | Casi todo. Sin fondo, negro `#000000`. Lo elegido invierte tinta y papel. |
| Rojo alarma `#FF2A1C` | Parar y errores. Nunca como adorno. |
| Azul escritorio `#2B45FF` | Selección, sombra dura de los diálogos, avisos. |
| Títulos | Times New Roman Bold **estirada** a lo alto. |
| Interfaz | Tahoma. Las dos letras ya vienen con Windows. |
| Formas | Esquinas rectas, borde de 1 px, trama de puntos. Sin brillos ni degradés. |

Evitar: neón cyberpunk, ciudades futuristas, renders 3D genéricos y degradés violeta.

`icono-exe.svg` es el ícono de la edición para redes o itch.io. El ícono de la app instalada no cambia.

## Un sonido, no una canción

La primera pantalla pide **un sonido**. Lo recorta, lo afina y lo deja en el piano roll con un ritmo
simple abajo (`app/src/features/onesound/`). No escribe la melodía ni arma el tema: la gracia es
probar.

Apenas lo recibe, **la app arranca sola con las visuales**: el nombre del sonido gigante, el sonido con el
ritmo y, a los cuatro compases, el primer drop. Al cerrar queda el Estudio con todo listo. Es el momento más
importante del regalo: que no vuelva a terminar en una pantalla de trabajo. Si el archivo se llama
`audio_final_03`, dice "Tu sonido" (`niceName.ts`).

**Accidente** (`studio/accident.ts`), que es solo de esta edición, le hace algo **a tu sonido**, no a los pasos: sale al revés, se traba, se
queda sin pilas o queda en pedacitos. El audio original no se toca y "Dejarlo como era" lo devuelve.

![Dame un sonido](un-sonido.jpg)

## Las visuales

Todas dibujan la canción abierta: sus sonidos, pasos, notas y nombre. No hay videos ni imágenes
adentro, se generan en el momento (`app/src/features/visuals/`).

**Primero el momento, después el dibujo.** `director.ts` lee la canción por adelantado y sabe dónde cae
el drop. Todas las escenas pasan por lo mismo:

| Momento | Qué se ve |
|---|---|
| Play | La compu arranca: una marca, la canción como código, su nombre gigante. |
| Subida (último compás) | La escena se frena y se achica. |
| Justo antes del drop | Casi todo negro, un marco fino y la paloma esperando. |
| Drop | Todo junto, a pantalla llena. Después afloja en dos compases. |
| Dos compases o más sin bombo | Un solo dibujo quieto sobre rosa pálido. |
| Silencio | La imagen se cierra en una línea y queda un cursor. |

![Del arranque al drop](momentos.jpg)

**Lugares, no pantallas.** La primera versión eran líneas sobre negro, "computadora vieja" en general, y se
notaba la imitación. Sus videos son otra cosa: luz de día, mar, pasto, cielo, fotos de cámara barata y
palabras en tipografías mezcladas. Por eso las escenas son lugares pintados píxel por píxel (`land.ts`), y
todo lo que se mueve es la canción.

| | |
|---|---|
| ![](cielo.jpg) **Cielo.** Fondo de pantalla y palabras que no entran. | ![](mar.jpg) **Mar.** Cada bombo trae una ola. |
| ![](pasto.jpg) **Pasto.** Cada golpe hace crecer una flor; el drop, un montón. | ![](cables.jpg) **Cables.** De noche, cada sonido viaja por el suyo. |
| ![](ventanas.jpg) **Ventanas.** Al atardecer; miran el mismo lugar de cerca. | ![](copiando.jpg) **Copiando.** Una barra trabada en 99 % hasta el drop. |

Y **Código**: la canción como programa sobre azul; en el drop se abre un agujero.

### La app vive adentro

Cielo, Mar, Pasto y Cables también son el **fondo de la app** (`Fondo`, arriba), y siguen la música sin
palabras, sin cortes y sin apagones. Reglas para que se sienta un lugar y no un fondo de pantalla:

- **Las ventanas son del color del lugar** (`--ink` en `edition-exe.css`) y casi sólidas. Negro transparente
  sobre nubes da gris sucio, y las olas se confunden con las filas del piano roll.
- **Una sola abertura grande:** la grilla de Canción. Ahí se disfruta el lugar.
- **Un marco blanco por ventana.** Los botones son rellenos, sin borde; blanco lleno es solo lo elegido.
- **El lugar tiene memoria:** Visuales es el mismo sin ventanas, y al volver siguen las nubes y las flores
  (`place` en `land.ts`).

![El Estudio con fondo](estudio.jpg)

A pantalla completa pasan por un "vidrio" en WebGL (`post.ts`): luz que queda, líneas de tubo y
colores que se separan. Sin WebGL se ven igual, sin eso.

**La paloma** es la criatura de la casa. Espera antes del drop y, si tocás un buen rato, trae amigas.

**Cuidado con la luz:** las escenas no cambian la luz de toda la pantalla sin pedirle permiso a
`FlashGuard` (`analysis.ts`), y "Suave" apaga destellos y cortes. No sacarlo.

## Una versión para regalar

Compilando con `SAMPLER_LAB_GIFT=1`, la carta de `app/gift/letter.txt` viaja adentro de la app: aparece como
`read_me.txt` en la primera pantalla y en Ajustes. Git ignora
la carpeta: la carta es personal y el repo es público. Sin la variable sale la versión pública, sin carta, aunque
el archivo esté.

## De dónde sale

- Los videos oficiales de [iPod Touch](https://www.youtube.com/watch?v=MxekyGtqcNE) y
  [Fuck My Computer](https://www.youtube.com/watch?v=HWl1Tu9oZmY): paisajes a pleno sol y palabras estiradas
  encima; ventanas sobre un fondo de pasto → **Mar, Pasto, Ventanas**. El visualizador de
  [Fuck Mon Ordinateur](https://www.youtube.com/watch?v=RZw2wH82KTQ): cables y verde nocturno → **Cables**.
  Los lugares, las palabras y los dibujos son nuestros.

**Confirmado de Ninajirachi**

- [Infohazard, video oficial](https://www.youtube.com/watch?v=p2ZdeIKJA8c), de Aria Zarzycki
  ([entrevista en Sabukaru](https://sabukaru.online/articles/the-sound-of-being-online-sabukaru-meets-ninajirachi)):
  serif negra estirada sobre cielo y un escritorio lleno de ventanas → **Cielo**, los títulos.
  [![Infohazard](https://img.youtube.com/vi/p2ZdeIKJA8c/mqdefault.jpg)](https://www.youtube.com/watch?v=p2ZdeIKJA8c)
- [iPod Touch en vivo, triple j One Night Stand 2026](https://www.youtube.com/watch?v=YlcyB-3gGr0):
  pantalla y luces de un solo color.
  [![iPod Touch en vivo](https://img.youtube.com/vi/YlcyB-3gGr0/mqdefault.jpg)](https://www.youtube.com/watch?v=YlcyB-3gGr0)
- [Fotos de la gira en NYLON](https://www.nylon.com/nylon-nights/on-tour-with-ninajirachi): pantalla
  roja con dibujo técnico negro repetido → el rojo alarma.
- [Reseña del Enmore, Rolling Stone Australia](https://au.rollingstone.com/music/music-live-reviews/ninajirachi-sydney-enmore-theatre-live-review-98028/):
  gráficos de Windows de los 2000 y lo-fi en una pantalla enorme → **Ventanas**.
- [Reseña de Vancouver, Exclaim!](https://exclaim.ca/music/article/ninajirachi-i-love-my-computer-vancouver-concert-review):
  código que se rompe en vórtices cuando cae el drop → **Código**.
- [Fotos en PAPER](https://www.papermag.com/ninajirachi-tour-photos), con créditos del equipo: Courtny
  Seipel (luces), Aria Zarzycki (visuales y medios), Will Corbani (VJ).
- [Enmore Theatre, Sídney, 7 de marzo de 2026](https://www.youtube.com/watch?v=XpVmaoJavwc) (filmado por
  alguien del público): el arranque desde negro, la pantalla casi vacía antes del drop y la calma rosa
  → **los momentos**. Tomamos cómo maneja los tiempos, no sus dibujos.

**Otros artistas, territorio cercano**

- Ryoji Ikeda, [test pattern [100 m version]](https://vimeo.com/73812494): datos como códigos de barras.
- Rosa Menkman, [Radio Dada](https://vimeo.com/2321833) y
  [From compression artifact to filter](https://vimeo.com/3284213): el error de imagen como material → los cortes.
- JODI, [wwwwwwwww.jodi.org](https://wwwwwwwww.jodi.org/): la web rota a propósito.
- Para seguir mirando: [404.zero](https://www.404zero.com/), [Weirdcore](https://weirdcore.tv/), [Max Cooper](https://maxcooper.net/).

No encontramos registro de la apertura de San Francisco.

Es un homenaje al estilo, no un producto oficial: Ninajirachi no participó ni lo aprobó. La app no usa
su logo, sus fotos, sus letras ni sus personajes. Su nombre está en la rama, el README y el release para
decir de dónde viene la inspiración, siempre con "no es oficial"; adentro de la app no aparece.
Mantenerlo así.
