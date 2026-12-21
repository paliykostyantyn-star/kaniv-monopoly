import sys, glob, os
from playwright.sync_api import sync_playwright
from PIL import Image
src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    pg = b.new_page(viewport={'width': 360, 'height': 360})
    for f in sorted(glob.glob(f'{src}/*.svg')):
        n = os.path.basename(f)[:-4]
        pg.set_content(f'<body style="margin:0;background:transparent">{open(f).read()}</body>')
        pg.screenshot(path=f'/tmp/{n}.png', omit_background=True)
        Image.open(f'/tmp/{n}.png').resize((256,256), Image.LANCZOS).save(f'{out}/{n}.webp', 'WEBP', quality=80)
    b.close()
# контактний аркуш
files = sorted(glob.glob(f'{out}/*.webp'))
cols = 6; sz = 200
rows = (len(files) + cols - 1) // cols
sheet = Image.new('RGB', (cols * sz, rows * sz), 'white')
from PIL import ImageDraw
d = ImageDraw.Draw(sheet)
for i, f in enumerate(files):
    im = Image.open(f).convert('RGBA').resize((sz - 16, sz - 16))
    x, y = (i % cols) * sz, (i // cols) * sz
    sheet.paste(im, (x + 8, y + 8), im)
    d.text((x + 6, y + 4), os.path.basename(f)[:-5], fill='red')
sheet.save('/home/claude/shots/art_sheet.png')
print(len(files), 'webp', sum(os.path.getsize(f) for f in files) // 1024, 'КБ')
