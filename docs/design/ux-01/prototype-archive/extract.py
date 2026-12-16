#!/usr/bin/env python3
"""Extract UX-01 prototype from base64 archive chunks.

Usage:
  cd docs/design/ux-01
  python3 prototype-archive/extract.py

This reads the 4 base64 chunk files, decodes them, and extracts the
prototype HTML/CSS/JS/spec files into the prototype/ directory.
"""
import base64
import os
import tarfile
import io

CHUNK_DIR = os.path.dirname(os.path.abspath(__file__))
OUTPUT_DIR = os.path.join(CHUNK_DIR, '..', 'prototype')
CHUNKS = ['chunk-aa.b64', 'chunk-ab.b64', 'chunk-ac.b64', 'chunk-ad.b64']

def main():
    # Read and concatenate chunks
    b64_data = ''
    for chunk in CHUNKS:
        path = os.path.join(CHUNK_DIR, chunk)
        if not os.path.exists(path):
            print(f'ERROR: {path} not found')
            return 1
        with open(path, 'r') as f:
            b64_data += f.read().strip()
    print(f'Read {len(b64_data)} bytes of base64 from {len(CHUNKS)} chunks')
    
    # Decode base64
    tar_data = base64.b64decode(b64_data)
    print(f'Decoded to {len(tar_data)} bytes of tar.gz')
    
    # Extract tar.gz
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(tar_data), mode='r:gz') as tar:
        tar.extractall(path=OUTPUT_DIR)
    
    print(f'Extracted prototype to {OUTPUT_DIR}')
    return 0

if __name__ == '__main__':
    exit(main())
