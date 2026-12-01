"""Tiny helper: sub(path, [(old, new), ...]) replaces the first occurrence, fails loudly."""
import sys


def sub(path, pairs):
    s = open(path).read()
    for a, b in pairs:
        if a not in s:
            print('NOT FOUND in', path, ':', a[:80].replace('\n', '\\n'))
            sys.exit(1)
        s = s.replace(a, b, 1)
    open(path, 'w').write(s)
    print('ok', path)
