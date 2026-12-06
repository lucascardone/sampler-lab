//! Beat grid of a whole track, for the Mix tab: a precise tempo (the analysis' 0.1 BPM
//! rounding drifts ~0.1 s over a 3-minute song, audible when two tracks are beat-matched),
//! where the beats fall, and which of them is "the 1" of the bar (best effort; the UI lets the
//! user move it). Assumes a constant tempo, like the rest of the Mix.

use super::analysis::onset_envelope;

/// Result of [`beat_grid`].
#[derive(Debug, Clone, Copy, PartialEq)]
pub struct BeatGrid {
    /// Refined tempo.
    pub bpm: f64,
    /// Seconds from the start of the file to the first downbeat (0 ≤ offset < one bar).
    pub offset: f64,
}

/// Bins per beat when folding the onset envelope (10 ms frames → ~2.5 ms per bin at 120 BPM).
const BINS: usize = 96;

/// Fold `env` (frames at `fps`) modulo one beat of `bpm`: energy per phase bin.
fn fold(env: &[f32], fps: f64, bpm: f64) -> Vec<f32> {
    let period = 60.0 * fps / bpm;
    let mut bins = vec![0.0f32; BINS];
    for (i, v) in env.iter().enumerate() {
        let ph = (i as f64 / period).fract();
        bins[((ph * BINS as f64) as usize).min(BINS - 1)] += v;
    }
    // Light circular smoothing so a beat split between two bins still scores as one peak.
    (0..BINS).map(|b| 0.25 * bins[(b + BINS - 1) % BINS] + 0.5 * bins[b] + 0.25 * bins[(b + 1) % BINS]).collect()
}

/// Max bin over the mean: how well beats line up at this tempo, and the best phase bin.
fn sharpness(bins: &[f32]) -> (f32, usize) {
    let mean = bins.iter().sum::<f32>() / bins.len() as f32;
    let (best, &max) = bins.iter().enumerate().max_by(|a, b| a.1.total_cmp(b.1)).unwrap();
    (if mean > 0.0 { max / mean } else { 0.0 }, best)
}

/// Low-band onset strength per 10 ms frame (kicks), used to pick the downbeat.
fn low_onsets(x: &[f32], sr: f32, frames: usize, hop: usize) -> Vec<f32> {
    // Two one-pole low-passes at ~150 Hz.
    let a = (-2.0 * std::f32::consts::PI * 150.0 / sr).exp();
    let (mut y1, mut y2) = (0.0f32, 0.0f32);
    let mut energy = vec![0.0f32; frames];
    for (i, &v) in x.iter().enumerate() {
        y1 = (1.0 - a) * v + a * y1;
        y2 = (1.0 - a) * y1 + a * y2;
        let f = i / hop;
        if f < frames {
            energy[f] += y2 * y2;
        }
    }
    let mut prev = 0.0;
    energy
        .iter()
        .map(|&e| {
            let l = (1.0 + 1e4 * e).ln();
            let d = (l - prev).max(0.0);
            prev = l;
            d
        })
        .collect()
}

/// Refine `bpm` (as detected by `analysis::detect_tempo`) and find the first downbeat.
/// `None` if the audio is too short or has no rhythm to lock on.
pub fn beat_grid(mono: &[f32], sr: f32, bpm: f32) -> Option<BeatGrid> {
    if bpm <= 0.0 || (mono.len() as f32) < sr * 4.0 {
        return None;
    }
    let (env, fps) = onset_envelope(mono, sr);
    let fps = fps as f64;
    // ±0.6 % around the estimate in 0.005 BPM steps, then a finer pass around the best.
    let (mut best_bpm, mut best_score) = (bpm as f64, 0.0f32);
    let span = bpm as f64 * 0.006;
    let mut step = 0.005;
    let mut lo = bpm as f64 - span;
    let mut hi = bpm as f64 + span;
    for _ in 0..2 {
        let mut b = lo;
        while b <= hi {
            let (s, _) = sharpness(&fold(&env, fps, b));
            if s > best_score {
                best_score = s;
                best_bpm = b;
            }
            b += step;
        }
        lo = best_bpm - step;
        hi = best_bpm + step;
        step /= 10.0;
    }
    // Rhythm = this tempo folds far sharper than unrelated tempos do. (A spiky envelope with
    // no beat folds "sharply" at any tempo, so the absolute score alone can't tell.)
    let baseline = [0.89, 0.93, 1.07, 1.13].iter().map(|r| sharpness(&fold(&env, fps, bpm as f64 * r)).0).sum::<f32>() / 4.0;
    let contrast = best_score / baseline.max(1e-6);
    // Measured: no rhythm ≈ 1.3, real songs 1.9–6.4, click tracks ~17.
    if best_score < 1.15 || contrast < 1.5 {
        return None; // no beat stands out: ambient, speech, live rubato
    }
    let (_, phase_bin) = sharpness(&fold(&env, fps, best_bpm));
    let beat = 60.0 / best_bpm;
    // The envelope reacts to an attack about half an analysis window (2048 samples) late
    // relative to frame starts; frames are `hop` samples apart. Measured with click tracks.
    let hop = (sr / 100.0).round() as usize;
    let latency = ONSET_LATENCY_SECS;
    let first_beat = ((phase_bin as f64 + 0.5) / BINS as f64 * beat - latency).rem_euclid(beat);

    // Downbeat: of the 4 beats of a bar, the one with the strongest low-band onsets.
    let low = low_onsets(mono, sr, env.len() + 2, hop);
    let frame_of = |t: f64| (t * fps).round() as isize;
    let mut score = [0.0f32; 4];
    let bars = (mono.len() as f64 / sr as f64 / (4.0 * beat)) as usize;
    for (j, sc) in score.iter_mut().enumerate() {
        for m in 0..bars {
            let t = first_beat + (j + 4 * m) as f64 * beat;
            let f = frame_of(t);
            // Peak within ±30 ms.
            let mut peak = 0.0f32;
            for d in -3..=3 {
                if let Some(&v) = low.get((f + d).max(0) as usize) {
                    peak = peak.max(v);
                }
            }
            *sc += peak;
        }
    }
    let j = (0..4).max_by(|&a, &b| score[a].total_cmp(&score[b])).unwrap();
    let offset = (first_beat + j as f64 * beat).rem_euclid(4.0 * beat);
    Some(BeatGrid { bpm: (best_bpm * 1000.0).round() / 1000.0, offset })
}

/// The onset envelope labels an attack by the start of the first STFT frame that contains it,
/// ~36 ms before it really sounds. Calibrated with `grid_finds_clicks_and_downbeat` (< 3 ms error).
const ONSET_LATENCY_SECS: f64 = -0.036;

/// Integrated loudness, roughly: RMS in dBFS over the louder half of 400 ms blocks
/// (quiet intros and breaks don't make a track look quieter than it sounds).
pub fn loudness_db(mono: &[f32], sr: f32) -> f32 {
    let block = (sr * 0.4) as usize;
    if block == 0 || mono.len() < block {
        let ms = mono.iter().map(|v| v * v).sum::<f32>() / mono.len().max(1) as f32;
        return 10.0 * ms.max(1e-10).log10();
    }
    let mut blocks: Vec<f32> = mono.chunks(block).map(|c| c.iter().map(|v| v * v).sum::<f32>() / c.len() as f32).collect();
    blocks.sort_by(|a, b| b.total_cmp(a));
    let half = &blocks[..blocks.len().div_ceil(2)];
    let ms = half.iter().sum::<f32>() / half.len() as f32;
    10.0 * ms.max(1e-10).log10()
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::f32::consts::PI;

    /// Kick on beat 1 of each bar, snare-ish noise on 2-4, a sustained chord throughout.
    fn track(sr: u32, bpm: f64, offset: f64, secs: f64) -> Vec<f32> {
        let n = (sr as f64 * secs) as usize;
        let mut x: Vec<f32> = (0..n)
            .map(|i| {
                let t = i as f32 / sr as f32;
                0.05 * ((2.0 * PI * 220.0 * t).sin() + (2.0 * PI * 330.0 * t).sin())
            })
            .collect();
        let beat = 60.0 / bpm;
        let mut seed = 1u32;
        let mut k = 0usize;
        loop {
            let t = offset + k as f64 * beat;
            let s = (t * sr as f64).round() as usize;
            if s + 6000 >= n {
                break;
            }
            if k % 4 == 0 {
                for i in 0..6000 {
                    let tt = i as f32 / sr as f32;
                    x[s + i] += (2.0 * PI * 55.0 * tt).sin() * (-tt / 0.1).exp() * 0.8;
                }
            } else {
                for i in 0..2000 {
                    let tt = i as f32 / sr as f32;
                    seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
                    x[s + i] += (seed as f32 / u32::MAX as f32 - 0.5) * (-tt / 0.03).exp() * 0.6;
                }
            }
            k += 1;
        }
        x
    }

    #[test]
    fn grid_finds_clicks_and_downbeat() {
        let sr = 44100;
        for (bpm, offset) in [(124.37, 0.41), (97.0, 1.23), (140.0, 0.05)] {
            let x = track(sr, bpm, offset, 60.0);
            // Start from a slightly wrong, rounded estimate like detect_tempo gives.
            let g = beat_grid(&x, sr as f32, (bpm * 1.002) as f32).expect("grid");
            assert!((g.bpm - bpm).abs() < 0.02, "bpm {} vs {bpm}", g.bpm);
            let bar = 240.0 / bpm;
            let err = ((g.offset - offset + bar / 2.0).rem_euclid(bar) - bar / 2.0).abs();
            assert!(err < 0.015, "offset {:.4} vs {offset} (err {err:.4})", g.offset);
        }
    }

    #[test]
    fn no_grid_without_rhythm() {
        let sr = 44100;
        let x: Vec<f32> = (0..sr * 10).map(|i| (i as f32 * 0.01).sin() * 0.3).collect();
        assert!(beat_grid(&x, sr as f32, 120.0).is_none());
        assert!(beat_grid(&x[..1000], sr as f32, 120.0).is_none());
    }

    #[test]
    fn loudness_ignores_quiet_intro() {
        let sr = 44100.0;
        let loud: Vec<f32> = (0..441_000).map(|i| (i as f32 * 0.05).sin() * 0.5).collect();
        let mut with_intro = vec![0.001f32; 300_000];
        with_intro.extend(&loud);
        let a = loudness_db(&loud, sr);
        let b = loudness_db(&with_intro, sr);
        assert!((a - b).abs() < 1.0, "{a} vs {b}");
        assert!((a - (-9.0)).abs() < 0.5, "sine at 0.5 ≈ -9 dBFS, got {a}");
    }
}

#[cfg(test)]
mod spike {
    use crate::audio::AudioBuffer;
    use crate::audio::stretch::stretch;
    use std::f32::consts::PI;
    use std::time::Instant;

    /// `SAMPLER_TEST_AUDIO="a.mp3;b.mp3" cargo test spike_real -- --ignored --nocapture`
    #[test]
    #[ignore]
    fn spike_real_files() {
        let Ok(list) = std::env::var("SAMPLER_TEST_AUDIO") else { return };
        for path in list.split(';').filter(|s| !s.is_empty()) {
            let t = Instant::now();
            let buf = crate::audio::decode::decode_file(std::path::Path::new(path)).unwrap();
            let decode = t.elapsed().as_secs_f32();
            let mb = buf.num_frames() * buf.num_channels() * 4 / 1_000_000;
            println!("{path}\n  {} Hz, {} ch, {:.1} s, {mb} MB as f32; decode {decode:.2} s", buf.sample_rate, buf.num_channels(), buf.duration_secs());
            let t = Instant::now();
            let a = crate::audio::analysis::analyze(&buf);
            println!("  analyze (existing, whole file): {:.2} s → tempo {:?} key {:?}", t.elapsed().as_secs_f32(), a.tempo, a.key);
            if let Some(t) = a.tempo {
                let m = crate::audio::analysis::mono(&buf);
                let t0 = Instant::now();
                let g = super::beat_grid(&m, buf.sample_rate as f32, t.bpm);
                println!("  beat_grid: {:.2} s → {g:?}; loudness {:.1} dB", t0.elapsed().as_secs_f32(), super::loudness_db(&m, buf.sample_rate as f32));
            }
            for factor in [1.0 / 1.06, 1.06] {
                let t = Instant::now();
                let s = stretch(&buf, factor);
                println!("  stretch ×{factor:.4}: {:.2} s ({:.1} s out)", t.elapsed().as_secs_f32(), s.duration_secs());
            }
        }
    }

    /// Four-on-the-floor: an impulse + decaying 55 Hz "kick" on every beat, noise hats on the
    /// off-beats and a sustained chord, so WSOLA has tonal material to align on.
    fn groove(sr: u32, bpm: f32, secs: f32) -> (Vec<f32>, Vec<usize>) {
        let n = (sr as f32 * secs) as usize;
        let mut x = vec![0.0f32; n];
        for (i, v) in x.iter_mut().enumerate() {
            let t = i as f32 / sr as f32;
            *v = 0.08 * ((2.0 * PI * 220.0 * t).sin() + (2.0 * PI * 277.2 * t).sin() + (2.0 * PI * 329.6 * t).sin());
        }
        let beat = 60.0 / bpm;
        let mut kicks = Vec::new();
        let mut seed = 7u32;
        let mut k = 0;
        loop {
            let t = k as f32 * beat / 2.0;
            let s = (t * sr as f32).round() as usize;
            if s + 8000 >= n {
                break;
            }
            if k % 2 == 0 {
                kicks.push(s);
                x[s] += 0.9;
                for i in 0..8000 {
                    let tt = i as f32 / sr as f32;
                    x[s + i] += (2.0 * PI * 55.0 * tt).sin() * (-tt / 0.08).exp() * 0.6;
                }
            } else {
                for i in 0..1500 {
                    let tt = i as f32 / sr as f32;
                    seed = seed.wrapping_mul(1664525).wrapping_add(1013904223);
                    x[s + i] += (seed as f32 / u32::MAX as f32 - 0.5) * (-tt / 0.01).exp() * 0.3;
                }
            }
            k += 1;
        }
        (x, kicks)
    }

    #[test]
    #[ignore]
    fn spike_wsola_jitter() {
        let sr = 44100;
        let (x, kicks) = groove(sr, 126.0, 40.0);
        let buf = AudioBuffer::new(sr, vec![x]);
        for factor in [1.0 / 1.06, 1.0 / 1.03, 1.03, 1.06, 1.12, 0.8] {
            let t = Instant::now();
            let y = stretch(&buf, factor);
            let secs = t.elapsed().as_secs_f32();
            let y = &y.channels[0];
            let (mut worst, mut sum, mut sum_abs, mut weak, mut doubled) = (0.0f32, 0.0f32, 0.0f32, 0, 0);
            let win = (sr as f32 * 0.03) as isize;
            for &k in &kicks[2..kicks.len() - 2] {
                let expect = (k as f64 * factor) as isize;
                let lo = (expect - win).max(0) as usize;
                let hi = ((expect + win) as usize).min(y.len());
                // The impulse is the only place where two consecutive samples jump by ~0.9.
                let mut jumps: Vec<(usize, f32)> = (lo + 1..hi).map(|i| (i, y[i] - y[i - 1])).filter(|j| j.1 > 0.2).collect();
                jumps.sort_by(|a, b| b.1.total_cmp(&a.1));
                let Some(&(pos, amp)) = jumps.first() else {
                    weak += 1;
                    continue;
                };
                if amp < 0.6 {
                    weak += 1;
                }
                if jumps.iter().any(|j| (j.0 as isize - pos as isize).abs() > 8 && j.1 > 0.25) {
                    doubled += 1;
                }
                let off = (pos as isize - expect) as f32 / sr as f32 * 1000.0;
                worst = worst.max(off.abs());
                sum += off;
                sum_abs += off.abs();
            }
            let n = (kicks.len() - 4) as f32;
            println!(
                "×{factor:.4}: {secs:.2} s for 40 s mono · kick timing: mean {:+.2} ms, mean|.| {:.2} ms, worst {worst:.2} ms · weak {weak} · doubled {doubled} of {n}",
                sum / n,
                sum_abs / n
            );
        }
    }
}
