"""Recreate the two source assets split for storage."""
import base64
from pathlib import Path

ROOT = Path(__file__).resolve().parent


def prepare():
    src = ROOT / 'src'
    parts = [(src / f'quran.ts.part{i}').read_bytes() for i in range(1, 7)]
    # GitHub's web editor adds a line ending to intermediate parts; it is not Quran text.
    text = b''.join(p.removesuffix(b'\n') for p in parts[:-1]) + parts[-1]
    (src / 'quran.ts').write_bytes(text)
    (src / 'photos' / 'cover.jpg').write_bytes(base64.b64decode((src / 'photos' / 'cover.jpg.base64').read_bytes()))


if __name__ == '__main__':
    prepare()
    print('Source assets ready. Run npm ci, then npm run build.')
