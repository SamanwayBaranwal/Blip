#!/usr/bin/env python3
"""Makes a Windows .ico from PNGs (PNG-in-ICO, Windows Vista and later): make-ico.py out.ico 16.png 32.png … 256.png"""
import struct
import sys

out, pngs = sys.argv[1], sys.argv[2:]
images = []
for p in pngs:
    data = open(p, "rb").read()
    assert data[:8] == b"\x89PNG\r\n\x1a\n", f"{p} isn't a PNG"
    w, h = struct.unpack(">II", data[16:24])
    images.append((w, h, data))
header = struct.pack("<HHH", 0, 1, len(images))
offset = 6 + 16 * len(images)
entries, blobs = b"", b""
for w, h, data in images:
    # width/height 256 are written as 0
    entries += struct.pack("<BBBBHHII", w % 256, h % 256, 0, 0, 1, 32, len(data), offset)
    blobs += data
    offset += len(data)
open(out, "wb").write(header + entries + blobs)
