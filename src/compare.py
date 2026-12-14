"""Build a local shot comparison from the reference, first cut and current master."""
import argparse
import io
from pathlib import Path
import subprocess
import tempfile

from PIL import Image, ImageDraw, ImageFont


def grab(movie, seconds):
    command = ['ffmpeg', '-v', 'error', '-ss', str(seconds), '-i', str(movie),
               '-frames:v', '1', '-vf', 'scale=640:360:flags=lanczos',
               '-f', 'image2pipe', '-vcodec', 'png', 'pipe:1']
    return Image.open(io.BytesIO(subprocess.check_output(command))).convert('RGB')


def compare(reference, first, current, destination, font_path, voyage=False):
    destination.mkdir(parents=True, exist_ok=True)
    title = ImageFont.truetype(font_path, 26)
    caption = ImageFont.truetype(font_path, 20)
    rows = [
        ('飞越河谷', 3.10, 1.25), ('龟眼近景', 29.90, 5.80), ('龟背全景', 34.10, 9.80)
    ]
    titles = ['第一版', '精修版']
    if voyage:
        titles = ['上一版 · 林光照水', '新版 · 山河入怀']
        rows = [('砂岩拱门', 8.30, 6.48), ('风过雪口', 17.20, 16.64), ('火山口', 20.55, 19.70),
                ('河口泉瀑', 24.20, 24.70), ('眼神光', 29.90, 28.85), ('山河初现', 32.95, 32.20),
                ('山腰流云与悬瀑', 34.10, 34.20), ('星河全景', 35.40, 35.95)]
    sheet = Image.new('RGB', (1920, 45 + len(rows) * 396), '#111920')
    draw = ImageDraw.Draw(sheet)
    for column, heading in enumerate(['参考片', *titles]):
        draw.text((column * 640 + 14, 4), heading, font=title, fill='#f5f4eb')
    for row, (name, ref_time, sample_time) in enumerate(rows):
        y = 45 + row * 396
        for col, (movie, time) in enumerate([(reference, ref_time), (first, sample_time), (current, sample_time)]):
            sheet.paste(grab(movie, time), (col * 640, y))
            draw.text((col * 640 + 14, y + 362), f'{name}   {time:.2f} 秒', font=caption, fill='#cdd5d5')
    sheet.save(destination / 'three-way.jpg', quality=93, subsampling=0)
    with tempfile.TemporaryDirectory() as temporary:
        strip = Image.new('RGB', (1920, 48), '#111920')
        labels = ImageDraw.Draw(strip)
        for i, text in enumerate(titles):
            labels.text((i * 960 + 15, 3), text, font=title, fill='#f5f4eb')
        strip_path = Path(temporary) / 'labels.png'
        strip.save(strip_path)
        filters = ('[0:v]scale=960:540:flags=lanczos,setsar=1[left];'
                   '[1:v]scale=960:540:flags=lanczos,setsar=1[right];'
                   '[left][right]hstack=inputs=2[pair];[2:v][pair]vstack=inputs=2:shortest=1[out]')
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(first), '-i', str(current),
                        '-loop', '1', '-framerate', '60', '-i', str(strip_path),
                        '-filter_complex', filters, '-map', '[out]', '-map', '1:a:0',
                        '-c:v', 'libx264', '-crf', '18', '-preset', 'fast', '-pix_fmt', 'yuv420p',
                        '-c:a', 'copy', '-movflags', '+faststart', '-t', '36' if voyage else '10',
                        str(destination / ('voyage-comparison.mp4' if voyage else 'first-vs-refined.mp4'))], check=True)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('reference', type=Path)
    parser.add_argument('first', type=Path)
    parser.add_argument('current', type=Path)
    parser.add_argument('destination', type=Path)
    parser.add_argument('--font', default='msyh.ttc')
    parser.add_argument('--voyage', action='store_true')
    args = parser.parse_args()
    compare(args.reference, args.first, args.current, args.destination, args.font, args.voyage)
