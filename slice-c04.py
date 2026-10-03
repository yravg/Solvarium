import sys,re
s=open('scripts/test-ws-c04-ui.mjs').read()
head=s[:s.index("// ---------------------------------------------------------------- F10 calculation report")]
tailm="ok(!errors.length, 'no page errors'"
tail=s[s.index(tailm):]
start=sys.argv[1]; end=sys.argv[2]
a=s.index(start); b=s.index(end,a)
open('scripts/c04-slice.tmp.mjs','w').write(head+s[a:b]+tail)
