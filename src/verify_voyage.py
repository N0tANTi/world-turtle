"""Check the encoded 36-second master, including motion across the old edits."""
import argparse
from fractions import Fraction
import json
import os
from pathlib import Path
import shutil
import subprocess

import numpy as np


def frame_changes(movie, ffmpeg):
    width, height = 160, 90
    size = width * height * 3
    cmd = [ffmpeg, '-v', 'error', '-xerror', '-i', str(movie), '-map', '0:v:0',
           '-vf', f'scale={width}:{height}:flags=area', '-fps_mode', 'passthrough',
           '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1',
           '-map', '0:a:0', '-f', 'null', os.devnull]
    changes = [0.]
    previous = None
    with subprocess.Popen(cmd, stdout=subprocess.PIPE) as decoder:
        while data := decoder.stdout.read(size):
            if len(data) != size:
                raise ValueError('Truncated RGB frame')
            frame = np.frombuffer(data, np.uint8).astype(np.int16)
            if previous is not None:
                changes.append(float(np.abs(frame - previous).mean()))
            previous = frame
        if decoder.wait() or previous is None:
            raise RuntimeError(f'Failed to decode {movie}')
    return np.array(changes)


def verify(movie, previous=None):
    ffmpeg = os.environ.get('FFMPEG_PATH') or shutil.which('ffmpeg')
    if not ffmpeg:
        raise RuntimeError('FFmpeg is required')
    ffprobe = os.environ.get('FFPROBE_PATH') or str(Path(ffmpeg).with_stem('ffprobe'))
    metadata = json.loads(subprocess.check_output([ffprobe, '-v', 'error', '-show_streams',
                                                   '-of', 'json', str(movie)]))
    video, audio = (next(s for s in metadata['streams'] if s['codec_type'] == k)
                    for k in ('video', 'audio'))
    if ((video['width'], video['height'], video['codec_name']) != (1920, 1080, 'h264')
            or Fraction(video['avg_frame_rate']) != 60 or audio['channels'] != 2
            or int(audio['sample_rate']) != 48000 or audio['codec_name'] != 'aac'
            or any(Fraction(s['duration']) != 36 for s in (video, audio))):
        raise ValueError('Unexpected stream format or duration')
    # Packet order follows B-frame decoding. Presentation order is measured in integer ticks.
    packets = json.loads(subprocess.check_output([ffprobe, '-v', 'error', '-select_streams', 'v:0',
                        '-show_entries', 'packet=pts', '-of', 'json', str(movie)]))['packets']
    pts = np.sort([int(packet['pts']) for packet in packets])
    step = Fraction(1, 60) / Fraction(video['time_base'])
    if step.denominator != 1 or len(pts) != 2160 or pts[0] != 0 or not np.all(np.diff(pts) == int(step)):
        raise ValueError('Unexpected video presentation timestamps')
    changes = frame_changes(movie, ffmpeg)
    if len(changes) != 2160 or np.any(changes[1:] == 0):
        raise ValueError('Missing or duplicate picture')
    print('2160 pictures at 1/60 s, 1080p, stereo AAC, 36 s. Full A/V decode passed.')
    for name, data in [('current', changes)] + ([('previous', frame_changes(previous, ffmpeg))] if previous else []):
        snow = data[12*60:round(19.5*60)]
        print(f'{name}: consecutive RGB differences (0-255) at 5.25, 24.25 and 29.05 s:',
              ', '.join(f'{data[round(t*60)]:.2f}' for t in [5.25, 24.25, 29.05]))
        print(f'  12-19.5 s: p95 {np.percentile(snow,95):.2f}, peak {max(snow):.2f};',
              f'full-film peak {max(data):.2f} at {np.argmax(data)/60:.3f} s')
        reveal_start = 24 * 60
        reveal = data[reveal_start:round(29.5 * 60)]
        print(f'  24-29.5 s estuary to portrait: p95 {np.percentile(reveal,95):.2f},',
              f'peak {reveal.max():.2f} at {(reveal_start + reveal.argmax()) / 60:.3f} s')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('movie', type=Path)
    parser.add_argument('--previous', type=Path)
    args = parser.parse_args()
    verify(args.movie, args.previous)
