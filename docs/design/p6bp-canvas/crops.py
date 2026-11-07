# Crops for the P6BP canvas. Run after capture.mjs: python crops.py "<P6 shots dir>"
# 1. Real Solvarium chrome around the drawn dock (from project/img/b-general.png, the :33101 capture of 2026-11-07, 1600x1000):
#    c-ctx.png = the Gantt rows just above the dock, c-sel.png = the dock's selection strip (kept as is), c-sb.png = the status bar.
#    The dock column runs x 270..1285 between the Navigator and the Inspector.
# 2. Reference strip: P6 Professional 25.12 shots (Oracle sample project, 1920x1200) cropped to the panel or the dialog into
#    project/ref/ (gitignored: third-party screenshots go to the private canvas only, never into git). Crops drop the OS taskbar.
import sys, os
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))
IMG, REF = os.path.join(HERE, 'project', 'img'), os.path.join(HERE, 'project', 'ref')
X0, X1, DOCK = 270, 1285, 606
g = Image.open(os.path.join(IMG, 'b-general.png')).convert('RGB')
g.crop((X0, 430, X1, DOCK)).save(os.path.join(IMG, 'c-ctx.png'))
g.crop((X0, DOCK, X1, DOCK + 30)).save(os.path.join(IMG, 'c-sel.png'))
g.crop((X0, 976, X1, 1000)).save(os.path.join(IMG, 'c-sb.png'))
Image.open(os.path.join(IMG, 'c-status.png')).convert('RGB').save(os.path.join(IMG, 'c-status.png'))
# PB22 backdrop: the whole window behind the Open Layout dialog (capture.mjs layout mode), scaled like the Before frames
if os.path.exists(os.path.join(IMG, 'c-app.png')):
    a = Image.open(os.path.join(IMG, 'c-app.png')).convert('RGB')
    a.resize((1015, round(a.height * 1015 / a.width)), Image.LANCZOS).save(os.path.join(IMG, 'c-app.jpg'), quality=86)
# Before frames shown on the boards: full window, scaled to the 1015 px window (JPEG keeps the folder small)
for f in os.listdir(IMG):
    if f.startswith('b-') and f.endswith('.png'):
        im = Image.open(os.path.join(IMG, f)).convert('RGB')
        im.resize((1015, round(im.height * 1015 / im.width)), Image.LANCZOS).save(os.path.join(IMG, f[:-4] + '.jpg'), quality=86)
if len(sys.argv) < 2:
    print('chrome ok (no P6 shots dir given, reference crops skipped)'); sys.exit(0)
S = sys.argv[1]
PANEL, LEFT, DLG, CUST, ASGP, ASGR, MENU, SB = (30, 505, 1890, 1140), (30, 505, 1000, 800), (670, 430, 1250, 770), (530, 430, 1070, 770), (805, 445, 1112, 758), (805, 440, 1115, 760), (30, 505, 960, 700), (95, 1140, 1130, 1160)
CROPS = {  # board: [(shot, box)]
    'PB01': [('general', LEFT), ('codes', MENU), ('general', PANEL)],
    'PB02': [('customize-dialog', CUST)],
    'PB03': [('predecessors-columns-dialog', DLG), ('successors-columns-dialog', DLG), ('expenses-columns-dialog', DLG)],
    'PB04': [('general', PANEL), ('milestone-general', PANEL), ('wbs-general', PANEL)],
    'PB05': [('status', PANEL), ('milestone-status', PANEL), ('wbs-status', PANEL)],
    'PB06': [('resources-columns-dialog', PANEL), ('resources-assign-dialog', ASGR)],
    'PB07': [('predecessors-after-goto', PANEL), ('predecessors-assign-dialog', ASGP), ('predecessors-columns-dialog', DLG)],
    'PB08': [('successors', PANEL), ('successors-columns-dialog', DLG)],
    'PB09': [('relationships', PANEL)],
    'PB10': [('codes', PANEL), ('codes', MENU)],
    'PB11': [('discussion', PANEL)],
    'PB12': [('expenses', PANEL), ('expenses-columns-dialog', DLG)],
    'PB13': [('feedback', PANEL)],
    'PB14': [('notebook', PANEL)],
    'PB15': [('risks', PANEL)],
    'PB16': [('steps', PANEL)],
    'PB17': [('summary', PANEL)],
    'PB18': [('udf', PANEL)],
    'PB19': [('wpdocs', PANEL)],
    'PB20': [('customize-dialog', CUST)],
    'PB21': [('general', SB)],
}
os.makedirs(REF, exist_ok=True)
n = 0
for b, shots in CROPS.items():
    for i, (s, box) in enumerate(shots, 1):
        im = Image.open(os.path.join(S, 'bottom-' + s + '.png')).convert('RGB').crop(box)
        if im.width > 1200: im = im.resize((1200, round(im.height * 1200 / im.width)), Image.LANCZOS)
        im.save(os.path.join(REF, f'{b}-{i}.jpg'), quality=82); n += 1
print('chrome ok, refs', n)
