// Crops reference frames for boards CH01-CH06 into project/ref/crops/ (git-ignored, private canvas only).
// Usage: node refs.mjs
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';
import path from 'path';

const HERE = fileURLToPath(new URL('.', import.meta.url));

const pyCode = `
import os
from PIL import Image

HERE = r"${HERE.replace(/\\/g, '/')}"
REF = os.path.join(HERE, 'project/ref')
OUT = os.path.join(HERE, 'project/ref/crops')
os.makedirs(OUT, exist_ok=True)

O = 'orca-settings-general.png'
C = 'orca-onboarding-checklist.png'
A = 'andalai-zip/shots/'
Y1 = 'oyenza-welcome.png'
Y2 = 'oyenza-step-question.png'

FRAMES = {
    'CH01-1': (A + 'landing_composer_crop.png', (0, 0, 760, 130)),
    'CH01-2': (C, (820, 380, 2200, 1140)),
    'CH01-3': (A + 'landing_full.png', (200, 100, 1720, 900)),
    'CH02-1': (A + 'picker_bandingkan_off.png', (300, 120, 1620, 920)),
    'CH02-2': (A + 'picker_bandingkan_on.png', (300, 120, 1620, 920)),
    'CH02-3': (A + 'skill_menu.png', (300, 120, 1620, 920)),
    'CH03-1': (A + 'picker_bandingkan_on.png', (400, 150, 1500, 750)),
    'CH03-2': (A + 'landing_full.png', (200, 200, 1700, 900)),
    'CH04-1': (A + 'landing_composer_crop.png', (0, 0, 760, 130)),
    'CH04-2': (O, (820, 380, 2200, 1020)),
    'CH05-1': (O, (820, 380, 2200, 1020)),
    'CH05-2': (A + 'picker_bandingkan_off.png', (300, 120, 1620, 920)),
    'CH06-1': (Y1, (0, 90, 1440, 900)),
    'CH06-2': (Y2, (0, 0, 1440, 900)),
    'CH06-3': (C, (820, 380, 2200, 1140)),
}

for b, (f, box) in FRAMES.items():
    p = os.path.join(REF, f)
    im = Image.open(p)
    crop = im.crop(box)
    out_p = os.path.join(OUT, f'ref-{b}.png')
    crop.save(out_p)
    print(f'Cropped {b} -> {out_p} {crop.size}')
`;

execSync(`python -c "${pyCode.replace(/"/g, '\\"')}"`, { stdio: 'inherit' });
