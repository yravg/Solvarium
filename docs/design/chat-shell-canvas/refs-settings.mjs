// Crops reference frames for Settings boards CH07-CH14 into project/ref/crops/ (git-ignored, private canvas only).
// Usage: node refs-settings.mjs
import { execFileSync } from 'child_process';

const HERE = new URL('.', import.meta.url).pathname.slice(1);
const py = `
import os, sys
from PIL import Image
REF = sys.argv[1] + 'project/ref/'
OUT = REF + 'crops/'
os.makedirs(OUT, exist_ok=True)
G, C = 'orca-settings-general.png', 'orca-onboarding-checklist.png'
FRAMES = {
  'S1-nav': (G, (0, 58, 461, 1491)),
  'S2-scope': (G, (461, 58, 2176, 384)),
  'S3-rows': (G, (819, 384, 2189, 1000)),
  'S4-onb': (C, (819, 410, 2189, 1050)),
  'S5-src': (G, (819, 1300, 2189, 1491)),
  'S6-picker': ('andalai-zip/shots/picker_bandingkan_on.png', (300, 120, 1620, 920)),
  'S7-bar': (G, (0, 1440, 2559, 1527)),
}
for k, (f, box) in FRAMES.items():
    im = Image.open(REF + f).crop(box)
    im.save(OUT + 'ref-' + k + '.png')
    print(k, im.size)
`;
execFileSync('python', ['-c', py, HERE], { stdio: 'inherit' });
