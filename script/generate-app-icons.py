"""Generate crisp, mask-safe CD monogram PNGs using only Python's standard library."""
import pathlib
import struct
import zlib

OUT = pathlib.Path(__file__).resolve().parents[1] / "client/public/icons"
OUT.mkdir(parents=True, exist_ok=True)

# All lettering fits inside the central mask-safe circle.
def foreground(x, y):
    c = 130 <= x < 238 and 174 <= y < 338
    c = c and (x < 158 or y < 202 or y >= 310)
    d = 270 <= x < 378 and 174 <= y < 338
    d = d and (x < 298 or y < 202 or y >= 310 or x >= 350)
    # Trim outer corners of the D for a rounded letterform.
    if x >= 362 and (y < 190 or y >= 322):
        d = False
    return c or d

def png(size, filename):
    rows = []
    for y in range(size):
        row = bytearray()
        for x in range(size):
            # Four samples per pixel keep small home-screen icons smooth.
            coverage = sum(foreground((x + dx) * 512 / size, (y + dy) * 512 / size)
                           for dx, dy in [(0.25, 0.25), (0.75, 0.25), (0.25, 0.75), (0.75, 0.75)]) / 4
            row.extend(round(base + (255 - base) * coverage) for base in (237, 126, 50))
        rows.append(b"\x00" + row)
    def chunk(kind, data):
        return struct.pack(">I", len(data)) + kind + data + struct.pack(">I", zlib.crc32(kind + data) & 0xffffffff)
    content = b"\x89PNG\r\n\x1a\n"
    content += chunk(b"IHDR", struct.pack(">IIBBBBB", size, size, 8, 2, 0, 0, 0))
    content += chunk(b"IDAT", zlib.compress(b"".join(rows)))
    content += chunk(b"IEND", b"")
    (OUT / filename).write_bytes(content)

for size, filename in [(192, "app-192.png"), (512, "app-512.png"),
                       (512, "app-maskable-512.png"), (180, "apple-touch-icon.png")]:
    png(size, filename)
