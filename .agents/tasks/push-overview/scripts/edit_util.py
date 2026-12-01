import os
import re

BASE = '/Users/pirrima001/coding/personal/saas-gestionale/src/main/java/com/pirris/'


def edit(path, pairs):
    p = path if path.startswith('/') else BASE + path
    s = open(p).read()
    for a, b in pairs:
        if a in s:
            s = s.replace(a, b, 1)
            continue
        # tolerate blank-line differences between the expected and the real text
        lines = [l for l in a.split('\n') if l.strip() != '']
        pattern = r'\n(?:[ \t]*\n)*'.join(re.escape(l) for l in lines)
        m = re.search(pattern, s)
        if not m:
            raise SystemExit("MISSING in %s: %r" % (path, a[:120]))
        s = s[:m.start()] + b + s[m.end():]
    open(p, 'w').write(s)


def write(path, text):
    p = path if path.startswith('/') else BASE + path
    os.makedirs(os.path.dirname(p), exist_ok=True)
    open(p, 'w').write(text)
