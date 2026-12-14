"""Ten-second original stereo cue, generated at the same clock as the camera."""
import sys
import wave
from pathlib import Path

import numpy as np


def write_score(destination):
    sr = 48000
    t = np.arange(sr * 10) / sr
    signal = np.zeros((len(t), 2), dtype=float)
    rng = np.random.default_rng(7021)

    def pan(sound, position):
        signal[:, 0] += sound * np.sqrt((1 - position) * .5)
        signal[:, 1] += sound * np.sqrt((1 + position) * .5)

    def bell(start, hz, decay, gain, position):
        dt = np.maximum(t - start, 0)
        env = (1 - np.exp(-dt * 32)) * np.exp(-dt / decay)
        voice = sum(np.sin(2*np.pi*hz*ratio*dt)*weight*np.exp(-dt*loss)
                    for ratio, weight, loss in [(1, 1, .1), (2.003, .33, .6), (3.01, .13, .9), (4.21, .075, 2.5)])
        pan(voice * env * gain, position)

    for start, hz, side in [(0, 196, -.3), (.45, 293.66, .25), (1.32, 392, -.38),
                            (2.12, 329.63, .3), (3.08, 246.94, -.24), (4.16, 220, .35),
                            (5.54, 392, -.32), (6.15, 493.88, .22), (7.12, 587.33, -.17),
                            (7.83, 739.99, .35), (8.59, 587.33, -.38)]:
        bell(start, hz, 1.55 if start < 5 else 2.15, .085, side)
    for hz, side in [(73.416, -.17), (110, .24), (146.83, -.32), (185, .31)]:
        swell = (.28 + .7/(1+np.exp(-(t-6.6)*1.7))) * np.minimum(t/.8, 1)
        phase = 2*np.pi*hz*t + .13*np.sin(t*.94+side)
        pan((np.sin(phase)+.20*np.sin(2.003*phase)+.09*np.sin(3.006*phase))*swell*.074, side)
    for side in [-.75, .72]:
        noise = rng.normal(size=len(t))
        wash = np.convolve(noise, np.ones(27)/27, mode='same')
        wash += np.convolve(noise, np.ones(113)/113, mode='same')*1.2
        pan(wash*(.06 + .23*np.exp(-((t-3.9)/1.36)**2))*np.minimum(t/.45, 1), side)
    for start, hz, side in [(.26, 1890,-.63), (.64,2450,.35),(1.77,1810,.52),(2.49,2120,-.45)]:
        dt = np.maximum(t-start, 0)
        chirp = np.sin(2*np.pi*(hz*dt+900*dt*dt)+3*np.sin(dt*33))
        pan(chirp*np.exp(-dt*14)*np.minimum(dt*70,1)*.033, side)
    signal *= np.clip((10-t)/.48, 0, 1)[:, None]
    pcm = np.int16(np.clip(signal*.76/max(np.max(abs(signal)), .001), -1, 1)*32767)
    with wave.open(str(destination / 'score.wav'), 'wb') as wav:
        wav.setparams((2, 2, sr, 0, 'NONE', 'not compressed'))
        wav.writeframes(pcm.astype('<i2').tobytes())


if __name__ == '__main__':
    write_score(Path(sys.argv[1]))
