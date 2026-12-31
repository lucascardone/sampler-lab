# On the PC

## What Sampler Lab is

Sampler Lab is for pulling little pieces out of songs (samples) and making music with them.

It has two tabs, at the top left:

- **Samples**: open or record audio, cut the parts you like, add effects and separate instruments.
- **Studio**: combine those samples with drums and a synthesizer to make beats and songs.

Everything saves itself. If you close the window, the app stays in the Windows tray (next to the clock); to really quit: right-click the icon → Quit.

## Quick start

When you open the app it asks **What do you want to do?** At the top there's a button to **continue your song** and another, **My songs**, to open any of the ones you saved.

- **Not sure where to start?**: click a style (house, lo-fi, reggaeton, rock…) and a rhythm plays right away, with its own tempo and swing. **See every style** shows all 21.
- **Empty song**: you build it step by step, with no rhythm in it.
- **Open an audio file**: to cut it into samples.
- **Record what the PC is playing**: a video, the radio, anything.

To come back to this screen, click **Sampler Lab** at the top left. What you had open stays saved.

There's always a bar above the steps for changing your mind. **Pick a style** brings in a rhythm; if you already had something there, it goes in another pattern and yours isn't touched. If your song already has music, the rhythm follows your song's tempo, and a notice tells you. With a style picked:

- **Add** brings in the instrument the button names (for example, **Add: Hi-hat**). In styles that start complete, it says **Another variation** instead.
- The **Rhythm** list lets you pick any rhythm of the style.
- **Start from zero** (on the right) empties the pattern, whether it came from a style or you made it. The notice has **Undo**.
- They're ordinary steps: change anything you want. Once you've changed it, **Add** respects your work and only adds the new instrument; the other buttons make another pattern.

If you had another song open, the beat starts a new one and the previous one stays saved: the notice has **Go back to it**, and you'll always find it by clicking the song's name (at the top, in the Studio), in **My songs**.

## Getting audio

There are two ways:

1. **Open a file**: drag an MP3, WAV, FLAC, etc. onto the window, or click **Open file**.
2. **Record what your PC is playing** (YouTube, Spotify, anything): click **Record the PC** at the top right (or **Record what the PC is playing** when you start), play the song, and click again to stop. You can also do it from the tray icon: one click starts, another click stops.

Recordings go to `Music\Sampler Lab` and show up in the **Recordings** list. One click opens a recording.

## Renaming and deleting

Everything in a list (recordings, samples, and the samples in the Studio library) has a **⋯** button on the right with **Rename** and **Delete**. You can also **double-click the name** to rename.

- When renaming, type the new name and press **Enter** (or click outside). **Esc** cancels.
- **Renaming a recording** changes the file name in the folder. The samples you cut from it keep working.
- **Deleting a recording** sends it to the **Recycle Bin**: if you change your mind, you can get it back from there. If you cut samples from it, the app warns you first, because those samples stop playing.
- **Deleting a sample** can't be undone. From the Studio you can delete samples from any session, even one you don't have open. If your song uses it, the app warns you: that sound goes silent.
- **Renaming a sample** in the Studio also changes the sound's name in your song (unless you had given it another one).

## Cutting a sample

1. With the audio open, **drag over the waveform** to mark the part you want.
2. Click **Save as sample** (or press Enter).
3. Repeat with every part you want: they go to the **Samples** list on the left.

**Space** plays or stops. **Loop** makes the selection play over and over, handy for fine-tuning the cut. **Click-free cuts** adjusts the edges so they don't make noise.

## Sample effects

Pick a sample in the list and use the buttons below the waveform:

- **Trim**, **Fade in**, **Fade out**, **Normalize** (turn the volume up as far as it goes without clipping), **Reverse** (backwards) and **Volume**.
- If you mark part of the waveform, the effect applies only there; otherwise, to the whole sample.

On the right is the list of effects: the checkbox turns them off, the arrows change the order, the cross removes them. **Ctrl+Z** undoes.

Above the sample you see what the app detected: its **tempo (BPM)**, its **key** and its **note**. If it shows in dotted gray, the app isn't very sure.

## Separating instruments

With a sample picked, click **Separate instruments**, pick what you want (vocals, drums, bass, guitar, piano or other) and **Separate**.

The first time, you have to **set up the separator**, only once. The app checks what your PC has and offers what suits it:

- **With an NVIDIA graphics card**: downloads about 3 GB and separates in seconds. If you'd rather download less, there's the **light version** (250 MB), which uses the processor.
- **Without an NVIDIA card**: downloads about 250 MB and uses the processor. It works well with short samples (a few seconds each); a whole song can take several minutes. If you won't use it, click **Not now**: the rest of the app works the same.

After that it works offline. If you change your mind, **Change version** (at the top of the panel) lets you pick the other one.

When it's done, you hear each part with solo and mute, and **Save as sample** adds it to your list.

## Exporting samples

**Export WAV** saves the picked sample (or only the marked part). **Export all** saves every sample to a folder. The recommended format is WAV PCM 24-bit; mono is good for kicks, bass and vocals.

## My songs

Click the button with your song's name (top left of the Studio) to open **My songs**. The open song saves itself while you work, and when you open the app you pick up where you left off.

- **New song**: starts an empty song. The one you had stays saved in the list.
- **Save a copy**: makes a copy of the song and leaves you working on the copy (the original stays as it was).
- **Open**: goes back to a song in the list.
- **⋯** next to each one: **Rename** or **Delete**. The open song can't be deleted: open another one first.
- **Save as .json file…**: saves the song in the folder you pick, as a .json file. Good as a backup or to move it to another computer.
- **Import .json file…**: brings in a song saved that way, adds it to the list and opens it.

Repeats (**Repeat**) travel inside the song.

The samples you cut don't travel inside the file: on another computer those sounds show up with a warning. You can't switch songs while you're playing with others in a room.

## The Studio screen

- **Left, the panel bar**: three fixed buttons. **Sounds** shows the library, **Patterns** the song's list of patterns (with how many there are), and **Hide** tucks the panel away so the editor has more room (**Show** opens it again). Clicking the button of the panel that's already open also hides it. The app remembers how you left it.
- **Sounds panel, the library**: the built-in drums, the synthesizer, your samples and your packs, in folders that open and close with a click (the little arrow). One click on a name plays it; **+** adds it as a sound; the other button puts it straight into the song; **⋯** renames or deletes it.
  - **Search sounds** (at the very top): type part of the name ("kick", "tuba", "piano") and you see what matches across the whole library, grouped by where it comes from. Clear the text (or press Esc) to go back to the folders.
  - Packs start closed. Big ones sort themselves into folders: **Instruments** first and then one folder per kind of sound (Drums, Bass, Effects…) or by the folders the pack comes with. When you open a pack you see its license and author.
  - Long lists show 40 sounds and a **Show more** button.
  - The two-arrow button (next to Refresh) **closes all folders**. The app remembers what you left open.
- **Top, transport**: the button with your song's name (opens **My songs**), play/stop, the screen with the position and the **BPM** (type the number and press Enter), **Pattern** or **Song** mode and undo. **More** holds the swing, the metronome and MIDI; the button tells you if they are on, and a dot means a MIDI keyboard is connected.
- **Patterns panel**: all your patterns, one under the other, with their color and length. One click picks which one to edit (it's highlighted); a little green dot marks the ones playing and the song icon, the ones you already put in the song. **New pattern** makes one; **⋯** duplicates it, puts it in the song, renames or deletes it.
- **Middle, editor**: at the top it says which pattern you're editing (the menu with its color: it also lets you switch patterns with the panel hidden) and below is the step grid (or the piano roll).
- **Bottom, song**: the timeline where you arrange the patterns. The line between the editor and the song can be dragged to give one or the other more room.
- **Right, inspector**: the options for whatever you have picked. One click on a sound's name shows its options; one click on a clip in the song, the clip's; **Esc** goes back to the master. **Hide** tucks it away for more room and **Options** opens it again. It opens by itself the first time you pick a sound; in a small window, with **Options**.

Each sound has a color, and keeps it everywhere.

## Arranging the screen

**Moving a panel:** grab it by **Move**, the dots at its top, and drag it. A box (**Goes here**) shows where it will land; let go there, or press **Esc** to leave it where it was. The sounds and the options go on the left or the right, and both can be on the same side. The song (the dots next to its title) goes above or below the editor. In **Samples** you can move the sample list and the effects. On the keyboard: **Tab** to the dots and use the **arrows**.

**Resizing:** between the panels there's a line with a small mark in the middle. **Drag it** to make the panel bigger or smaller: it works for the library, the options on the right, the song and, in **Samples**, the sample list and the effects. A **double click** puts that panel back to its usual size. You can also reach the line with **Tab** and move it with the **arrows**.

You can do the same without dragging in **Settings → Panels**:

- **Sounds and patterns**: on the **Left** or the **Right** (the sample list moves too).
- **Options**: on the **Left** or the **Right**.
- **Song**: at the **Top** or the **Bottom**, above or below the editor.
- **Side panels**: **Small**, **Normal** or **Large**, without dragging anything.
- **Put everything back as it was**.

The app remembers how you left it. In a small window the panels shrink by themselves so the editor always has room.

## Making a beat

1. Click the squares in the grid to add hits. Drag to paint several. Below, **Strength** (**Loud**, **Medium** or **Soft**) picks how loud the ones you add are; **right-click** changes the strength of one already there.
2. **Space** to listen. Change the BPM and the swing (in **More**) while it plays.
3. **M** mutes a sound, **S** solos it. The slider is its volume in this pattern.
4. To use your samples, add them from the library with **+**: they show up as one more row, in the pattern you're editing.
5. **+** next to the pattern (or **New pattern** in the Patterns panel) makes a new one; the copy button duplicates it to make a variation. **Length** (buttons 1, 2, 4, 8) changes the number of bars. A new pattern starts with the same sounds, volume and pan as the one you were editing, but without hits or effects; a duplicated one takes everything.
6. **Copying a bar**: click the bar number on the ruler at the top (1, 2, 3…). It gets marked and a bar appears below with **Copy**, **Paste**, **Repeat across the pattern** and **Clear**. Copy takes that bar from every sound; then pick another bar (or go to another pattern) and click **Paste**: it's replaced by the copy. **Repeat across the pattern** makes every bar the same as that one. **Clear selection** (or **Esc**) lets it go. Shortcuts: **Ctrl+C**, **Ctrl+V**, **Del** clears.

**Strength changes the sound, not just the volume.** With the built-in drums and the synthesizer, a **Soft** hit sounds duller and a **Loud** one brighter. Mixing strengths on the hi-hat makes the rhythm feel played by a person.

**Each pattern has its own sounds.** If you click **Remove the sound** in the inspector, **Sound** tab (or the three dots on its row → **Take it out of the pattern**), the sound leaves only that pattern: other patterns don't change. To use a sound from another pattern in this one, click **Bring sound** under the grid and pick it (it arrives with the same volume and effects it had there). If a sound is left in no pattern and not on the timeline, it's deleted from the song. Deleting a pattern also takes the sounds only it used.

## Melodies and chords

1. Pick a sound (click its name) and click **Piano roll**.
2. **Click** an empty spot to add a note, **drag a note** to move it, drag its right edge to lengthen it and **right-click** deletes it. Clicking the keyboard on the left plays the note.
3. **Key** (for example "A minor"): opens a little keyboard to pick the note and the list of scales, each with how it sounds (happy, sad, rock…). Notes that fit are highlighted. With the **Chord** tool, one click adds a whole chord that fits; next to it you pick **Triad** or **With seventh** and the inversion. **Length** opens the note lengths (from 1/16 to 2 bars), each one explained.
4. The **Chords and arpeggios** menu inserts ready-made progressions (for example Am F C G), turns them into arpeggios or moves them up and down an octave. The progression replaces the notes that were there and, if it doesn't fit, makes the pattern longer; the notice has **Undo**.
5. **Glide** (the third tool, next to Note and Chord): click a note and it slides in from the previous note, like a synth bass or a slide. Another click removes it. Clicking an empty spot adds a note that already slides. In **Arrives** you pick how long it takes: **Fast** (1/16), **Medium** (1/8), **Slow** (1/4) or **Whole note**. Notes look like tubes of light: when one glides, the tube bends from the previous note, with a white dot where the glide starts.
6. **−** and **+** (top right of the piano roll) make the grid smaller or bigger, to see notes and curves better. When it's bigger the keyboard on the left shows each note's name.
7. The **Transform** menu changes every note of the sound in this pattern in one click (or only the picked ones, if any are picked). If you don't like it, **Undo** (Ctrl+Z).

What **Transform** has:

- Glide: **Glide all**, **Glissando** (reaches each note running up the scale, note by note) and **Remove glides**.
- Rhythm and length: **Join notes** (each one lasts until the next), **Short notes**, **Chop** (long ones repeat in 1/16), **Double speed**, **Half speed** and **Reverse**.
- Notes: **Snap to scale** (out-of-key notes move to the nearest one), **Mirror** (what went up goes down) and **Shuffle notes** (same rhythm, notes swapped around).
- Velocity: **Grow**, **Fade away** and **Humanize** (changes each note's velocity a little).

Glides play in the app and in the exported WAV; the exported MIDI file has the notes without glides.

If you want a note to waver, rise or fall while it plays, see **Pitch curves**, below.

Your samples can also be played on different notes, like in a sampler. To keep them in tune, check **Sample's note** in the inspector (it opens a little keyboard with the octave at the top) or click **Detect**.

## Pitch curves

With the **Curve** tool (the fourth one in the piano roll, next to Glide) you draw how each note's pitch moves while it plays: a vibrato, a note that slowly rises, a fall at the end, a wobble. Each note has its own curve.

1. Pick **Curve** and **click a note**: it's marked in green and its dotted green line appears.
2. **Click on the green line** to add a point; **drag it** up or down and the note goes up or down (in semitones: the line uses the same rows as the notes) or sideways to change when. The first point you add pins the start of the note, so dragging makes a rise or a fall from the beginning.
3. Next to the picked point you see how much it moves, for example **A3 +3.0 st → C4** (A3, three semitones higher, reaches C4). "st" means semitones.
4. **Snap to semitones** (at the bottom) makes points land exactly on whole notes. Turn it off, or hold **Shift** while dragging, to fine-tune (in cents, hundredths of a semitone).
5. With a point picked, **Segment** says how it goes from that point to the next: **Smooth** (a curve without jumps), **Straight** (a ramp) or **Step** (stays still and jumps at once). **Delete point** removes it (also **right-click** the point, or **Del**).
6. **Ready-made shapes** gives the note a ready-made curve in one click: **Vibrato**, **Growing vibrato** (starts still and slowly begins to waver), **Scoop up**, **Rise**, **Fall** and **Wobble**. You can touch it up afterwards.
7. **Wave** adds a repeating movement on top of the points: **Add wave**, pick the shape (**Smooth**, **Triangle**, **Square** or **Saw**), **Amount** (how far it moves, in semitones), **Speed** (times per second), **Grows at the start** (how much of the note it takes to reach full movement) and **Fades at the end**. That way a note can start straight and end with a big vibrato, or rise and waver at the same time.
8. **Listen** plays the picked note with its curve. **Remove curve** makes it straight again. **Esc** lets go of the point (and another Esc, the note).

The curve sticks to the note: if you move or lengthen the note, the curve stretches with it. The other notes' curves look fainter, so you don't lose sight of the rest. They sound the same in the app, in the exported WAV and in MIDI (see **Exporting the music**). They work with the synthesizer and with samples (a sample with a curve speeds up or slows down, like in a sampler).

## Picking several notes

Like on the Windows desktop:

- **Drag on an empty spot** of the piano roll: a rectangle appears and every note it touches is picked. Picked notes have a white border.
- **Pick all** (under the piano roll) picks every note of the sound.
- **Ctrl+click** a note adds it to the picked ones, or takes it out.
- A **click on an empty spot** clears the selection. With nothing picked, that click adds a note, as always.

With notes picked, a bar appears at the bottom with what you can do:

- **Drag** any of the picked ones: they all move together. If you stretch the right edge of one, they all get longer.
- **Copy** and **Paste**: what you paste goes right after the picked notes. If nothing is picked, it goes in the same place you copied it from, so you can move a melody to another sound or another pattern (if those same notes are already there, it goes right after).
- **Duplicate**: puts a copy right after. What doesn't fit in the pattern is left out: make it longer with **Length** if needed.
- **Velocity**: how hard the picked notes play (softer ones look lighter).
- **Delete** and **Clear selection**.
- **Transform** and **Octave ↑ / ↓** (in **Chords and arpeggios**) change only the picked notes.

Shortcuts: **Ctrl+A** picks all, **Ctrl+C** copies, **Ctrl+X** cuts, **Ctrl+V** pastes, **Ctrl+D** duplicates, **Del** deletes, the **arrows** move (up/down a semitone, with **Shift** an octave) and **Esc** clears the selection.

## Building the song

- **Put in the song** (above the editor) adds the current pattern at the end.
- **Double-click** a track to add what's chosen in **Double-click adds**: a pattern or a sample as it is.
- Clips are **dragged** to move them, **stretched** from the right edge (a stretched pattern repeats) and deleted with **right-click** or **Del** (the notice has **Undo**).
- Clicking the ruler at the top puts the **▼** marker there: playback starts from it.
- Switch to **Song** mode to hear the whole track.
- Each track has **M** (mute it) and **S** (hear only that one). Whatever is on a muted track looks dimmed.
- For several at once: check each track's box (or the **Tracks** one, at the top, for all). A bar appears with **Mute**, **Solo these** and **Clear selection**. **Play everything** removes mute and solo from every track.
- **⋯** next to a track renames or deletes it.

## Repeating bars

To make part of the track play several times in a row without copying clips (for example, bars 4 to 7, four times):

1. Put the ruler's **▼** marker on the bar where it starts (click the ruler).
2. Click **Add** in the song bar and pick **Repeat**. A **×2** strip appears under the ruler, over those bars.
3. In the bar that opens, pick **From bar** and **to** (both included: next to it you see how many bars) and how many **Times** it plays: **×2**, **×3**, **×4**, **×8**, or type another number (up to 16).
4. **Remove repeat** deletes it; the **✕** closes the bar. To change it later, click the strip.

Repeats play in **Song** mode and in what you export (WAV, stems and MIDI): the track gets longer, but the clips don't move. While it plays, the strip says which pass it's on ("2 of 4"). Two repeats can't overlap: if you make one on top of another, the new one replaces the old one.

## Recording your voice

Sing, rap or play something into the microphone over your track:

1. Put on **headphones**. If the music comes out of the speakers, the microphone records it too.
2. Click **Record voice** in the song bar. The first time, the system asks if the app can use the microphone: say yes.
3. Pick the **Microphone** and talk: the bar should move without turning red.
4. In **From bar** set where it starts (it begins at the bar of the **▼** marker) and click **Record**. It counts one bar and the song starts.
5. Click **Stop** (or press **Space**). **Listen** plays it with the music, **Record again** drops that take and starts another, and **Keep it in the song** puts it on its own track, like any other sound: you can change its volume and effects.

If your song is a single pattern, it plays over and over while you sing, and when you keep the take it's lengthened to reach the end of your voice. Bars with **Repeat** play only once while you record. Each take can last up to 10 minutes, and if it came in quiet the app turns it up.

If your voice is out of time, open **More**, move **My voice is out of time** and **Listen** again: right if it sounds late, left if it sounds early. It's remembered for that microphone. With Bluetooth headphones you'll almost always need it; with wired ones, sometimes a little too.

Kept takes stay in the library, in the **Recorded vocals** pack. You don't hear your own voice in the headphones while recording. You can't record your voice inside a **Play together** room.

## Bringing in stems or MIDI

To continue here a track you started in another program (BandLab, for example), click **Add** in the song bar and pick **Bring in stems or MIDI**.

**Stems** (one audio file per instrument): pick them all together in the window. Type the **Song tempo** it had in the other program and click **Put in the song**. Each one goes on its own track, all from bar 1. If they come in a .zip, unzip it first. WAV works best. Set the tempo there and not later: the audio isn't stretched, and if you raise the tempo the clips end sooner.

**MIDI** (.mid, the notes without the sound): pick just one. The app shows which parts it has and lays them out as patterns, one after another. Drums use the app's kit and the rest plays with the synth. Notes are moved to the nearest 16th, and it tells you how many moved. Pitch curves and tempo changes don't come across.

This doesn't open other programs' projects: effects and instruments don't come along. It all undoes at once with **Ctrl+Z**. The audio you bring in is copied into the app, so you can delete or move the originals.

## Clip volume and fades

Click a clip in the song and in the inspector you adjust:

- The clip's **Volume** (0 to 150%).
- **Fade in** and **Fade out**: the volume rises or falls gradually. They can also be dragged from the clip's top corners.
- **Mute clip**.

The volume curve is drawn over the clip.

## Effects and mixing

Pick a sound and look at the inspector. It has two tabs: **Effects** (volume, pan and effects, which apply in one pattern) and **Sound** (mute, pitch, tuning and tempo, which apply to the whole song).

**Each pattern has its own mix.** A sound's volume, pan and effects only apply in one pattern: if you add reverb to the kick in the chorus, the intro kick stays dry. At the top of the **Effects** tab, **Changing** says which one you're changing (at first, the one you're editing; you can pick another). **Use in every pattern** copies that pattern's volume, pan and effects to all the others. If the sound is placed straight on the timeline, the **Audio clips** option has its own mix. Effect sliders light up when they are on: grey means no effect. The **Equalizer** opens with a click.

**Preset**: the fastest way. Click the button and pick one (each says how it sounds) (Lo-fi, Old radio, Fat bass, Airy vocals, Spacey, Dirty, Wobble, Phase, Bright, Pump with the kick) and the sound changes at once. **No effects** sets everything back to zero. If you got to a sound you like, **Save as preset** and you have it in the list for any sound. Presets only change effects, never volume or pan.

The basics, always in view:

- **Equalizer**: a screen with the sound's curve and five points. **Lows** and **Highs** are dragged up (more) or down (less). **Mids** moves in any direction: up and down for how much, left (deeper) and right (brighter) for where; below it you pick its **Mids width**: **Narrow** touches a tiny range (ideal for removing a hum), **Wide** changes a lot at once, gently (also with the mouse wheel over the point). The two **diamonds at the ends** are **Low cut** and **High cut**: drag them toward the middle and everything outside goes away (the cut part looks darker); back at the end, they stop cutting. You don't need to grab the point exactly: the closest one moves. Under the screen you see how much you changed each one (the cuts say "off" or their frequency). **Shift** while dragging = fine-tune. Behind it, while it plays (or when you click **Listen**), you see the sound moving: so you see where it's strong and what you're removing. **Double-click** a point puts it back and **Make flat** resets everything. **Enlarge** opens the equalizer big, with frequencies and dB written in, more comfortable for adjusting. You can also pick a point with **Tab** and move it with the arrows.
- **Compression**: evens out the volume.
- **Reverb** and **Delay**: how much ambience and echo you give it. The delay follows the tempo.

Open **More effects** for the rest. Each one turns on when you pick a type:

- **Distortion**: makes the sound dirty. *Saturation* is warm, *Distortion* is aggressive, *Digital crunch* sounds like an old sampler. The volume compensates itself.
- **Filter**: *low-pass* removes highs (sounds dark, like behind a wall); *high-pass* removes lows (thinner). **Cutoff** says where it cuts and **Resonance** boosts that area.
- **Movement**: the filter opens and closes by itself, to the tempo. **Speed** picks how often (from an eighth note to four bars).
- **Modulation**: *Chorus* makes it thicker and wider, *Flanger* gives it a jet-plane "whoosh", *Phaser* a swirl.
- **Width**: how open it sounds between left and right (0 = mono). A mono sound needs a chorus first to open up.
- **Pumping**: the sound ducks every time another one plays. The classic: the bass with the kick, so they don't step on each other.

A little dot next to **More effects** tells you if any is on.

**Back to the normal value**: when you move a control (Pitch, volume, an effect…), a little curved arrow appears to its right. Click it and that control goes back to how it started: Pitch to 0, volume to 80%, effect to zero. To remove every effect at once, **Remove all** (above Effects). You can also double-click the slider, or Ctrl+Z to undo.

With nothing picked (Esc), the inspector shows the **master**: main volume, limiter (keeps it from clipping), the delay time, **Ping-pong delay** (the echoes bounce from one side to the other) and the **Reverb size** (Room, Hall or Huge).

## Getting more sounds

In the Studio library (on the left), **Packs** section:

- **Import folder**: pick a folder with your sounds (WAV, FLAC, OGG, MP3, AIFF or `.sfz` instruments). They're copied into the app, so if you later move the folder your songs keep working.
- **Get more sounds**: opens a window with three tabs:
  - **Instruments**: about a hundred free, legal instruments (pianos, basses, guitars, drums, winds…) from community-run catalogs: FreePats, sfzinstruments and Open Audio Stack. Type in **Search** (for example "piano", "bass" or "drums") or click a category. Each one shows its size; the ones marked **large** take a while to download. Click **Download** and it shows up in the library. The list updates itself once a day; **Refresh list** fetches it again right away.
  - **Single sounds**: search the internet for a sound (kick, snare, clap, vocals, effects). Type what you're looking for or click one of the **Quick** buttons. Pick **Short hits** or **Loops and longer**. **Listen** plays it without downloading; **Add** saves it to the **Internet sounds** pack, with its author and license. There's a limit of about 200 searches per day.
  - **My packs**: what you already have, to listen to or delete.

Each pack shows who made it and what you can do with it: **Free** (use it for anything), **Credit the author** (if you publish the track, you have to give them credit) or **Personal use only** (don't use it in tracks you sell). **Internet sounds** says **Several licenses**: each sound keeps its own and it shows up in the credits. From the internet, only sounds and instruments with free licenses are shown.

**Instruments** (piano icon) sound natural on every note: use them with the piano roll. Single sounds are used like the drums.

With each pack's **⋯** you rename or delete it (it goes to the Recycle Bin). If your song used that pack, the app warns you first.

**Keeping only the sounds you use:**

- Each sound in a pack also has its **⋯**: **Rename** or **Delete** (it goes to the Recycle Bin).
- To delete several at once: the pack's **⋯** → **Pick sounds to delete…**. Check the ones you don't want (click ▶ to hear them; at the top you can search by name and **Check all** or **Check the ones shown**) and click **Delete**. The ones your song uses say **in your song**.
- If your song used any, the app warns you first: those sounds go silent. If you delete them all, the whole pack is deleted.
- A file another sound in the pack shares (for example, a recording an instrument also uses) isn't deleted, so what you keep still plays.

**Credits**: if your song uses sounds from packs, **Export** shows **Credits (.txt)** with the list of authors, ready to paste in the track's description.

What about SoundCloud, YouTube or Spotify? You can't download from there: their terms forbid it. If the artist enabled downloads, download the file and open it; or record what your PC plays.

## Samples at the song's tempo

If a loop is at a different BPM than your song, pick its sound and in the inspector, **Sample tempo** section:

- Check **Follow the song tempo**: it stretches or shrinks without changing the pitch.
- Or click **Use … BPM in the song** so the song takes the sample's tempo.

## Playing live

- **MIDI keyboard or controller**: plug it in via USB and it connects by itself (even if the app is already open). At the top, in **More**, the **MIDI** button shows how many are connected. With a piano roll open it plays that sound; otherwise, keys or pads from C2 trigger the sounds in order, like pads.
- **Wheels and pedal**: the pitch wheel bends the note up to 2 semitones, the modulation wheel adds vibrato and the sustain pedal holds the notes.
- The device's **Play, Stop and Record** control the app, if it sends them (most controllers do).
- **Without a MIDI keyboard**: with a piano roll open, the computer keys A W S E D F T G Y H U J K are a piano. Z and X change octave.
- **Record notes** (in the piano roll): with the pattern playing, what you play gets written down.

## MIDI controller knobs

Click the **MIDI** button (at the top) to open **MIDI keyboard and controls**:

- **Devices**: the ones plugged in. Uncheck one to not use it. If it says "Couldn't open", close the other program using it and click **Search again**.
- **Knobs and buttons**, in three steps:
  1. **Pick the sound**: **General** (tempo, swing, main volume, Play / Stop, Record) or one of your sounds. First come the ones in the open pattern; below, those in other patterns.
  2. **Pick what to control**: a sound's controls are grouped in Mix (Volume, Pan, Width), Equalizer (Lows, Mids, Highs), Filter (Cutoff, Resonance, Movement), Color (Distortion, Modulation, Compression) and Space (Reverb, Delay). The ones that already have a knob show its number.
  3. Click **Assign to "…"** and move the knob, fader or button on the device. Done: it's saved on this computer.
- **Assigned knobs**: at the bottom, grouped by sound, with the knob number and the device.
- A sound's settings change in the pattern you're editing, just like in the right panel.
- If the effect was off, moving the knob turns it on: **Cutoff**, **Resonance** and **Movement** turn on the low-pass filter, **Distortion** turns on saturation and **Modulation** the chorus. If you had already picked another type (for example high-pass), it's kept.
- To remove a knob, click the little bin next to it. Each knob turn is undone in one go with Ctrl+Z.

## Playing with friends

With **Play together** (at the top) several people make music together, each on their own PC with Sampler Lab, connected to the **same Wi-Fi**. It's one song: everyone hears it at the same time, each on their own speakers, and anyone can change steps, notes, effects, mute or change the tempo while it plays.

1. One person clicks **Play together → Open a room**. A **4-digit code** appears. Their song becomes everyone's.
2. The others click **Play together → Join a room**, pick **…'s room** in the list and type the code. If the room doesn't show up, they click **Not showing up: type the address** and type the one shown on the PC that opened the room.
3. Anyone clicks **Play**: it starts on every PC together. **Stop** stops it for everyone.

While you're in the room:

- At the top of the Studio there's the **room bar**: whose room it is, the code and who's in, each with **their color**.
- A **colored dot** next to a sound or a pattern means someone else is working on it right then.
- **Changes come in on the bar.** While it plays, what anyone changes (you included) shows right away, but you hear it from the **start of the next bar**, on every PC at once. That way nobody loses the beat. Changing the tempo, Play and Stop are instant.
- **Muting someone only on your PC.** In the room bar, click a friend's name: you stop hearing **the sounds that person added** (it shows **muted**, and their rows say **you don't hear it**). Everyone else still hears them, and your changes still go through. Click it again to hear them again. **Only mine** plays on your PC only the sounds you added. It's for building your part calmly and then hearing it along with everyone else's. The sounds that were already there when the room opened count as the opener's.
- Each person can look at a different pattern. If another one is playing in the room, **Play this one** shows up: it plays it for everyone without losing the beat. **Pattern / Song** also changes for everyone.
- **Undo** (Ctrl+Z) undoes only your changes, not your friends'.
- The library sounds and packs on the PC that opened the room reach the others by themselves (the first time they take a while). In the library it says **Sounds from …'s room**.
- **Using your own samples in someone else's room.** If you joined as a guest, at the top of the library you choose **My sounds** (the ones on your PC: your samples and packs) or **The room's** (those of whoever opened it). Listen to yours freely, they only play on your PC. When you click **+** the sound travels to the room, is added to the song and everyone hears it; it stays in the **Room sounds** pack. Instruments with many notes (like a piano) don't travel yet.
- **Bring a sound of mine** (in the bar) does the same with a loose file that isn't in your library.
- **More → My speakers' delay**: if the beat sounds late on your PC (happens with Bluetooth speakers or headphones), raise it little by little until they play together.
- **Leave the room** takes you back to your own song, just as you left it. **Close the room** (the person who opened it) ends the room for everyone; the song stays saved on that PC.

What plays for everyone is the song: playing pads or a keyboard is heard only on your PC.

## Playing from different homes

If everyone is at home, you don't need to install anything else: Sampler Lab and an **invite** are enough.

1. **Whoever opens the room**: **Play together → Open a room**. In **Friends in another home**, click **Invite someone from another home**. In a few seconds a long invite that starts with **SL-** appears.
2. Click **Copy the invite** and send it to your friends (by WhatsApp, for example). The code is already inside.
3. **The friends**: **Play together → Join a room → I got an invite (another home)**, paste it and click **Join**.

The invite works while the room is open; if you close it and open another, you have to send a new one. The PCs connect straight to each other and everything is encrypted. If a home's router doesn't allow a direct connection, it goes through a free iroh server (the technology Sampler Lab uses for this), which can't see what you send. Until you click **Invite someone from another home**, the room doesn't connect to the internet.

Over the internet everything takes a bit longer: Play may start an instant later on some PCs, and changes come in on the bar (sometimes one later). If the other PC sounds off, use **More → My speakers' delay**. Room sounds take longer to arrive the first time, depending on the connection.

**Another way (if you already use Tailscale):** with **Tailscale** on on both PCs and the room's PC shared with your friends (on the Tailscale page, **⋯ → Share**), opening the room shows **Friends in another home (with Tailscale)** with an address that starts with **100.** Your friends type it in **Not showing up: type the address**, along with the code.

## Exporting the music

**Export** (top right) opens the options:

- **WAV mix**: one file with everything.
- **Stems**: a folder with one WAV per sound, all the same length, plus the notes as MIDI. Ready to keep going in Ableton Live or another program.
- **MIDI**: the notes, to use other instruments. If a sound has notes with a **pitch curve**, that track is saved "MPE style": each note goes on its own channel with its own pitch bend (48-semitone range), so each note moves on its own even when they play together. In the other program, put that track in MPE mode (or use an instrument that understands it) to hear them right.

In **Pattern** mode the pattern is exported; in **Song** mode, the whole track. **With tail** lets the ending ring; **Exact length** cuts right at the end, ideal for loops.

## Start from one sound

In the **Sampler Lab.exe** edition (**Settings → Style**) the app greets you with **Give me one sound**. Give it one, any one: it finds the best bit, tunes it if it can, and plays it back with a plain beat under it. The visuals open on their own and, after the first drop, the app appears over them with your sound on the piano roll (**Esc** brings it sooner). The melody is yours.

- **Record what's playing on this computer**: play something and click **Stop and use this**.
- **Choose a file**, or drop it on the window.
- **Start with a built-in sound**: to try it right away.
- **Not now** closes it. To come back: **Start from one sound**, in the Samples tab when nothing is open or in **My songs**.

It starts a new song: the one you had open stays saved in **My songs**. The whole recording or file stays in Samples, in case you want to cut another piece.

**Accident** (above the pattern) does something to your sound at random: it comes out backwards, gets stuck, runs out of batteries or breaks into pieces. You hear it right away. If you don't like it, press again for another one, or **Fix** (it says the name of the sound) to leave it as it was. It happens to the channel you have selected, and the original audio is never touched.

## Visuals

The special edition, **Sampler Lab.exe**, comes with visuals: the whole screen follows your music. They are made on the spot from your song (its sounds, steps, notes and name), so every track looks different.

1. In **Settings → Style** pick **Sampler Lab.exe**.
2. They are already there: you see them **behind the app** while you work. At the top, **Backdrop** changes the place: Sky, Sea, Grass or Cables. The app takes its colour, and you see the whole place where you build the song. **No backdrop** leaves it plain black.
3. To see that same place without windows, words and all, click **Visuals**. When you come back it is as you left it.
4. Press **Play**. You can keep playing your MIDI keyboard meanwhile, and **Space** stops or starts.

The visuals know your song ahead of time. If the kick goes quiet for a bar or more and then returns, that return is the **drop**: the picture pulls together, goes dark for an instant and bursts. If it stays quiet for longer, everything calms down. If your loop never stops, the drop comes every four bars.

The controls are at the bottom. They hide if you don't move the mouse while it plays; move it and they come back.

- **Scene**: Sky, Sea (every kick brings a wave), Grass (every hit grows a flower), Cables, Windows, Code or Copying.
- **Drop**: sets off the big moment whenever you like.
- **Full screen**: for a projector or a TV.
- **More → Auto-change scenes**: every 8 bars or more, cuts to another scene right on the drop.
- **More → Gentle**: no flashes or sudden cuts. **Turn it on if you or anyone watching is sensitive to flickering lights.**
- **Close** (or **Esc**): back to the Studio without stopping the music.

The visuals follow what plays in the Studio, not what you listen to in the Samples tab.

## Settings: style, color, volume and language

**Style**: **Classic** is the usual one; **Sampler Lab.exe** is the special edition, with places that follow your music (see **Visuals**). It changes instantly and doesn't touch your songs. The app color can only be picked in Classic.

The **Settings** button (at the top) opens the app's settings on this computer. In **App color** pick the color of the main buttons and of what's picked: Orange, Yellow, Green, Teal, Light blue, Violet, Pink, Red or **Other color…** (any). It shows instantly and is saved. If you pick a very dark color, the app lightens it a bit so it's readable. **Back to orange** brings back the usual one.

To turn **only Sampler Lab** up or down (without touching the whole computer's volume), use the **Windows volume mixer**: the app shows up there with its name and icon while it's playing. In **Settings → General**, the **Open the Windows mixer** button takes you straight there. (It used to show up as "Microsoft Edge WebView2"; now it's called Sampler Lab.)

**Language**: **Español** or **English**. It changes the whole app at once, including this manual, the error messages and the tray icon's menu. The first time, the app picks the language of your Windows. New recordings are named in the chosen language ("Recording …" or "Grabación …"). The phone uses its browser's language.

**New versions**: once a day the app checks GitHub for a new version and, if there is one, shows a notice at the top. **Go download it** opens the download page in your browser; **Not now** hides it until the next version. It sends no data about you and installs nothing by itself, and you can turn it off in **Settings → General → Tell me when there's a new version**.

## On a Mac

The app is the same. These things change:

- **The recording icon** is in the menu bar, at the top, near the clock: one click records, another click stops. When you close the window the app stays there; to come back, click its icon in the Dock. To really quit: **Cmd+Q**.
- **The first time you record**, macOS asks for permission to record the sound: click **Allow**. If you said no, you can change it in **System Settings → Privacy & Security → Screen & System Audio Recording**.
- **The first time you record your voice**, macOS asks for permission to use the microphone. If you said no, you can change it in **System Settings → Privacy & Security → Microphone**.
- **Shortcuts** use **Cmd** instead of Ctrl (Cmd+Z undoes, Cmd+C copies).
- **Separating instruments** has a single version. With an Apple chip (M1 or newer) it's fast; on an Intel Mac it takes longer.
- **The app's volume** follows the Mac's main volume: macOS doesn't have one per program.

You need macOS 14.6 or newer.

## Keyboard shortcuts

- **Space**: play / stop.
- **Enter**: save the selection as a sample.
- **Ctrl+Z / Ctrl+Y**: undo / redo.
- **Esc**: clear the selection (also the song's track selection).
- **Del**: delete the picked clip in the song.
- **A W S E D F T G Y H U J K**, **Z / X**: piano on the keyboard (piano roll open).
- In the step grid (reach it with **Tab**): **arrows** move from step to step and **Enter** adds or removes the hit.
- In the step grid, with a bar picked: **Ctrl+C / V** (copy, paste), **Del** (clear) and **Esc** (let go).
- In the piano roll, with notes picked: **Ctrl+A / C / X / V / D** (pick all, copy, cut, paste, duplicate), **Del** (delete), **arrows** (move) and **Esc** (let go).
- In the piano roll with the **Curve** tool: **Del** deletes the picked point, **Esc** lets it go, **Shift** while dragging fine-tunes.
- In the equalizer, with a point picked (Tab): **arrows** move it (Shift = big steps), **Home** or **Del** put it back.

## If something doesn't work

- **Nothing was recorded**: something has to be playing on the PC. Some protected videos (Netflix) record as silence.
- **The microphone doesn't work**: on Windows, check in **Settings → Privacy & security → Microphone** that desktop apps can use it. Then click **Try again**.
- **A sound has a warning triangle**: the original file of that sample was moved or deleted.
- **The export says it clipped**: turn down the main volume or a sound's.
- **The phone won't connect**: see the phone section of this manual.
- **Your friend's room doesn't show up**: be on the same Wi-Fi (guest or hotel Wi-Fi sometimes doesn't let PCs see each other). The first time, on the PC that opens the room, Windows asks about the firewall: allow access on **private networks**. You can also type the address by hand.
- **The room sounds out of sync**: on the late PC, **More → My speakers' delay**.
- **I can't hear a sound in the room**: check if its row says **you don't hear it** (you muted that person or have **Only mine** on), or if it's on M (muted for everyone). If you just changed it, you hear it when the next bar starts.
- **The invite doesn't work**: make sure it's the latest one you got and that the room is still open. Copy all of it (it starts with **SL-**). If it still doesn't work, it may be one of the homes' connection: try again in a while.
- **It doesn't work with Tailscale**: Tailscale has to be on on both PCs, and the room's PC shared with your friend (**Share**). Try typing the **100.…** address again. If Windows asked about the firewall, it has to be allowed on **private networks**.
- **The room dropped**: you go back to your song. Click **Reconnect** when the other PC is back.
- **The separator setup was interrupted**: click **Retry**. It picks up where it left off, it doesn't download everything again.
- **The separator won't start**: click **Retry**. If it keeps failing, **Reinstall the separator**.

## Special thanks

To **Andrés (andrusio)**, for the inspiration and for being such a great help in making this app. The rhythms of the 21 styles come from his pattern library: **andrusio.github.io/drums-patterns**.

# On the phone

## Connecting

1. On the PC, open Sampler Lab and click **Phone** (at the top) → **Turn on**.
2. Connect the phone to the **same Wi-Fi** as the PC.
3. Scan the QR code with the phone's camera. The studio opens in the browser.

The sound comes out of the **phone** (you can use headphones). Your samples are taken from the PC. The song is the same on both sides: what you do on the phone shows up on the PC and vice versa.

At the top you see the position, the BPM and a dot: **green** means it's connected to the PC.

## Playing the pads

Each square in the **Pads** tab is a sound from your song, with its color.

- **Tap a pad** to hear it.
- With play on, **the pads light up** when the beat hits them: so you see what's playing.

## Recording what you play

1. Tap **Record**: the pattern starts playing.
2. Tap the pads in time. Each hit is written into the pattern, snapped to the grid.
3. Tap **Record** again (or stop) to finish.

If you made a mistake, **undo** (the arrow at the top) deletes the last thing.

## Editing steps

In the **Steps** tab:

1. At the top pick a sound (each with its color).
2. The 16 squares are one bar: each row is a beat (1, 2, 3, 4). Tap a square to add or remove a hit.
3. If the pattern has more than one bar, pick which one at the bottom.
4. **Listen** plays the sound, **Clear** removes all its hits in this pattern, **Mute** silences it and the slider is its volume in this pattern.

If the sound has a melody, in **Steps** you see a drawing of its notes and the **Edit its notes** button.

## Playing and editing notes

In the **Notes** tab, pick a sound at the top:

1. **Tap an empty square** to add a note. **Note length** says how long it lasts.
2. **Tap a note** to choose it: arrows to move it, **Shorter**, **Longer** and the trash can show up.
3. Swipe to see more bars or lower and higher notes.

**In the scale** shows only the notes that fit your song; **All** shows them all. With **Chords** on, each tap adds or plays a whole chord.

At the bottom there's a **keyboard**: tap **Record** and what you play is written down, with its length. **−** and **+** change the octave.

## Building the song

The **Song** tab has the tracks and bars. Here Play plays the whole song.

1. Pick a pattern at the top and **tap an empty bar** to put it there.
2. **Tap a block** to move it with the arrows, make it **Shorter** or **Longer**, **Repeat**, **Mute** or **Clear** it.
3. **Tap a number** at the top so the song starts from that bar.
4. **Tap a track's name** to mute it, solo it, rename it or delete it. **Track** adds one.

Bars painted with **×2**, **×4**… are repeats: they're changed on the PC.

## Changing how it sounds

The **How … sounds** button (in Pads, Steps and Notes) opens the options of the chosen sound; in **Pads** it's the last one you hit. **Effects** has the presets, volume, reverb, delay, pan, **Lows**, **Mids** and **Highs** (they open with a tap), compressor and **More effects**, and they apply in that pattern. **Sound** has mute, solo and pitch, which apply to the whole song. The play button at the top lets you hear it while you change it. In **Sound** you can also rename it or take it out of the pattern.

## Adding sounds

The **Sounds** tab has the built-in drums, the synthesizer, your samples and the PC's sound packs. Packs are downloaded or imported from the PC.

- Tap the **name** to hear it.
- Tap **Add** to put it on your pads.

## Tidying up patterns

The three dots on the patterns row are for the open pattern: **Start from zero**, **Duplicate**, **Rename** and **Delete**. When you delete or take something out, the notice has **Undo** for a few seconds. A whole recording is undone in one go.

## Sending an audio from the phone

In **Sounds**, tap **Bring an audio from the phone** and pick the file. To record something new, use the phone's recorder and then pick it here. 15 minutes at most.

Once it's on the PC you choose where it goes: **On the pads**, to play it like any other sound, or **In the song**, on a new track. It stays on the PC, in the **Audio from the phone** pack.

## Patterns and tempo

- The buttons at the top (**Pattern 1**, **Pattern 2**…) change the pattern that plays and that you edit. **+** makes a new one.
- The **BPM** changes with **−** and **+**, or by tapping the number.

## If something doesn't work

- **The dot at the top is red** or "Not connected" shows up: check that Sampler Lab is open on the PC with **Phone** turned on and that the phone is on the same Wi-Fi.
- **No sound**: turn up the phone's volume and take it off silent mode. The first time, the browser may need you to tap play.
- **It says "The code is missing"**: scan the QR again (every time it's turned off, the code changes).
- **Windows asked about the firewall** on the PC: allow access on private networks.
