# Formato de la mezcla (pestaña Mix)

La mezcla se guarda como JSON en `<datos de la app>/mixes/current.json`
(Windows: `%APPDATA%\com.samplerlab.app\mixes\current.json`), con una copia de la versión
anterior en `current.bak.json` (si la actual se daña, se carga la copia). El núcleo en Rust solo
la guarda (`src-tauri/src/mix.rs`). El formato lo define `app/src/features/mix/mix.ts`, que
también la valida al cargarla. `normalizeMix` completa los campos que faltan, acota los rangos
y descarta los temas y las transiciones rotas, así que una mezcla vieja o a medias siempre abre.

Lo que suena en cada bandeja (qué tema, en qué lugar, la posición de las perillas) **no** se
guarda: la mezcla es la lista y sus ajustes, como una playlist.

```jsonc
{
  "version": 1,
  "bpm": null,               // tempo de la mezcla, 40–250; null = el del primer tema con tempo
  "tracks": [
    {
      "id": "t1",            // único dentro de la mezcla
      "path": "C:\\Música\\tema.mp3", // cualquier audio: archivo, grabación, sample renderizado o canción del Estudio
      "name": "tema",
      "duration": 214.3,     // segundos, a velocidad original (0 = todavía sin analizar)
      "bpm": 124.002,        // 40–250, o null = sin pulso fijo
      "beatOffset": 0.412,   // segundos hasta el primer "1" del compás (velocidad original), 0–60
      "key": { "tonic": 9, "minor": true },  // 0 = Do … 11 = Si; null = no se sabe
      "sync": true,          // false = suena a su tempo, sin estirar ni alinear
      "gain": 0.85,          // ganancia lineal 0.25–2, para que todos suenen parejo (sale del análisis)
      "analyzed": true       // false = la app lo analiza al abrir
    }
  ],
  "transitions": {           // la transición de cada tema hacia el siguiente, por id del que SALE
    "t1": { "bars": 8, "style": "bassSwap" }  // bars: 1|2|4|8|16|32
                                               // style: fade | bassSwap | filter | echo | loop | cut
  },
  "pads": [                  // siempre 8 lugares; null = pad vacío
    { "kind": "file", "path": "C:\\samples\\bocina.wav", "name": "Bocina" },
    { "kind": "pattern", "patternId": "p2", "name": "Patrón 2" },  // patrón de la canción del Estudio abierta
    null, null, null, null, null, null
  ],
  "quantize": "beat",        // cuándo entra un pad: beat (próximo tiempo) | bar (próximo compás) | off (ya)
  "nextId": 2                // próximo número para ids de temas (nunca se reusa uno existente)
}
```

Sin transición guardada, un tema usa `{ "bars": 8, "style": "bassSwap" }` al pasar a mano. El
piloto automático sugiere una transición con `suggestTransition` (`autoMix.ts`): un fundido si
alguno de los dos temas no está sincronizado, y 4 compases si alguno dura menos de 1,5 minutos.

## Caché (no es parte del formato)

`<caché de la app>/mix/`:

- `analysis.json`: análisis de cada archivo (tempo, grilla de pulsos, tonalidad, volumen), por ruta + tamaño + fecha.
- `<hash>-x<factor>.wav`: el tema decodificado y estirado al tempo de la mezcla (16 bit). Se
  borran los más viejos cuando la carpeta pasa de 3 GB.
- `cancion-<fecha>.wav`: la canción del Estudio renderizada para sumarla a la lista.

Las grabaciones en vivo ("Grabar lo que toco") van a la carpeta de grabaciones, como
`Mix <fecha>.wav` (24 bit).

## Historial de versiones

| Versión | Fecha | Cambio |
|---|---|---|
| 1 | 2026-12-02 | Primera versión: temas, transiciones por tema, 8 pads, cuantizado de pads. |
