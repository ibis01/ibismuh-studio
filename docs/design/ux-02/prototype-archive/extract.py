#!/usr/bin/env python3
"""Extract UX-02 prototype pages from base64 archive chunks.

Usage:
  cd docs/design/ux-02
  python3 prototype-archive/extract.py
"""
import base64, os, tarfile, io

CHUNK_DIR = os.path.dirname(os.path.abspath(__file__))
OUTPUT_DIR = os.path.join(CHUNK_DIR, '..')
CHUNKS = ['chunk-aa.b64', 'chunk-ab.b64']

def main():
    b64 = ''
    for c in CHUNKS:
        p = os.path.join(CHUNK_DIR, c)
        with open(p) as f: b64 += f.read().strip()
    data = base64.b64decode(b64)
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(data), mode='r:gz') as t:
        t.extractall(path=OUTPUT_DIR)
    print(f'Extracted UX-02 pages to {OUTPUT_DIR}')

if __name__ == '__main__': exit(main())
