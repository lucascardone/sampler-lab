# Sampler Lab.exe (edición especial)

**La idea:** la app como un sistema operativo de otra internet, proyectado en la pantalla de un
recital. El nombre no cambia: se le suma `.exe`, como si fuera un programa que encontraste en una
compu vieja. Se elige en **Ajustes → Estilo**; el estilo Clásico y su marca quedan como estaban.

![El Estudio en la edición .exe](estudio.jpg)

## Reglas

| Pieza | Qué es |
|---|---|
| Negro `#000000` y blanco `#FFFFFF` | Casi todo. Lo elegido invierte tinta y papel. |
| Rojo alarma `#FF2A1C` | Parar, errores, la escena Plano. Nunca como adorno. |
| Azul escritorio `#2B45FF` | Selección, sombra dura de los diálogos, avisos. |
| Títulos | Times New Roman Bold **estirada** a lo alto. |
| Interfaz | Tahoma. Las dos letras ya vienen con Windows. |
| Formas | Esquinas rectas, borde de 1 px, trama de puntos. Sin brillos ni degradés. |

Evitar: neón cyberpunk, ciudades futuristas, renders 3D genéricos y degradés violeta.

`icono-exe.svg` es el ícono de la edición para redes o itch.io. El ícono de la app instalada no cambia.

## Las escenas

Todas dibujan la canción abierta: sus sonidos, pasos, notas y nombre. No hay videos ni imágenes
adentro, se generan en el momento (`app/src/features/visuals/`).

| | |
|---|---|
| ![](ventanas.jpg) **Ventanas.** Cada sonido abre una ventana; el patrón es el escritorio. | ![](codigo.jpg) **Código.** La canción como programa. Cada cuatro compases la traga un vórtice. |
| ![](senal.jpg) **Señal.** El espectro como códigos de barras. | ![](plano.jpg) **Plano.** Máquinas viejas en alambre sobre rojo. |
| ![](mirada.jpg) **Mirada.** Una cara repartida en pantallitas. | ![](cielo.jpg) **Cielo.** Fondo de pantalla y letras que no entran. |

**Cuidado con la luz:** los cambios de luz de pantalla entera pasan como mucho dos veces por
segundo, y "Suave" los apaga junto con los cortes. No sacar `FlashGuard` (`analysis.ts`).

## De dónde sale

**Confirmado de Ninajirachi**

- [Infohazard, video oficial](https://www.youtube.com/watch?v=p2ZdeIKJA8c), de Aria Zarzycki
  ([entrevista en Sabukaru](https://sabukaru.online/articles/the-sound-of-being-online-sabukaru-meets-ninajirachi)):
  serif negra estirada sobre cielo y un escritorio lleno de ventanas → **Cielo**, los títulos.
  [![Infohazard](https://img.youtube.com/vi/p2ZdeIKJA8c/mqdefault.jpg)](https://www.youtube.com/watch?v=p2ZdeIKJA8c)
- [iPod Touch en vivo, triple j One Night Stand 2026](https://www.youtube.com/watch?v=YlcyB-3gGr0):
  pantalla y luces de un solo color.
  [![iPod Touch en vivo](https://img.youtube.com/vi/YlcyB-3gGr0/mqdefault.jpg)](https://www.youtube.com/watch?v=YlcyB-3gGr0)
- [Fotos de la gira en NYLON](https://www.nylon.com/nylon-nights/on-tour-with-ninajirachi): pantalla
  roja con dibujo técnico negro repetido → **Plano**.
- [Reseña del Enmore, Rolling Stone Australia](https://au.rollingstone.com/music/music-live-reviews/ninajirachi-sydney-enmore-theatre-live-review-98028/):
  gráficos de Windows de los 2000 y lo-fi en una pantalla enorme → **Ventanas**.
- [Reseña de Vancouver, Exclaim!](https://exclaim.ca/music/article/ninajirachi-i-love-my-computer-vancouver-concert-review):
  código que se rompe en vórtices cuando cae el drop → **Código**.
- [Fotos en PAPER](https://www.papermag.com/ninajirachi-tour-photos), con créditos del equipo: Courtny
  Seipel (luces), Aria Zarzycki (visuales y medios), Will Corbani (VJ).
- La sesión de fotos de Sabukaru muestra celulares viejos con pedazos de cara dibujada → **Mirada**.

**Otros artistas, territorio cercano**

- Ryoji Ikeda, [test pattern [100 m version]](https://vimeo.com/73812494): datos como códigos de barras → **Señal**.
- Rosa Menkman, [Radio Dada](https://vimeo.com/2321833) y
  [From compression artifact to filter](https://vimeo.com/3284213): el error de imagen como material → los cortes.
- JODI, [wwwwwwwww.jodi.org](https://wwwwwwwww.jodi.org/): la web rota a propósito.
- Para seguir mirando: [404.zero](https://www.404zero.com/), [Weirdcore](https://weirdcore.tv/), [Max Cooper](https://maxcooper.net/).

No encontramos registro de la apertura de San Francisco.

Es un homenaje al estilo, no un producto oficial: Ninajirachi no participó ni lo aprobó. Por eso la
app no usa su nombre, su logo, sus fotos ni sus personajes. Mantenerlo así.
