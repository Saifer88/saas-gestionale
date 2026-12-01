s = open('fe_e2e_shell.py').read()
for line in [
    "sub('vite.config.ts', [(\"          start_url: '/clienti',\", \"          start_url: '/panoramica',\")])\n",
    "sub('e2e/pwa.spec.ts', [(\"      start_url: '/clienti',\", \"      start_url: '/panoramica',\")])\n",
    "sub('src/sw.ts', [(\"  url: '/clienti',\", \"  url: '/panoramica',\")])\n",
]:
    assert line in s, line
    s = s.replace(line, '')
s = s.replace('''def rep(a, b):
    global s
    assert a in s, a[:80]
    s = s.replace(a, b, 1)''', '''import re


def rep(a, b):
    global s
    pat = re.escape(a).replace('\\\\\\n', '\\n\\n?')
    m = re.search(pat, s)
    assert m, a[:80]
    s = s[:m.start()] + b + s[m.end():]''')
s = s.replace('''b = s.index("  test('theme choice persists")''', '''b = s.index("  test('theme choice persists")''')
open('fe_e2e_shell.py', 'w').write(s)
print('fixed')
