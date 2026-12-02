from PIL import Image, ImageDraw

def make(s):
    img = Image.new("RGBA", (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)
    blue = (37, 99, 235, 255)
    r = max(2, int(s * 14 / 64))
    d.rounded_rectangle([0, 0, s - 1, s - 1], radius=r, fill=blue)
    w = max(1, int(s * 4 / 64))
    pad = int(s * 18 / 64)
    c = int(s * 46 / 64)
    white = (255, 255, 255, 255)
    y1 = int(s * 24 / 64)
    d.line([pad, y1, c, y1], fill=(255, 255, 255, 90), width=w)
    L = max(2, int(s * 7 / 64))
    corners = [
        (pad, int(s * 18 / 64), 1, 1),
        (c, int(s * 18 / 64), -1, 1),
        (pad, int(s * 46 / 64), 1, -1),
        (c, int(s * 46 / 64), -1, -1),
    ]
    for (x, y, dx, dy) in corners:
        d.line([x, y, x + dx * L, y], fill=white, width=w)
        d.line([x, y, x, y + dy * L], fill=white, width=w)
    d.line([s // 2, int(s * 27 / 64), s // 2, int(s * 37 / 64)], fill=white, width=w)
    return img

imgs = [make(s) for s in (16, 32, 48)]
imgs[2].save(
    "public/favicon.ico",
    format="ICO",
    append_images=[imgs[1], imgs[0]],
    sizes=[(48, 48), (32, 32), (16, 16)],
)
print("ok")
