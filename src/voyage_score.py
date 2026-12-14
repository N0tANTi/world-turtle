"""Cinema-grade spatial foley & full-length orchestral-cosmic score for the World Turtle voyage.

Balance & Architecture:
  - Music-forward cinema mix: a continuous, emotionally evolving orchestral score leads the
    entire 36-second journey (opening Flute/Harp/Strings adventure motif -> noble Canyon Horns
    -> warm nostalgic Autumn Cello & Harp -> crystalline Alpine Snow climb -> dramatic Volcano
    brass/timpani surge -> radiant Lagoon ascent -> breathtaking Interstellar-meets-Ghibli
    Cosmic World Turtle climax).
  - First-half diegetic nature SFX & spatial foley (0.0 - 26.5 s) sit cleanly underneath the
    music as a refined, realistic atmosphere rather than overpowering the soundtrack, while
    still preserving every landmark cue (jungle birds & macaws, right waterfall at ~2.85 s,
    sandstone arch Doppler whoosh at 7.70 s, autumn leaves, alpine blizzard, volcano rumble &
    lava crackle, left coastal waterfall at ~24.4 s, and the warm World Turtle hum at 28.1 s).
"""
from __future__ import annotations

import math
import os
import subprocess
import sys
import tempfile
import warnings
import wave
from pathlib import Path

import mido
import numpy as np
from scipy import signal
from scipy.io import wavfile

SR = 48_000
TPB = 480
BPM = 60.0  # 1 beat = 1.000 s for exact second-locked cueing

ROOT = Path(__file__).resolve().parents[2]
TOOLS_DIR = ROOT / ".local" / "audio-tools"


def find_fluidsynth() -> Path:
    env = os.environ.get("FLUIDSYNTH_PATH")
    if env and Path(env).is_file():
        return Path(env)
    matches = list((TOOLS_DIR / "fluidsynth").rglob("fluidsynth.exe"))
    if matches:
        return matches[0]
    raise FileNotFoundError(f"fluidsynth.exe not found under {TOOLS_DIR / 'fluidsynth'}")


def find_soundfont() -> Path:
    sf_dir = TOOLS_DIR / "soundfonts"
    for name in ("GeneralUser_GS.sf2", "MuseScore_General.sf3", "MuseScore_General.sf2"):
        p = sf_dir / name
        if p.is_file():
            return p
    raise FileNotFoundError(f"No SoundFont found in {sf_dir}")


# ---------------------------------------------------------------------------
# Math & Spatial Helpers
# ---------------------------------------------------------------------------
def smoothstep(x: np.ndarray, a: float, b: float) -> np.ndarray:
    u = np.clip((x - a) / max(b - a, 1e-9), 0.0, 1.0)
    return u * u * (3.0 - 2.0 * u)


def window(t: np.ndarray, start: float, end: float, fade_in: float, fade_out: float | None = None) -> np.ndarray:
    if fade_out is None:
        fade_out = fade_in
    return smoothstep(t, start, start + fade_in) * (1.0 - smoothstep(t, end - fade_out, end))


def pink_noise(n: int, rng: np.random.Generator) -> np.ndarray:
    w = rng.standard_normal(n)
    spec = np.fft.rfft(w)
    freqs = np.fft.rfftfreq(n, 1.0 / SR)
    scale = 1.0 / np.maximum(freqs, 16.0) ** 0.5
    scale[0] = 0.0
    p = np.fft.irfft(spec * scale, n=n)
    return p / (np.std(p) + 1e-12)


def brown_noise(n: int, rng: np.random.Generator) -> np.ndarray:
    w = rng.standard_normal(n)
    spec = np.fft.rfft(w)
    freqs = np.fft.rfftfreq(n, 1.0 / SR)
    scale = 1.0 / np.maximum(freqs, 14.0) ** 0.92
    scale[0] = 0.0
    p = np.fft.irfft(spec * scale, n=n)
    return p / (np.std(p) + 1e-12)


def bandpass(x: np.ndarray, lo: float, hi: float, order: int = 2) -> np.ndarray:
    nyq = SR * 0.5
    b, a = signal.butter(order, [max(10.0, lo) / nyq, min(nyq - 100.0, hi) / nyq], btype="band")
    return signal.lfilter(b, a, x)


def lowpass(x: np.ndarray, cutoff: float, order: int = 2) -> np.ndarray:
    b, a = signal.butter(order, min(cutoff, SR * 0.48) / (SR * 0.5), btype="low")
    return signal.lfilter(b, a, x)


def highpass(x: np.ndarray, cutoff: float, order: int = 2) -> np.ndarray:
    b, a = signal.butter(order, max(12.0, cutoff) / (SR * 0.5), btype="high")
    return signal.lfilter(b, a, x)


def add_panned(bus: np.ndarray, start_s: float, mono: np.ndarray, gain: float = 1.0, pan: float = 0.0) -> None:
    i0 = int(round(start_s * SR))
    if i0 >= len(bus) or i0 + len(mono) <= 0:
        return
    src0 = max(0, -i0)
    dst0 = max(0, i0)
    count = min(len(mono) - src0, len(bus) - dst0)
    if count <= 0:
        return
    ang = (float(np.clip(pan, -1.0, 1.0)) + 1.0) * math.pi * 0.25
    seg = mono[src0 : src0 + count]
    bus[dst0 : dst0 + count, 0] += seg * (gain * math.cos(ang))
    bus[dst0 : dst0 + count, 1] += seg * (gain * math.sin(ang))


def add_swept_pan(
    bus: np.ndarray, start_s: float, mono: np.ndarray, gain: float, pan0: float, pan1: float
) -> None:
    i0 = int(round(start_s * SR))
    if i0 >= len(bus) or i0 + len(mono) <= 0:
        return
    src0 = max(0, -i0)
    dst0 = max(0, i0)
    count = min(len(mono) - src0, len(bus) - dst0)
    if count <= 0:
        return
    u = np.linspace(src0 / max(len(mono), 1), (src0 + count) / max(len(mono), 1), count)
    pan_curve = np.clip(pan0 + (pan1 - pan0) * u, -1.0, 1.0)
    ang = (pan_curve + 1.0) * math.pi * 0.25
    seg = mono[src0 : src0 + count] * gain
    bus[dst0 : dst0 + count, 0] += seg * np.cos(ang)
    bus[dst0 : dst0 + count, 1] += seg * np.sin(ang)


# ---------------------------------------------------------------------------
# MIDI Builder & FluidSynth Renderer
# ---------------------------------------------------------------------------
class MidiBuilder:
    def __init__(self, bpm: float = BPM, tpb: int = TPB):
        self.bpm = bpm
        self.tpb = tpb
        self.events: list[tuple[int, int, mido.Message]] = []
        self._order = 0

    def sec_to_tick(self, sec: float) -> int:
        return max(0, int(round(sec * (self.bpm / 60.0) * self.tpb)))

    def add(self, tick: int, msg: mido.Message) -> None:
        self._order += 1
        self.events.append((tick, self._order, msg))

    def setup_channel(
        self, ch: int, program: int, bank: int = 0, vol: int = 105, pan: int = 64
    ) -> None:
        self.add(0, mido.Message("control_change", channel=ch, control=0, value=bank))
        self.add(0, mido.Message("control_change", channel=ch, control=32, value=0))
        self.add(0, mido.Message("program_change", channel=ch, program=program))
        self.add(0, mido.Message("control_change", channel=ch, control=7, value=vol))
        self.add(0, mido.Message("control_change", channel=ch, control=10, value=pan))
        self.add(0, mido.Message("control_change", channel=ch, control=11, value=127))
        self.add(0, mido.Message("control_change", channel=ch, control=91, value=0))
        self.add(0, mido.Message("control_change", channel=ch, control=93, value=0))

    def cc_ramp(self, ch: int, control: int, t0: float, t1: float, v0: int, v1: int, steps: int = 20) -> None:
        for i in range(steps + 1):
            u = i / max(steps, 1)
            t = t0 + (t1 - t0) * u
            val = int(round(v0 + (v1 - v0) * u))
            self.add(
                self.sec_to_tick(t),
                mido.Message("control_change", channel=ch, control=control, value=max(0, min(127, val))),
            )

    def note_sec(self, ch: int, pitch: int, t_start: float, dur: float, vel: int = 90) -> None:
        t0 = self.sec_to_tick(t_start)
        t1 = max(t0 + 1, self.sec_to_tick(t_start + dur))
        self.add(t0, mido.Message("note_on", channel=ch, note=int(pitch), velocity=max(1, min(127, int(vel)))))
        self.add(t1, mido.Message("note_off", channel=ch, note=int(pitch), velocity=0))

    def save(self, path: Path) -> None:
        mid = mido.MidiFile(type=0, ticks_per_beat=self.tpb)
        track = mido.MidiTrack()
        mid.tracks.append(track)
        track.append(mido.MetaMessage("set_tempo", tempo=mido.bpm2tempo(self.bpm), time=0))
        self.events.sort(key=lambda item: (item[0], item[1]))
        prev = 0
        for tick, _, msg in self.events:
            track.append(msg.copy(time=max(0, tick - prev)))
            prev = tick
        track.append(mido.MetaMessage("end_of_track", time=self.tpb))
        mid.save(str(path))


def render_midi_fluidsynth(midi_path: Path, wav_path: Path, samples: int, gain: float = 0.80) -> np.ndarray:
    fs = find_fluidsynth()
    sf = find_soundfont()
    cmd = [
        str(fs),
        "-ni",
        "-g", f"{gain:.2f}",
        "-R", "0",
        "-C", "0",
        "-r", str(SR),
        "-O", "float",
        "-F", str(wav_path),
        str(sf),
        str(midi_path),
    ]
    subprocess.run(cmd, check=True, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    with warnings.catch_warnings():
        warnings.simplefilter("ignore", wavfile.WavFileWarning)
        sr_in, audio_in = wavfile.read(str(wav_path))
    if sr_in != SR:
        raise ValueError(f"Expected {SR} Hz from FluidSynth, got {sr_in}")
    if audio_in.dtype in (np.float32, np.float64):
        audio = audio_in.astype(np.float64)
    elif audio_in.dtype == np.int16:
        audio = audio_in.astype(np.float64) / 32768.0
    else:
        audio = audio_in.astype(np.float64) / 2147483648.0
    if audio.ndim == 1:
        audio = np.column_stack([audio, audio])
    out = np.zeros((samples, 2), dtype=np.float64)
    k = min(samples, len(audio))
    out[:k] = audio[:k, :2]
    return out


# ---------------------------------------------------------------------------
# PART 1: Sampled Nature SFX via GeneralUser_GS.sf2 (Refined & Music-Friendly)
# ---------------------------------------------------------------------------
def build_nature_sfx_midi(midi_path: Path, duration: float) -> None:
    """Real sampled GeneralUser GS nature presets — clean, evocative, never crowding the BGM."""
    m = MidiBuilder(bpm=60.0)

    CH_BIRDS_L = 0      # bank 0, prog 123: Birds (left canopy)
    CH_BIRDS_R = 1      # bank 0, prog 123: Birds (right canopy)
    CH_BIRD2 = 2        # bank 3, prog 123: Bird 2 (exotic macaw calls)
    CH_STREAM = 3       # bank 4, prog 122: Stream (flowing river)
    CH_SURF_R = 4       # bank 0, prog 122: Seashore (right jungle waterfall)
    CH_SURF_L = 5       # bank 0, prog 122: Seashore (left coastal waterfall)
    CH_WIND = 6         # bank 3, prog 122: Howling Winds (canyon -> blizzard)
    CH_THUNDER = 7      # bank 2, prog 122: Thunder (volcanic deep booms)
    CH_EXPLODE = 8      # bank 3, prog 127: Explosion (caldera eruption bursts)
    CH_BUBBLES = 10     # bank 5, prog 122: Bubbles (viscous lava glugs)
    CH_CHIME = 11       # bank 5, prog 124: Windchime (autumn / lagoon glint)
    CH_REVCYM = 12      # bank 0, prog 119: Reverse Cymbal (cloud-break riser)

    m.setup_channel(CH_BIRDS_L, 123, bank=0, vol=94, pan=22)
    m.setup_channel(CH_BIRDS_R, 123, bank=0, vol=94, pan=106)
    m.setup_channel(CH_BIRD2, 123, bank=3, vol=90, pan=74)
    m.setup_channel(CH_STREAM, 122, bank=4, vol=86, pan=64)
    m.setup_channel(CH_SURF_R, 122, bank=0, vol=96, pan=108)
    m.setup_channel(CH_SURF_L, 122, bank=0, vol=96, pan=18)
    m.setup_channel(CH_WIND, 122, bank=3, vol=92, pan=64)
    m.setup_channel(CH_THUNDER, 122, bank=2, vol=98, pan=74)
    m.setup_channel(CH_EXPLODE, 127, bank=3, vol=92, pan=84)
    m.setup_channel(CH_BUBBLES, 122, bank=5, vol=84, pan=88)
    m.setup_channel(CH_CHIME, 124, bank=5, vol=64, pan=64)
    m.setup_channel(CH_REVCYM, 119, bank=0, vol=98, pan=64)

    # 1. Opening Tropical Rainforest & Macaw Chorus (0.05 - 4.3 s)
    for t0, p, d, v in [(0.08, 62, 1.40, 96), (1.35, 66, 1.30, 88), (2.75, 60, 1.15, 78)]:
        m.note_sec(CH_BIRDS_L, p, t0, d, v)
    for t0, p, d, v in [(0.45, 65, 1.35, 96), (1.85, 68, 1.25, 88), (3.15, 63, 1.00, 76)]:
        m.note_sec(CH_BIRDS_R, p, t0, d, v)
    for t0, p, d, v, pan in [
        (0.28, 57, 0.95, 90, 30),
        (1.05, 61, 0.88, 86, 98),
        (2.05, 59, 0.85, 78, 38),
        (3.60, 63, 0.75, 70, 90),
    ]:
        m.add(m.sec_to_tick(max(0.0, t0 - 0.02)), mido.Message("control_change", channel=CH_BIRD2, control=10, value=pan))
        m.note_sec(CH_BIRD2, p, t0, d, v)

    # Returning Macaw Flock at Turquoise Lagoon & Ascent (23.3 - 26.4 s)
    m.note_sec(CH_BIRDS_L, 63, 23.40, 1.45, 88)
    m.note_sec(CH_BIRDS_R, 66, 24.05, 1.50, 92)
    m.note_sec(CH_BIRDS_L, 65, 25.00, 1.25, 82)
    for t0, p, d, v, pan in [
        (23.70, 60, 0.90, 86, 44),
        (24.60, 64, 0.95, 88, 88),
        (25.50, 62, 0.85, 78, 34),
    ]:
        m.add(m.sec_to_tick(t0 - 0.02), mido.Message("control_change", channel=CH_BIRD2, control=10, value=pan))
        m.note_sec(CH_BIRD2, p, t0, d, v)

    # 2. Gentle Flowing River Stream (0.0 - 13.8 s, returning 22.2 - 26.2 s)
    m.cc_ramp(CH_STREAM, 11, 0.0, 0.4, 30, 102, 8)
    m.note_sec(CH_STREAM, 60, 0.0, 7.6, 92)
    m.note_sec(CH_STREAM, 58, 7.2, 7.0, 92)
    m.cc_ramp(CH_STREAM, 11, 4.3, 5.3, 102, 58, 8)
    m.cc_ramp(CH_STREAM, 11, 7.6, 8.6, 58, 96, 10)
    m.cc_ramp(CH_STREAM, 11, 13.0, 14.3, 96, 0, 12)
    m.cc_ramp(CH_STREAM, 11, 22.1, 23.6, 10, 96, 10)
    m.note_sec(CH_STREAM, 62, 22.1, 4.2, 92)
    m.cc_ramp(CH_STREAM, 11, 25.4, 26.4, 96, 0, 10)

    # 3. Right-Side Jungle Waterfall (springs[0], peaks ~2.85 s)
    m.cc_ramp(CH_SURF_R, 11, 1.0, 2.75, 10, 108, 14)
    m.cc_ramp(CH_SURF_R, 11, 3.25, 4.45, 108, 0, 14)
    m.note_sec(CH_SURF_R, 56, 1.00, 3.55, 102)
    m.note_sec(CH_SURF_R, 63, 1.45, 2.95, 84)

    # 4. Left-Side Coastal Waterfall (springs[1], peaks ~24.35 s)
    m.cc_ramp(CH_SURF_L, 11, 22.6, 24.25, 10, 108, 14)
    m.cc_ramp(CH_SURF_L, 11, 24.75, 26.15, 108, 0, 14)
    m.note_sec(CH_SURF_L, 57, 22.60, 3.60, 102)
    m.note_sec(CH_SURF_L, 64, 23.15, 2.90, 82)

    # 5. Howling Winds: Desert Canyon (4.3 - 8.2 s) & Alpine Blizzard (13.8 - 18.0 s)
    m.cc_ramp(CH_WIND, 11, 4.2, 5.7, 0, 62, 10)
    m.cc_ramp(CH_WIND, 11, 7.6, 8.6, 62, 18, 8)
    m.note_sec(CH_WIND, 52, 4.2, 4.5, 84)
    m.cc_ramp(CH_WIND, 11, 13.8, 15.4, 18, 108, 16)
    m.cc_ramp(CH_WIND, 11, 16.9, 18.4, 108, 22, 14)
    m.cc_ramp(CH_WIND, 11, 18.4, 19.8, 22, 0, 10)
    m.note_sec(CH_WIND, 61, 13.8, 5.2, 102)
    m.note_sec(CH_WIND, 68, 14.5, 3.8, 88)

    # 6. Active Volcano Thunder, Eruption Blasts & Lava Bubbles (17.5 - 21.8 s)
    m.cc_ramp(CH_THUNDER, 11, 17.3, 18.6, 28, 104, 12)
    m.cc_ramp(CH_THUNDER, 11, 21.1, 22.4, 104, 0, 14)
    m.note_sec(CH_THUNDER, 44, 17.55, 3.4, 96)
    m.note_sec(CH_THUNDER, 40, 19.15, 3.0, 104)
    m.note_sec(CH_EXPLODE, 38, 18.35, 1.7, 74)
    m.note_sec(CH_EXPLODE, 34, 19.55, 2.1, 90)
    m.note_sec(CH_EXPLODE, 36, 20.65, 1.6, 84)
    for bt, bp, bd, bv in [(18.7, 43, 1.1, 76), (19.8, 41, 1.2, 86), (20.7, 44, 1.0, 90)]:
        m.note_sec(CH_BUBBLES, bp, bt, bd, bv)

    # 7. Sunlit Autumn & Lagoon Windchime Glint
    m.note_sec(CH_CHIME, 68, 9.05, 2.4, 54)
    m.note_sec(CH_CHIME, 72, 24.80, 2.1, 52)

    # 8. Stratospheric Cloud-Break Reverse Cymbal Riser (25.45 -> 27.45 s)
    m.note_sec(CH_REVCYM, 60, 25.40, 2.05, 98)

    m.save(midi_path)


# ---------------------------------------------------------------------------
# PART 2: Full-Journey Symphonic & Cosmic Score via GeneralUser_GS.sf2
# ---------------------------------------------------------------------------
def build_orchestral_score_midi(midi_path: Path, duration: float) -> None:
    """Continuous, emotionally rich 36-second cinema score in D Major / Dorian / Lydian Wonder:
      - 0.0 - 4.5 s  : Emerald River Awakening — lyrical Flute + rippling Harp + warm Slow Strings
      - 4.5 - 8.2 s  : Sandstone Canyon Wonder — broadening French Horns + rich Cello + Arch swell
      - 8.2 - 14.0 s : Golden Autumn Nostalgia — expressive Cello & Flute duet + cascading Harp
      - 14.0 - 17.8 s: Alpine Snow Ascent — crystalline Celesta + Halo Pad + soaring dramatic Strings
      - 17.8 - 22.0 s: Erupting Volcano Surge — powerful low Brass, Contrabass & Timpani tension
      - 22.0 - 27.4 s: Turquoise Lagoon Release — buoyant Flute, Harp & swelling Strings -> cloud riser
      - 27.8 - 30.0 s: Smiling World Turtle Portrait — Interstellar Pipe Organ pedal + Solar Wind
                       + spacious warm strings framing the turtle's soulful greeting hum
      - 30.0 - 36.0 s: Grand Cosmic Pullback — FULL ORCHESTRA + CHOIR + HORNS rising-fifth anthem!
    """
    m = MidiBuilder(bpm=60.0)

    CH_STRINGS = 0    # Stereo Strings Slow (prog 49)
    CH_CELLO = 1      # Cello (prog 42)
    CH_BASS = 2       # Double Bass (prog 43)
    CH_ORGAN = 3      # Pipe Organ (prog 19)
    CH_HORNS = 4      # French Horns (prog 60)
    CH_CHOIR = 5      # Concert Choir (prog 52)
    CH_SOLAR = 6      # Solar Wind (bank 11, prog 89)
    CH_HALO = 7       # Halo Pad (prog 94)
    CH_HARP = 8       # Orchestral Harp (prog 46)
    CH_FLUTE = 10     # Flute (prog 73) — lyrical soaring melody over the biomes!
    CH_CELESTE = 11   # Celeste (prog 8) — alpine snow & cosmic starlight
    CH_TIMP = 12      # Timpani (prog 47)
    CH_BD = 13        # Concert Bass Drum (bank 8, prog 116)

    m.setup_channel(CH_STRINGS, 49, bank=0, vol=110, pan=64)
    m.setup_channel(CH_CELLO, 42, bank=0, vol=104, pan=74)
    m.setup_channel(CH_BASS, 43, bank=0, vol=104, pan=56)
    m.setup_channel(CH_ORGAN, 19, bank=0, vol=86, pan=64)
    m.setup_channel(CH_HORNS, 60, bank=0, vol=106, pan=52)
    m.setup_channel(CH_CHOIR, 52, bank=0, vol=98, pan=64)
    m.setup_channel(CH_SOLAR, 89, bank=11, vol=92, pan=64)
    m.setup_channel(CH_HALO, 94, bank=0, vol=88, pan=64)
    m.setup_channel(CH_HARP, 46, bank=0, vol=104, pan=42)
    m.setup_channel(CH_FLUTE, 73, bank=0, vol=106, pan=78)
    m.setup_channel(CH_CELESTE, 8, bank=0, vol=92, pan=84)
    m.setup_channel(CH_TIMP, 47, bank=0, vol=102, pan=48)
    m.setup_channel(CH_BD, 116, bank=8, vol=110, pan=64)

    # ------------------------------------------------------------------
    # SCENE 1 (0.0 - 4.5 s): TROPICAL RIVER AWAKENING (Dmaj9 -> Asus4/E)
    # ------------------------------------------------------------------
    m.cc_ramp(CH_STRINGS, 11, 0.0, 1.4, 38, 84, 14)
    m.cc_ramp(CH_CELLO, 11, 0.0, 1.6, 36, 82, 14)
    m.cc_ramp(CH_BASS, 11, 0.0, 1.8, 28, 72, 12)
    for p in (50, 57, 62, 66, 69):
        m.note_sec(CH_STRINGS, p, 0.05, 4.45, 84)
    m.note_sec(CH_CELLO, 50, 0.05, 4.45, 82)
    m.note_sec(CH_BASS, 38, 0.10, 4.40, 78)

    # Sparkling river Harp arpeggios
    for t0, p, v in [
        (0.15, 50, 74), (0.42, 57, 72), (0.70, 62, 76), (0.98, 66, 74), (1.28, 69, 78), (1.60, 74, 76),
        (2.15, 52, 74), (2.42, 57, 72), (2.70, 64, 76), (2.98, 69, 78), (3.30, 74, 76), (3.65, 76, 74),
    ]:
        m.note_sec(CH_HARP, p, t0, 2.2, v)

    # Lyrical solo Flute — introduces the signature rising-fifth World Turtle motif!
    m.cc_ramp(CH_FLUTE, 11, 0.3, 1.2, 46, 98, 10)
    flute_open = [
        (0.45, 0.95, 74, 86),   # D5
        (1.42, 1.05, 81, 94),   # A5 (signature rising fifth!)
        (2.48, 0.72, 83, 92),   # B5 (gliding past waterfall)
        (3.22, 1.15, 78, 88),   # F#5
    ]
    for t0, dur, p, v in flute_open:
        m.note_sec(CH_FLUTE, p, t0, dur, v)

    # ------------------------------------------------------------------
    # SCENE 2 (4.5 - 8.2 s): SANDSTONE CANYON & ARCH SWELL (Gmaj7 -> Aadd4)
    # ------------------------------------------------------------------
    m.cc_ramp(CH_STRINGS, 11, 4.4, 7.6, 84, 102, 16)
    m.cc_ramp(CH_CELLO, 11, 4.4, 7.6, 82, 96, 14)
    m.cc_ramp(CH_BASS, 11, 4.4, 7.6, 72, 88, 12)
    m.cc_ramp(CH_HORNS, 11, 4.4, 7.5, 44, 96, 16)

    for p in (55, 59, 62, 66, 71):   # Gmaj7
        m.note_sec(CH_STRINGS, p, 4.50, 2.05, 90)
    m.note_sec(CH_CELLO, 43, 4.50, 2.05, 88)
    m.note_sec(CH_BASS, 43, 4.50, 2.05, 84)

    for p in (57, 62, 64, 69, 73):   # Aadd4 building right into the 7.70 s Arch!
        m.note_sec(CH_STRINGS, p, 6.50, 1.75, 96)
    m.note_sec(CH_CELLO, 45, 6.50, 1.75, 92)
    m.note_sec(CH_BASS, 45, 6.50, 1.75, 88)

    # Broad noble Canyon French Horns
    for t0, dur, p, v in [
        (4.65, 1.25, 62, 84),   # D4
        (5.90, 0.90, 64, 88),   # E4
        (6.80, 1.10, 69, 98),   # A4 (soars through the sandstone arch at 7.70 s!)
    ]:
        m.note_sec(CH_HORNS, p, t0, dur, v)
        m.note_sec(CH_HORNS, p - 12, t0, dur, int(v * 0.65))
    # Subtle warm timpani lift at the Arch pass (7.70 s)
    m.note_sec(CH_TIMP, 45, 7.68, 1.2, 82)

    # ------------------------------------------------------------------
    # SCENE 3 (8.2 - 14.0 s): GOLDEN AUTUMN VALLEY (Bm7 -> Gmaj9 -> Dmaj7 -> Asus4)
    # ------------------------------------------------------------------
    m.cc_ramp(CH_STRINGS, 11, 8.1, 9.2, 102, 88, 10)
    m.cc_ramp(CH_HORNS, 11, 8.0, 9.0, 96, 0, 10)
    m.cc_ramp(CH_CELLO, 11, 8.2, 9.6, 86, 98, 12)
    m.cc_ramp(CH_FLUTE, 11, 8.2, 9.4, 72, 96, 10)

    autumn_chords = [
        (8.20, 1.95, 47, [54, 59, 62, 66]),   # Bm7
        (10.12, 1.95, 43, [55, 59, 62, 66]),  # Gmaj7
        (12.04, 1.98, 45, [57, 62, 64, 69]),  # Asus4 -> alpine threshold
    ]
    for t0, dur, bass_p, s_notes in autumn_chords:
        m.note_sec(CH_BASS, bass_p, t0, dur, 78)
        m.note_sec(CH_CELLO, bass_p + 12, t0, dur, 86)
        for p in s_notes:
            m.note_sec(CH_STRINGS, p, t0, dur, 86)

    # Warm flowing Autumn Harp arpeggio
    for t0, p, v in [
        (8.35, 59, 76), (8.70, 62, 74), (9.05, 66, 78), (9.40, 69, 76), (9.78, 74, 74),
        (10.25, 55, 76), (10.60, 62, 74), (10.95, 66, 78), (11.30, 71, 76), (11.68, 74, 74),
        (12.20, 57, 74), (12.60, 64, 74), (13.00, 69, 76), (13.45, 74, 72),
    ]:
        m.note_sec(CH_HARP, p, t0, 2.3, v)

    # Nostalgic Autumn Flute melody gliding over the falling leaves
    for t0, dur, p, v in [
        (8.55, 0.90, 78, 86),   # F#5
        (9.48, 0.70, 76, 82),   # E5
        (10.22, 1.15, 74, 88),  # D5
        (11.40, 0.65, 76, 84),  # E5
        (12.08, 1.10, 78, 88),  # F#5
        (13.20, 0.85, 81, 84),  # A5 (lifting into the snowy mountain pass!)
    ]:
        m.note_sec(CH_FLUTE, p, t0, dur, v)

    # ------------------------------------------------------------------
    # SCENE 4 (14.0 - 17.8 s): ALPINE SNOW PASS (Bm -> Em9, crystalline & sweeping)
    # ------------------------------------------------------------------
    m.cc_ramp(CH_STRINGS, 11, 14.0, 17.5, 88, 102, 16)
    m.cc_ramp(CH_HALO, 11, 13.9, 15.5, 0, 82, 12)
    m.cc_ramp(CH_HALO, 11, 17.0, 18.2, 82, 0, 10)
    m.note_sec(CH_HALO, 71, 13.9, 4.1, 78)
    m.note_sec(CH_HALO, 78, 14.2, 3.8, 74)

    for p in (47, 54, 59, 66, 71):
        m.note_sec(CH_STRINGS, p, 14.00, 1.95, 92)
    m.note_sec(CH_BASS, 47, 14.00, 1.95, 84)
    m.note_sec(CH_CELLO, 54, 14.00, 1.95, 88)

    for p in (52, 55, 59, 66, 71):   # Em9 cold mountain majesty
        m.note_sec(CH_STRINGS, p, 15.92, 1.90, 96)
    m.note_sec(CH_BASS, 40, 15.92, 1.90, 88)
    m.note_sec(CH_CELLO, 52, 15.92, 1.90, 92)

    # Frosty Celesta snow-crystal sparkles
    for t0, p, v in [(14.35, 83, 72), (14.85, 86, 76), (15.40, 90, 74), (16.15, 88, 76), (16.80, 83, 72), (17.35, 78, 66)]:
        m.note_sec(CH_CELESTE, p, t0, 1.6, v)

    # ------------------------------------------------------------------
    # SCENE 5 (17.8 - 22.0 s): ACTIVE ERUPTING VOLCANO (Dm -> Bb -> Asus4 dramatic surge!)
    # ------------------------------------------------------------------
    m.cc_ramp(CH_STRINGS, 11, 17.8, 20.5, 100, 114, 14)
    m.cc_ramp(CH_BASS, 11, 17.8, 20.2, 92, 114, 14)
    m.cc_ramp(CH_HORNS, 11, 17.7, 19.6, 52, 112, 14)
    m.cc_ramp(CH_HORNS, 11, 21.1, 22.2, 112, 56, 10)

    volc_chords = [
        (17.80, 1.65, 38, [50, 57, 62, 65]),   # Dm (dark volcanic power)
        (19.42, 1.40, 46, [50, 53, 58, 65]),   # Bb (fiery caldera peak!)
        (20.80, 1.25, 45, [52, 57, 62, 64]),   # Asus4 (banking off the lava rim!)
    ]
    for t0, dur, bass_p, s_notes in volc_chords:
        m.note_sec(CH_BASS, bass_p, t0, dur, 104)
        m.note_sec(CH_CELLO, bass_p + 12, t0, dur, 98)
        for p in s_notes:
            m.note_sec(CH_STRINGS, p, t0, dur, 102)

    # Dramatic Volcano French Horns & Timpani accents
    for t0, dur, p, v in [
        (17.95, 1.40, 62, 96),   # D4
        (19.42, 1.30, 65, 108),  # F4 (eruption peak!)
        (20.78, 1.20, 64, 100),  # E4
    ]:
        m.note_sec(CH_HORNS, p, t0, dur, v)
        m.note_sec(CH_HORNS, p - 12, t0, dur, int(v * 0.80))

    m.note_sec(CH_TIMP, 38, 18.35, 1.2, 94)
    m.note_sec(CH_TIMP, 46, 19.52, 1.4, 108)
    m.note_sec(CH_BD, 36, 19.52, 1.6, 98)
    m.note_sec(CH_TIMP, 45, 20.68, 1.2, 96)

    # ------------------------------------------------------------------
    # SCENE 6 (22.0 - 27.4 s): EMERALD LAGOON RELEASE & CLOUD ASCENT
    # ------------------------------------------------------------------
    m.cc_ramp(CH_STRINGS, 11, 22.0, 26.6, 86, 104, 20)
    m.cc_ramp(CH_STRINGS, 11, 26.9, 27.50, 104, 20, 10)  # brief weightless breath before 27.8 s!
    m.cc_ramp(CH_CELLO, 11, 22.0, 26.6, 80, 92, 16)
    m.cc_ramp(CH_CELLO, 11, 26.9, 27.50, 92, 18, 10)
    m.cc_ramp(CH_BASS, 11, 22.0, 26.6, 78, 86, 14)
    m.cc_ramp(CH_BASS, 11, 26.9, 27.50, 86, 16, 10)
    m.cc_ramp(CH_HORNS, 11, 22.0, 23.0, 56, 0, 8)
    m.cc_ramp(CH_FLUTE, 11, 22.3, 23.6, 62, 102, 12)
    m.cc_ramp(CH_FLUTE, 11, 26.4, 27.3, 102, 0, 10)

    # Radiant major liberation (Gmaj9 -> D/F# -> Asus4 rising into clouds!)
    lagoon_chords = [
        (22.00, 1.90, 43, [55, 59, 62, 66, 69]),
        (23.88, 1.70, 42, [50, 57, 62, 66, 69]),
        (25.55, 1.90, 45, [57, 62, 64, 69, 74]),
    ]
    for t0, dur, bass_p, s_notes in lagoon_chords:
        m.note_sec(CH_BASS, bass_p, t0, dur, 84)
        m.note_sec(CH_CELLO, bass_p + 12, t0, dur, 86)
        for p in s_notes:
            m.note_sec(CH_STRINGS, p, t0, dur, 92)

    # Soaring Lagoon Flute & Harp ascending with the macaws
    for t0, dur, p, v in [
        (22.50, 1.15, 74, 88),   # D5
        (23.68, 0.90, 78, 92),   # F#5
        (24.60, 1.10, 81, 96),   # A5
        (25.72, 1.35, 86, 98),   # D6 (soaring above the waterfall lip!)
    ]:
        m.note_sec(CH_FLUTE, p, t0, dur, v)

    for idx, (t0, p) in enumerate([
        (22.35, 55), (22.70, 62), (23.05, 66), (23.40, 69),
        (24.05, 62), (24.40, 66), (24.75, 69), (25.10, 74),
        (25.50, 69), (25.85, 74), (26.20, 76), (26.55, 81),
    ]):
        m.note_sec(CH_HARP, p, t0, 2.3, 74 + idx * 2)

    # Rising cloud-break timpani swell (25.9 - 27.4 s)
    for k in range(9):
        tk = 25.95 + k * 0.16
        m.note_sec(CH_TIMP, 45, tk, 0.25, int(42 + k * 6.5))

    # ------------------------------------------------------------------
    # ACT IIIa (27.80 - 30.00 s): INTIMATE SMILING TURTLE PORTRAIT IN SPACE
    # Deep Interstellar pedal + Solar Wind + luminous strings framing the turtle hum!
    # ------------------------------------------------------------------
    m.note_sec(CH_BD, 36, 27.80, 2.2, 108)
    m.note_sec(CH_TIMP, 38, 27.80, 2.2, 96)

    m.cc_ramp(CH_SOLAR, 11, 27.5, 29.0, 0, 96, 14)
    m.cc_ramp(CH_SOLAR, 11, 33.5, 35.85, 96, 0, 20)
    m.note_sec(CH_SOLAR, 50, 27.5, 8.3, 86)
    m.note_sec(CH_SOLAR, 57, 27.7, 8.1, 78)

    m.cc_ramp(CH_HALO, 11, 27.7, 29.8, 0, 92, 14)
    m.cc_ramp(CH_HALO, 11, 33.5, 35.85, 92, 0, 20)
    m.note_sec(CH_HALO, 62, 27.7, 8.1, 80)
    m.note_sec(CH_HALO, 69, 28.0, 7.8, 74)
    m.note_sec(CH_HALO, 78, 30.05, 5.7, 70)

    m.cc_ramp(CH_BASS, 11, 27.75, 28.6, 24, 90, 10)
    m.cc_ramp(CH_ORGAN, 11, 27.75, 29.2, 20, 78, 12)
    m.cc_ramp(CH_STRINGS, 11, 27.80, 29.7, 56, 86, 14)
    m.cc_ramp(CH_CELLO, 11, 27.80, 29.7, 46, 80, 14)

    m.note_sec(CH_BASS, 38, 27.80, 2.22, 92)
    m.note_sec(CH_ORGAN, 38, 27.80, 2.22, 78)
    m.note_sec(CH_ORGAN, 50, 27.80, 2.22, 72)
    for p in (50, 57, 62, 69):
        m.note_sec(CH_STRINGS, p, 27.80, 2.24, 86)
    m.note_sec(CH_CELLO, 50, 27.80, 2.24, 80)

    # ------------------------------------------------------------------
    # ACT IIIb (30.00 - 36.00 s): GRAND COSMIC PULLBACK SYMPHONIC CLIMAX
    # ------------------------------------------------------------------
    m.note_sec(CH_BD, 36, 30.00, 2.4, 116)
    m.note_sec(CH_TIMP, 43, 30.00, 2.2, 104)
    m.note_sec(CH_TIMP, 38, 33.40, 2.4, 86)

    m.cc_ramp(CH_BASS, 11, 29.9, 30.8, 90, 112, 10)
    m.cc_ramp(CH_BASS, 11, 33.3, 35.85, 112, 0, 22)
    m.cc_ramp(CH_ORGAN, 11, 29.9, 31.2, 78, 104, 12)
    m.cc_ramp(CH_ORGAN, 11, 33.3, 35.85, 104, 0, 22)
    m.cc_ramp(CH_STRINGS, 11, 29.9, 31.0, 86, 122, 12)
    m.cc_ramp(CH_STRINGS, 11, 33.3, 35.85, 122, 0, 22)
    m.cc_ramp(CH_CELLO, 11, 29.9, 31.0, 80, 110, 12)
    m.cc_ramp(CH_CELLO, 11, 33.3, 35.85, 110, 0, 22)

    pullback_chords = [
        (30.00, 1.85, [43, 55], [55, 59, 62, 66, 69, 74]),   # Gmaj9 (full World Turtle reveal!)
        (31.82, 1.62, [45, 57], [57, 62, 64, 69, 73, 76]),   # Aadd4 -> A (soaring apex!)
        (33.42, 2.42, [38, 50], [50, 57, 62, 66, 69, 74]),   # Dmaj9 (luminous cosmic resolve!)
    ]
    for t0, dur, b_notes, s_notes in pullback_chords:
        for p in b_notes:
            m.note_sec(CH_BASS, p, t0, dur, 102)
            m.note_sec(CH_ORGAN, p, t0, dur, 84)
        for p in s_notes:
            m.note_sec(CH_STRINGS, p, t0, dur, 102)
        m.note_sec(CH_CELLO, s_notes[0], t0, dur, 96)
        m.note_sec(CH_CELLO, s_notes[1], t0, dur, 86)

    # Ethereal Concert Choir Bloom
    m.cc_ramp(CH_CHOIR, 11, 29.85, 31.0, 0, 112, 14)
    m.cc_ramp(CH_CHOIR, 11, 33.2, 35.75, 112, 0, 22)
    for t0, dur, notes in [
        (30.00, 1.85, [62, 66, 69, 74]),
        (31.82, 1.62, [64, 69, 73, 76]),
        (33.42, 2.35, [62, 66, 69, 74]),
    ]:
        for p in notes:
            m.note_sec(CH_CHOIR, p, t0, dur, 94)

    # Heroic Warm French Horn Rising-Fifth Reprise
    m.cc_ramp(CH_HORNS, 11, 29.3, 30.4, 42, 114, 12)
    m.cc_ramp(CH_HORNS, 11, 33.4, 35.55, 114, 0, 18)
    for t0, dur, p, v in [
        (29.45, 0.62, 62, 84),   # D4
        (30.02, 1.05, 69, 108),  # A4 (soaring rising fifth!)
        (31.02, 0.85, 71, 112),  # B4
        (31.85, 0.88, 73, 114),  # C#5
        (32.68, 0.78, 69, 104),  # A4
        (33.42, 2.12, 66, 94),   # F#4
    ]:
        m.note_sec(CH_HORNS, p, t0, dur, v)
        if t0 >= 30.0:
            m.note_sec(CH_HORNS, p - 12 if p >= 71 else p - 7, t0, dur, int(v * 0.70))

    # Sparkling Cosmic Harp Arpeggios & Celesta Starlight
    for t0, p in [
        (30.00, 55), (30.16, 62), (30.32, 66), (30.48, 69), (30.64, 74), (30.80, 78), (30.98, 81),
        (31.85, 57), (32.02, 64), (32.19, 69), (32.36, 73), (32.53, 76), (32.72, 81),
        (33.45, 50), (33.68, 57), (33.92, 62), (34.18, 66), (34.46, 69), (34.76, 74),
    ]:
        m.note_sec(CH_HARP, p, t0, 2.3, 88)

    for t0, p, v in [
        (28.45, 86, 68), (29.20, 81, 64),
        (30.45, 90, 76), (31.05, 86, 78), (31.55, 81, 72),
        (32.55, 88, 78), (33.10, 86, 74),
        (33.85, 81, 68), (34.35, 86, 62), (34.88, 90, 52),
    ]:
        m.note_sec(CH_CELESTE, p, t0, 1.9, v)

    m.save(midi_path)


# ---------------------------------------------------------------------------
# PART 3: Custom Procedural Spatial Foley (Refined & Balanced Under BGM)
# ---------------------------------------------------------------------------
def synthesize_procedural_foley(duration: float, samples: int) -> np.ndarray:
    """Spatial foley synced to the 36 s voyage — crisp detail without overpowering the score."""
    rng = np.random.default_rng(202612)
    t = np.arange(samples, dtype=np.float64) / SR
    bed = np.zeros((samples, 2), dtype=np.float64)

    p_l = pink_noise(samples, rng)
    p_r = pink_noise(samples, rng)
    b_l = brown_noise(samples, rng)
    b_r = brown_noise(samples, rng)
    w_l = rng.standard_normal(samples)
    w_r = rng.standard_normal(samples)

    # 1. Soft flight air-glide bed (0 - 27.3 s)
    air_env = window(t, -0.1, 27.45, 0.30, 1.0) * (0.78 + 0.22 * np.sin(0.65 * t + 0.3))
    bed[:, 0] += 0.045 * bandpass(p_l, 95.0, 620.0) * air_env
    bed[:, 1] += 0.045 * bandpass(p_r, 95.0, 620.0) * air_env

    # 2. Tropical jungle canopy, river & macaw wing-flaps (0.0 - 4.5 s)
    canopy_env = window(t, -0.1, 4.7, 0.20, 1.2)
    cicada_l = bandpass(w_l, 3800.0, 7800.0) * (0.75 + 0.25 * np.sin(2.0 * np.pi * 6.5 * t))
    cicada_r = bandpass(w_r, 3800.0, 7800.0) * (0.75 + 0.25 * np.sin(2.0 * np.pi * 7.2 * t + 1.1))
    river_gl_l = bandpass(p_l, 340.0, 2400.0) * (0.72 + 0.28 * np.sin(1.9 * t))
    river_gl_r = bandpass(p_r, 340.0, 2400.0) * (0.72 + 0.28 * np.cos(2.1 * t))
    bed[:, 0] += (0.024 * cicada_l + 0.052 * river_gl_l) * canopy_env
    bed[:, 1] += (0.024 * cicada_r + 0.052 * river_gl_r) * canopy_env

    for ft, fpan, fgain in [
        (0.24, -0.68, 0.85), (0.58, 0.62, 0.88), (1.14, -0.45, 0.78),
        (1.72, 0.55, 0.74), (2.38, -0.58, 0.70), (3.52, 0.42, 0.65),
        (23.95, 0.38, 0.85), (24.48, -0.32, 0.88), (25.08, 0.50, 0.86),
        (25.62, -0.44, 0.78), (26.18, 0.28, 0.68),
    ]:
        fn = int(0.38 * SR)
        tf = np.arange(fn, dtype=np.float64) / SR
        beats = (
            np.exp(-((tf - 0.06) / 0.026) ** 2)
            + 0.85 * np.exp(-((tf - 0.17) / 0.026) ** 2)
            + 0.65 * np.exp(-((tf - 0.28) / 0.030) ** 2)
        )
        wing_n = bandpass(pink_noise(fn, rng), 180.0, 1500.0) * beats
        wing_sub = bandpass(pink_noise(fn, rng), 55.0, 165.0) * beats
        add_panned(bed, ft, 0.14 * wing_n + 0.08 * wing_sub, fgain, fpan)

    # 3. Right-side jungle waterfall proximity roar (peak ~2.85 s)
    wf1_env = np.exp(-((t - 2.85) / 1.05) ** 2) * window(t, 0.6, 4.6, 0.8, 1.0)
    bed[:, 0] += (0.14 * bandpass(b_l, 55.0, 260.0) + 0.11 * bandpass(p_l, 290.0, 2200.0)) * wf1_env
    bed[:, 1] += (
        0.34 * bandpass(b_r, 55.0, 290.0)
        + 0.27 * bandpass(p_r, 290.0, 2500.0)
        + 0.13 * bandpass(w_r, 2600.0, 9500.0)
    ) * wf1_env

    # 4. Sandstone canyon wind & monumental arch fly-through (peak 7.70 s)
    canyon_env = window(t, 4.0, 8.6, 1.0, 1.0)
    bed[:, 0] += 0.095 * bandpass(p_l, 145.0, 700.0) * canyon_env
    bed[:, 1] += 0.095 * bandpass(p_r, 145.0, 700.0) * canyon_env

    for w_peak, w_dur, w_gain, w_p0, w_p1 in [
        (5.35, 1.5, 0.20, -0.50, 0.40),
        (6.45, 1.35, 0.24, 0.55, -0.40),
    ]:
        wn = int(w_dur * SR)
        tw = np.arange(wn, dtype=np.float64) / SR
        c = w_dur * 0.48
        wsig = bandpass(pink_noise(wn, rng), 130.0, 1500.0) * np.exp(-((tw - c) / (w_dur * 0.20)) ** 2)
        add_swept_pan(bed, w_peak - c, wsig, w_gain, w_p0, w_p1)

    arch_dur = 2.10
    na = int(arch_dur * SR)
    ta = np.arange(na, dtype=np.float64) / SR
    ac = 0.94
    rel = ta - ac
    arch_env = np.where(rel < 0.0, np.exp(-(rel ** 2) / (2.0 * 0.28 ** 2)), np.exp(-(rel ** 2) / (2.0 * 0.38 ** 2)))
    an = pink_noise(na, rng)
    arch_body = bandpass(an, 105.0, 900.0) * arch_env
    arch_whip = bandpass(an, 650.0, 3300.0) * np.exp(-(rel ** 2) / (2.0 * 0.12 ** 2))
    f_sub = 96.0 - 54.0 * smoothstep(ta, ac - 0.16, ac + 0.28)
    arch_sub = np.sin(2.0 * np.pi * np.cumsum(f_sub) / SR) * np.exp(-(rel ** 2) / (2.0 * 0.15 ** 2))
    arch_clip = 0.40 * arch_body + 0.28 * arch_whip + 0.24 * arch_sub
    add_panned(bed, 7.70 - ac, arch_clip, 1.0, -0.15)
    add_panned(bed, 7.70 - ac + 0.055, arch_clip, 0.55, 0.25)

    # 5. Golden autumn forest breeze & swirling leaf flutters (8.0 - 14.2 s)
    aut_env = window(t, 7.8, 14.3, 0.95, 1.15)
    bed[:, 0] += (0.075 * bandpass(p_l, 180.0, 1050.0) + 0.060 * bandpass(w_l, 1500.0, 6000.0)) * aut_env
    bed[:, 1] += (0.075 * bandpass(p_r, 180.0, 1050.0) + 0.060 * bandpass(w_r, 1500.0, 6000.0)) * aut_env

    for lt, lp0, lp1, lg in [
        (8.45, -0.78, 0.40, 0.20), (9.20, 0.82, -0.25, 0.22), (9.95, -0.65, 0.60, 0.19),
        (10.65, 0.75, -0.48, 0.22), (11.35, -0.84, 0.30, 0.21), (12.05, 0.68, -0.62, 0.23),
        (12.75, -0.58, 0.76, 0.22),
    ]:
        ln = int(0.66 * SR)
        tl = np.arange(ln, dtype=np.float64) / SR
        lenv = np.sin(np.pi * tl / 0.66) ** 1.5 * (0.62 + 0.38 * np.sin(2.0 * np.pi * 21.0 * tl))
        lsig = bandpass(rng.standard_normal(ln), 1700.0, 7200.0) * lenv
        add_swept_pan(bed, lt, lsig, lg, lp0, lp1)

    # 6. Alpine snow pass & blizzard gale (13.8 - 18.2 s)
    bliz_env = window(t, 13.7, 18.3, 1.25, 1.20)
    gust_l = 0.70 + 0.30 * np.sin(1.85 * t + 0.4) * np.cos(0.73 * t)
    gust_r = 0.70 + 0.30 * np.sin(2.05 * t + 2.1) * np.cos(0.68 * t)
    bed[:, 0] += (
        0.24 * bandpass(p_l, 85.0, 480.0) * gust_l
        + 0.11 * bandpass(w_l, 3200.0, 10800.0) * gust_l
        + 0.14 * bandpass(p_l, 610.0, 940.0, order=3) * (0.6 + 0.4 * np.sin(1.2 * t))
    ) * bliz_env
    bed[:, 1] += (
        0.24 * bandpass(p_r, 85.0, 480.0) * gust_r
        + 0.11 * bandpass(w_r, 3200.0, 10800.0) * gust_r
        + 0.14 * bandpass(p_r, 730.0, 1100.0, order=3) * (0.6 + 0.4 * np.cos(1.35 * t))
    ) * bliz_env

    bn = int(1.60 * SR)
    tb = np.arange(bn, dtype=np.float64) / SR
    add_swept_pan(bed, 13.65, bandpass(pink_noise(bn, rng), 260.0, 3800.0) * np.exp(-((tb - 0.72) / 0.32) ** 2), 0.28, -0.72, 0.68)

    # 7. Active erupting volcano: seismic rumble, fire roar & sizzling embers (17.2 - 22.1 s)
    volc_env = window(t, 17.2, 22.2, 1.30, 1.15)
    volc_peak = 0.55 + 0.60 * np.exp(-((t - 20.15) / 1.45) ** 2)
    bed[:, 0] += (0.26 * bandpass(b_l, 26.0, 118.0, order=3) + 0.15 * bandpass(p_l, 140.0, 1400.0)) * volc_env * volc_peak
    bed[:, 1] += (0.31 * bandpass(b_r, 26.0, 118.0, order=3) + 0.19 * bandpass(p_r, 140.0, 1400.0)) * volc_env * volc_peak

    for bt, bgain, bpan in [(18.35, 0.34, 0.15), (19.55, 0.48, 0.25), (20.65, 0.40, 0.45)]:
        en = int(2.1 * SR)
        te = np.arange(en, dtype=np.float64) / SR
        f_e = 29.0 + 44.0 * np.exp(-te * 4.5)
        sub_boom = np.sin(2.0 * np.pi * np.cumsum(f_e) / SR) * smoothstep(te, 0.0, 0.025) * np.exp(-te * 1.55)
        billow = bandpass(pink_noise(en, rng), 48.0, 540.0) * smoothstep(te, 0.0, 0.04) * np.exp(-te * 1.45)
        crack = bandpass(rng.standard_normal(en), 750.0, 4500.0) * smoothstep(te, 0.0, 0.007) * np.exp(-te * 7.2)
        add_panned(bed, bt, 0.52 * sub_boom + 0.44 * billow + 0.24 * crack, bgain, bpan)

    ct = 17.95
    while ct < 21.60:
        prox = float(np.exp(-((ct - 20.2) / 1.40) ** 2))
        cn = int(0.024 * SR)
        tc = np.arange(cn, dtype=np.float64) / SR
        pop = bandpass(rng.standard_normal(cn), 1600.0, 9000.0) * np.exp(-tc * rng.uniform(120.0, 290.0))
        add_panned(bed, ct, pop, (0.11 + 0.20 * prox) * rng.uniform(0.55, 1.25), rng.uniform(-0.1, 0.88))
        ct += rng.uniform(0.024, 0.082) / max(0.35, prox)

    dn = int(1.80 * SR)
    td = np.arange(dn, dtype=np.float64) / SR
    add_swept_pan(bed, 21.15, bandpass(pink_noise(dn, rng), 150.0, 2500.0) * np.exp(-((td - 0.85) / 0.36) ** 2), 0.30, 0.68, -0.58)

    # 8. Left-side coastal waterfall & turquoise lagoon (22.5 - 26.3 s)
    wf2_env = np.exp(-((t - 24.35) / 1.06) ** 2) * window(t, 22.2, 26.3, 0.85, 1.0)
    bed[:, 0] += (
        0.34 * bandpass(b_l, 55.0, 290.0)
        + 0.27 * bandpass(p_l, 290.0, 2500.0)
        + 0.13 * bandpass(w_l, 2600.0, 9500.0)
    ) * wf2_env
    bed[:, 1] += (0.14 * bandpass(b_r, 55.0, 260.0) + 0.10 * bandpass(p_r, 290.0, 2200.0)) * wf2_env

    # 9. Stratospheric cloud-break riser (peaks at 27.45 s)
    rn = int(2.6 * SR)
    tr = np.arange(rn, dtype=np.float64) / SR
    r_peak = 1.95
    renv = np.where(tr < r_peak, smoothstep(tr, 0.0, r_peak) ** 1.85, np.exp(-(tr - r_peak) * 6.5))
    rise_air = bandpass(pink_noise(rn, rng), 240.0, 3400.0) * renv
    f_rise = 36.0 + 44.0 * smoothstep(tr, 0.2, r_peak)
    rise_sub = np.sin(2.0 * np.pi * np.cumsum(f_rise) / SR) * renv
    add_panned(bed, 27.45 - r_peak, 0.28 * rise_air + 0.20 * rise_sub, 1.0, -0.20)
    add_panned(bed, 27.45 - r_peak + 0.03, 0.26 * rise_air + 0.18 * rise_sub, 1.0, 0.20)

    # 10. Colossal gentle World Turtle greeting hum (28.05 - 30.35 s)
    wn = int(2.45 * SR)
    tw = np.arange(wn, dtype=np.float64) / SR
    w_env = smoothstep(tw, 0.0, 0.40) * (1.0 - smoothstep(tw, 1.65, 2.45))
    f_whale = (
        110.0
        + 36.83 * smoothstep(tw, 0.12, 0.95)
        - 23.36 * smoothstep(tw, 1.15, 2.15)
        + 1.8 * np.sin(2.0 * np.pi * 2.9 * tw) * smoothstep(tw, 0.25, 1.1)
    )
    ph = 2.0 * np.pi * np.cumsum(f_whale) / SR
    whale = (
        0.56 * np.sin(ph)
        + 0.34 * np.sin(2.0 * ph + 0.25) * (0.65 + 0.35 * smoothstep(tw, 0.25, 1.0))
        + 0.16 * np.sin(3.0 * ph + 0.55) * np.exp(-tw * 0.55)
        + 0.05 * bandpass(pink_noise(wn, rng), 280.0, 960.0)
    ) * w_env
    whale = lowpass(whale, 920.0, order=2)
    add_panned(bed, 28.05, whale, 0.46, -0.09)
    add_panned(bed, 28.10, whale, 0.44, 0.11)

    # 11. Deep space sub-gravity drone (27.75 - 36.0 s)
    space_env = window(t, 27.65, duration, 1.1, 2.2)
    space_sub = (
        0.65 * np.sin(2.0 * np.pi * 36.708 * t)
        + 0.28 * np.sin(2.0 * np.pi * 55.0 * t + 0.4)
        + 0.15 * np.sin(2.0 * np.pi * 73.416 * t + 1.1) * (0.7 + 0.3 * np.sin(0.55 * t))
    )
    bed[:, 0] += 0.16 * space_sub * space_env
    bed[:, 1] += 0.16 * space_sub * space_env

    bed *= (smoothstep(t, 0.0, 0.15) * smoothstep(duration - t, 0.0, 0.85))[:, None]
    return bed


# ---------------------------------------------------------------------------
# PART 4: True-Stereo Concert-Hall Convolution Reverb, EQ & Cinema Mastering
# ---------------------------------------------------------------------------
def make_hall_ir(rt60: float = 2.6, predelay_ms: float = 26.0, seed: int = 8162) -> tuple[np.ndarray, np.ndarray]:
    rng = np.random.default_rng(seed)
    ir_len = int(SR * (rt60 + 0.4))
    t = np.arange(ir_len, dtype=np.float64) / SR
    pre = int(SR * predelay_ms / 1000.0)
    irs = []
    for ch in range(2):
        noise = rng.standard_normal(ir_len)
        er = np.zeros(ir_len, dtype=np.float64)
        for tap_s, amp in [
            (0.012 + ch * 0.0021, 0.40),
            (0.021 - ch * 0.0018, 0.32),
            (0.033 + ch * 0.0027, 0.25),
            (0.049 - ch * 0.0022, 0.19),
        ]:
            idx = int(tap_s * SR)
            if idx < ir_len:
                er[idx] += amp * (1.0 if ch == 0 else -1.0 if tap_s > 0.03 else 1.0)
        tail_lo = lowpass(noise, 1500.0, order=2) * np.exp(-6.91 * t / rt60)
        tail_hi = bandpass(noise, 1300.0, 6800.0, order=2) * np.exp(-6.91 * t / (rt60 * 0.48))
        diffuse = np.zeros(ir_len, dtype=np.float64)
        body = (0.74 * tail_lo + 0.32 * tail_hi) * smoothstep(t, 0.0, 0.04)
        diffuse[pre:] = body[: ir_len - pre]
        ir = highpass(0.24 * er + diffuse, 85.0, order=2)
        ir /= np.sqrt(np.sum(ir * ir)) + 1e-12
        irs.append(ir)
    return irs[0], irs[1]


def apply_stereo_reverb(stereo: np.ndarray, wet: float = 0.34, rt60: float = 2.6) -> np.ndarray:
    ir_l, ir_r = make_hall_ir(rt60=rt60)
    mono = 0.5 * (stereo[:, 0] + stereo[:, 1])
    w_l = signal.fftconvolve(0.74 * stereo[:, 0] + 0.26 * mono, ir_l, mode="full")[: len(stereo)]
    w_r = signal.fftconvolve(0.74 * stereo[:, 1] + 0.26 * mono, ir_r, mode="full")[: len(stereo)]
    out = np.empty_like(stereo)
    out[:, 0] = (1.0 - 0.16 * wet) * stereo[:, 0] + wet * w_l
    out[:, 1] = (1.0 - 0.16 * wet) * stereo[:, 1] + wet * w_r
    return out


def eq_polish(audio: np.ndarray, lo_boost: float = 0.18, hi_boost: float = 0.18) -> np.ndarray:
    out = np.empty_like(audio)
    for ch in range(2):
        x = highpass(audio[:, ch], 26.0, order=2)
        lo = lowpass(x, 115.0, order=2)
        hi = highpass(x, 6200.0, order=2)
        out[:, ch] = x + lo_boost * lo + hi_boost * hi
    return out


def soft_master(stereo: np.ndarray, target_rms_db: float = -14.8, ceiling_db: float = -1.0) -> np.ndarray:
    out = stereo.copy()
    out -= np.mean(out, axis=0, keepdims=True)
    rms = math.sqrt(float(np.mean(out * out)) + 1e-12)
    out *= (10.0 ** (target_rms_db / 20.0)) / rms

    ceiling = 10.0 ** (ceiling_db / 20.0)
    peak_env = np.max(np.abs(out), axis=1)
    win = int(0.006 * SR)
    k = np.hanning(win)
    k /= np.sum(k)
    smooth_env = np.maximum(peak_env, signal.fftconvolve(peak_env, k, mode="same") * 1.15)
    thresh = ceiling * 0.78
    gain = np.ones_like(smooth_env)
    over = smooth_env > thresh
    excess = (smooth_env[over] - thresh) / (ceiling - thresh)
    compressed = thresh + (ceiling - thresh) * np.tanh(excess)
    gain[over] = compressed / (smooth_env[over] + 1e-12)
    out *= gain[:, None]
    return np.clip(out, -ceiling, ceiling)


# ---------------------------------------------------------------------------
# Main Composition Pipeline
# ---------------------------------------------------------------------------
def compose(destination: Path, duration: float = 36.0) -> Path:
    destination = Path(destination)
    destination.mkdir(parents=True, exist_ok=True)
    samples = int(round(SR * duration))
    t = np.arange(samples, dtype=np.float64) / SR

    with tempfile.TemporaryDirectory(prefix="world_turtle_audio_") as tmp:
        tmp_dir = Path(tmp)
        sfx_mid = tmp_dir / "nature_sfx.mid"
        sfx_wav = tmp_dir / "nature_sfx.wav"
        bgm_mid = tmp_dir / "cosmic_score.mid"
        bgm_wav = tmp_dir / "cosmic_score.wav"

        build_nature_sfx_midi(sfx_mid, duration)
        build_orchestral_score_midi(bgm_mid, duration)

        sfx_sf = render_midi_fluidsynth(sfx_mid, sfx_wav, samples, gain=0.80)
        bgm_dry = render_midi_fluidsynth(bgm_mid, bgm_wav, samples, gain=0.82)

    sfx_wet = apply_stereo_reverb(sfx_sf, wet=0.16, rt60=1.25)

    bgm_wet = apply_stereo_reverb(bgm_dry, wet=0.38, rt60=2.80)
    bgm_wet = eq_polish(bgm_wet, lo_boost=0.22, hi_boost=0.20)

    foley = synthesize_procedural_foley(duration, samples)
    foley_wet = apply_stereo_reverb(foley, wet=0.14, rt60=1.35)

    # Music-forward cinema balance:
    # - First half (0 - 26.5 s): softer, cleaner ambient SFX so the orchestral score leads clearly!
    # - Cosmic reveal (27.5 - 36 s): full orchestral bloom + clearly audible warm turtle hum.
    sfx_curve = 0.60 + 0.36 * smoothstep(t, 26.8, 28.2)
    mix = (0.64 * sfx_wet + foley_wet * sfx_curve[:, None]) + 1.24 * bgm_wet

    master_env = smoothstep(t, 0.0, 0.14) * smoothstep(duration - t, 0.0, 1.80)
    mix *= master_env[:, None]
    mix = soft_master(mix, target_rms_db=-14.8, ceiling_db=-1.0)

    out_path = destination / "score.wav"
    pcm = np.clip(np.round(mix * 32767.0), -32768, 32767).astype("<i2")
    with wave.open(str(out_path), "wb") as out:
        out.setparams((2, 2, SR, 0, "NONE", "not compressed"))
        out.writeframes(pcm.tobytes())
    return out_path


if __name__ == "__main__":
    compose(Path(sys.argv[1]), float(sys.argv[2]))
