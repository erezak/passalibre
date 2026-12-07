"""Draw original book covers for the Passalibre screenshot catalog."""

from html import escape
import math
import random
import sys
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZIP_STORED, ZipFile

from PIL import Image, ImageDraw, ImageFont

WIDTH, HEIGHT = 360, 540
FONTS = Path("/usr/share/fonts/truetype/dejavu")
BOOKS = [
    ("A Map of Rain", "Lena Vale", "A MAP OF|RAIN", "weather", "#243750", "#a9cddd", "#d88865"),
    ("After the Tide", "Iona Bell", "AFTER|THE TIDE", "water", "#163f43", "#e4d6a9", "#73b4a6"),
    ("Brass & Bloom", "Ada Grove", "BRASS &|BLOOM", "garden", "#803d4a", "#f6dfb2", "#d99b54"),
    ("Field Notes", "Mara Finch", "FIELD|NOTES", "field", "#eee0bd", "#303b27", "#889653"),
    ("Glass Orchard", "Mira Rowan", "GLASS|ORCHARD", "garden", "#31475c", "#eddbba", "#79a28e"),
    ("Harbor Almanac", "Iona Bell", "HARBOR|ALMANAC", "water", "#eed8a7", "#253d57", "#427f91"),
    ("Low Winter Sun", "Lena Vale", "LOW WINTER|SUN", "hills", "#6d3d36", "#ffe1a1", "#e6854a"),
    ("Night Signals", "Soren Pike", "NIGHT|SIGNALS", "weather", "#202747", "#e5d8c8", "#9e93cb"),
    ("Paper Lanterns", "Mira Rowan", "PAPER|LANTERNS", "lanterns", "#722f33", "#f6d9a0", "#e08a59"),
    ("Salt & Stone", "Soren Pike", "SALT &|STONE", "hills", "#42574e", "#f1e2bb", "#a8b8a0"),
    ("The Orchard Key", "Ada Grove", "THE ORCHARD|KEY", "door", "#204638", "#ede1b9", "#b8b065"),
    ("Wild Marigold", "Mara Finch", "WILD|MARIGOLD", "field", "#efb650", "#492d28", "#a9483c"),
]


def blend(first, second, ratio):
    triplets = [tuple(bytes.fromhex(color[1:])) if isinstance(color, str) else color for color in (first, second)]
    return tuple(round(a + (b - a) * ratio) for a, b in zip(*triplets))


def cover(book, index):
    title, author, display, motif, background, ink, accent = book
    rng = random.Random(index)
    shade = blend(background, ink, 0.22)
    mid = blend(background, accent, 0.52)
    image = Image.new("RGB", (WIDTH, HEIGHT), background)
    drawing = ImageDraw.Draw(image)
    for y in range(HEIGHT):
        drawing.line((0, y, WIDTH, y), fill=blend(background, accent, 0.15 * y / HEIGHT))
    for _ in range(2600):
        x, y = rng.randrange(WIDTH), rng.randrange(HEIGHT)
        drawing.point((x, y), fill=blend(background, ink, rng.uniform(0.09, 0.22)))
    drawing.rectangle((15, 15, 344, 524), outline=shade)
    drawing.line((24, 15, 24, 524), fill=shade)
    drawing.line((44, 457, 316, 457), fill=shade)
    if motif == "water":
        drawing.ellipse((167, 204, 253, 290), fill=accent)
        for row in range(11):
            y = 290 + row * 14
            drawing.line([(x, y + 9 * math.sin(x / 34 + row * 0.55)) for x in range(34, 327)],
                         fill=ink if row % 3 == 0 else mid, width=2)
    elif motif == "hills":
        drawing.ellipse((132, 208, 228, 304), fill=accent)
        for layer in range(4):
            ridge = [(x, 310 + layer * 24 + 18 * math.sin(x / (25 + 8 * layer) + index + layer))
                     for x in range(32, 330, 2)]
            drawing.polygon(ridge + [(328, 439), (32, 439)], fill=blend(accent, background, 0.30 + layer * 0.17))
            drawing.line(ridge, fill=shade, width=2)
    elif motif == "weather":
        for radius in (28, 58, 89, 118):
            drawing.ellipse((180 - radius, 326 - radius, 180 + radius, 326 + radius), outline=mid, width=2)
        for _ in range(38):
            x, y = rng.randrange(45, 311), rng.randrange(212, 428)
            drawing.line((x, y, x - 7, y + 12), fill=shade, width=2)
        drawing.ellipse((149, 295, 211, 357), fill=accent)
        drawing.line((180, 224, 180, 429), fill=accent)
        drawing.line((76, 326, 284, 326), fill=accent)
    elif motif in {"garden", "field"}:
        for flower in range(6):
            x, y = 62 + flower * 46, rng.randrange(234, 354)
            drawing.line((180, 429, x, y), fill=mid, width=3)
            for petal in range(5):
                angle = petal * math.tau / 5
                cx, cy = x + 12 * math.cos(angle), y + 12 * math.sin(angle)
                drawing.ellipse((cx - 8, cy - 8, cx + 8, cy + 8), fill=accent if flower % 2 else mid)
            drawing.ellipse((x - 4, y - 4, x + 4, y + 4), fill=ink)
    elif motif == "lanterns":
        for x, y in ((95, 271), (177, 222), (259, 294)):
            drawing.line((x, 202, x, y + 90), fill=shade, width=2)
            for offset in (14, 8, 0):
                drawing.rounded_rectangle((x - 27 - offset, y - offset, x + 27 + offset, y + 61 + offset),
                                          radius=22, fill=blend(accent, background, offset / 28), outline=shade)
            drawing.line((x - 10, y + 30, x + 10, y + 30), fill=ink, width=2)
    else:
        for step, color in enumerate((shade, accent, mid, background)):
            inset = step * 13
            drawing.rounded_rectangle((82 + inset, 204 + inset, 278 - inset, 433), radius=85 - inset, fill=color)
        drawing.ellipse((211, 335, 220, 344), fill=ink)
        drawing.line((54, 433, 306, 433), fill=accent, width=2)

    lines = display.split("|")
    size = 43
    while True:
        headline = ImageFont.truetype(str(FONTS / "DejaVuSerif-Bold.ttf"), size)
        if max(drawing.textlength(line, font=headline) for line in lines) <= 272:
            break
        size -= 1
    for row, line in enumerate(lines):
        drawing.text((180, 64 + row * 52), line, font=headline, fill=ink, anchor="mt")
    byline = ImageFont.truetype(str(FONTS / "DejaVuSans.ttf"), 23)
    drawing.text((180, 478), author.upper(), font=byline, fill=ink, anchor="mt")
    return title, author, image


PASSAGES = (
    "The orchard had been quiet since the last frost. At first light, Nell found a small brass key resting "
    "on the gatepost, its teeth packed with soil. The gate itself had never had a lock.",
    "She walked the north row, where grass had grown over the path to the old pump. Every tree had a label "
    "from the year her grandmother planted it. Nell stopped at the smallest pear tree and rubbed the dirt "
    "from a label she had passed a hundred times. A number had been scratched on the back.",
    "At noon she took the key to the house and set it on the kitchen sill. From there she could see the "
    "orchard, the pump, and the low stone shed. The shed cast a long shadow across the grass. She had "
    "always thought it was full of empty crates.",
    "The next morning she brought a lantern. Behind the crates was a wooden drawer, the width of a ledger "
    "and shallow as a tray. The brass key turned on the first try. Inside lay a map of the orchard with "
    "a date beside each tree.",
)

CONTAINER = """<?xml version="1.0"?>
<container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container">
  <rootfiles><rootfile full-path="book.opf" media-type="application/oebps-package+xml"/></rootfiles>
</container>"""
XHTML = '<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops">'


def write_epub(file, image, index, title, author):
    from io import BytesIO

    picture = BytesIO()
    image.save(picture, format="PNG", optimize=True)
    detail = BytesIO()
    image.crop((0, image.height // 3, image.width, image.height * 2 // 3)).save(detail, format="PNG", optimize=True)
    headings = ("The brass key", "The old pump", "A map of the orchard") if title == "The Orchard Key" else (title,)
    names = [f"section-{i}.xhtml" for i in range(len(headings))]
    manifest = "".join(f'<item id="s{i}" href="{name}" media-type="application/xhtml+xml"/>'
                       for i, name in enumerate(names))
    spine = "".join(f'<itemref idref="s{i}"/>' for i in range(len(names)))
    description = PASSAGES[0] if len(headings) > 1 else f"A short story by {author}."
    opf = f"""<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
    <metadata xmlns:dc="http://purl.org/dc/elements/1.1/">
      <dc:identifier id="id">urn:passalibre:screenshot-demo:{index}</dc:identifier>
      <dc:title>{escape(title)}</dc:title><dc:creator>{escape(author)}</dc:creator>
      <dc:language>en</dc:language><dc:publisher>Juniper House</dc:publisher><dc:date>2026</dc:date>
      <dc:subject>Fiction</dc:subject><dc:subject>Nature</dc:subject>
      <dc:description>{escape(description)}</dc:description>
      <meta property="dcterms:modified">2026-11-30T00:00:00Z</meta>
    </metadata>
    <manifest>
      <item id="art" href="cover.png" media-type="image/png" properties="cover-image"/>
      <item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>
      <item id="chapter-style" href="chapter.css" media-type="text/css"/>
      <item id="detail" href="illustration.png" media-type="image/png"/>
      {manifest}
    </manifest>
    <spine>{spine}</spine>
    </package>"""
    links = "".join(f'<li><a href="{name}">{escape(heading)}</a></li>' for name, heading in zip(names, headings))
    with ZipFile(file, "w", ZIP_DEFLATED) as book:
        book.writestr("mimetype", "application/epub+zip", ZIP_STORED)
        book.writestr("META-INF/container.xml", CONTAINER)
        book.writestr("book.opf", opf)
        book.writestr("cover.png", picture.getvalue())
        book.writestr("illustration.png", detail.getvalue())
        book.writestr("chapter.css", "figcaption { text-align: center; font-style: italic; }")
        book.writestr("nav.xhtml", f"{XHTML}<head><title>Contents</title></head>"
                                  f'<body><nav epub:type="toc"><ol>{links}</ol></nav></body></html>')
        for i, (name, heading) in enumerate(zip(names, headings)):
            paragraphs = PASSAGES[i:] if len(headings) > 1 else (f"A short story by {author}.",)
            body = "".join(f"<p>{escape(paragraph)}</p>" for paragraph in paragraphs)
            if i == 0 and len(headings) > 1:
                first, remainder = body.split("</p>", 1)
                body = (first + '<sup><a href="#key-note">1</a></sup></p>'
                        '<figure><img src="illustration.png" alt="A brass key outlined in gold"/>'
                        '<figcaption>The brass key Nell found by the orchard wall.</figcaption></figure>'
                        + remainder + '<aside id="key-note"><p><em>1.</em> The key was small enough to fit in her palm.</p></aside>')
            label = escape(heading)
            book.writestr(name, f'{XHTML}<head><title>{label}</title><link rel="stylesheet" href="chapter.css"/></head>'
                               f"<body>{body}</body></html>")


destination = Path(sys.argv[1])
for index, book in enumerate(BOOKS):
    title, author, image = cover(book, index)
    write_epub(destination / f"book-{index:02}.epub", image, index, title, author)
