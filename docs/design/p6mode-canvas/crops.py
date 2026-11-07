# Crops for the P6 Mode canvas. Run after capture.mjs (dev server on :33103):
#   python crops.py "<PrimaveraP6>/docs/p6-menubar/live"
# 1. Real Solvarium chrome from project/img/b-header.png and b-tall.png (1015 px wide captures, 2026-11-07):
#    c-top.png = the title row, c-tabs.png = today's ribbon tab row after the Views button (the mode switch takes its place),
#    c-ribbon.png = the ribbon body (kept in P6 Mode), c-body.png = the app body behind a menu.
# 2. Before frames shown on the boards (b-confirm.jpg is the 1600 px prompt capture, scaled to the 1015 px window).
# 3. Cropped P6 25.12 reference frames (Oracle sample project) into project/ref/ (gitignored, private canvas only):
#    menu popups are already tight; the menu bar and the prompts are cut from full-window shots.
import sys, os
from PIL import Image
HERE = os.path.dirname(os.path.abspath(__file__))
IMG, REF = os.path.join(HERE, 'project', 'img'), os.path.join(HERE, 'project', 'ref')
S = sys.argv[1] if len(sys.argv) > 1 else ''

h = Image.open(os.path.join(IMG, 'b-header.png')).convert('RGB')
h.crop((0, 0, 1015, 46)).save(os.path.join(IMG, 'c-top.png'))
h.crop((100, 46, 217, 78)).save(os.path.join(IMG, 'c-tab-left.png'))
h.crop((219, 46, 1015, 78)).save(os.path.join(IMG, 'c-tab-right.png'))
h.crop((0, 78, 1015, 177)).save(os.path.join(IMG, 'c-ribbon.png'))
t = Image.open(os.path.join(IMG, 'b-tall.png')).convert('RGB')
t.crop((0, 177, 1015, t.height)).save(os.path.join(IMG, 'c-body.png'))
k = Image.open(os.path.join(IMG, 'b-controls.png')).convert('RGB')
k.crop((16, 118, 1000, 910)).save(os.path.join(IMG, 'c-controls.png'))
c = Image.open(os.path.join(IMG, 'b-confirm.png')).convert('RGB')
c.crop((470, 436, 1130, 590)).save(os.path.join(IMG, 'c-confirm.png'))
for f in ['b-header', 'b-menus', 'b-controls']:
    Image.open(os.path.join(IMG, f + '.png')).convert('RGB').save(os.path.join(IMG, f + '.jpg'), quality=88)
c.resize((1015, round(c.height * 1015 / c.width)), Image.LANCZOS).save(os.path.join(IMG, 'b-confirm.jpg'), quality=88)
if not S:
    print('chrome ok (no P6 shots dir given, reference crops skipped)'); sys.exit(0)
D, A = os.path.join(S, 'dialogs'), os.path.join(S, 'activities')
os.makedirs(REF, exist_ok=True)
def shot(src, dst, box=None, maxw=1200):
    im = Image.open(src).convert('RGB')
    if box: im = im.crop(box)
    if im.height > 270: im = im.resize((max(1, round(im.width * 270 / im.height)), 270), Image.LANCZOS)
    else:
        card = Image.new('RGB', (min(max(im.width + 24, 260), maxw), 270), 'white')
        card.paste(im, ((card.width - im.width) // 2, (270 - im.height) // 2))
        im = card
    if im.width > maxw: im = im.resize((maxw, round(im.height * maxw / im.width)), Image.LANCZOS)
    im.save(os.path.join(REF, dst + '.jpg'), quality=84)
for f, dst in [('File', 'PM03-1'), ('File_Recent-Projects', 'PM03-2'), ('File_Recent-Projects', 'PM11-2')]:
    shot(os.path.join(A, f + '.png'), dst)
for f, dst in [('Edit', 'PM04-1'), ('Edit_Assign', 'PM04-2'), ('Edit_Assign', 'PM11-1')]:
    shot(os.path.join(A, f + '.png'), dst)
for f, dst in [('View_Show-on-Top', 'PM05-2'), ('View_Show-on-Top', 'PM11-3'), ('View_Show-on-Bottom', 'PM05-3'), ('View_Show-on-Bottom', 'PM11-4'), ('View_Check-Schedule', 'PM05-4'), ('View_Activity-Critical-Path', 'PM05-5'), ('View_Layout', 'PM05-1'), ('View_Layout', 'PM11-5')]:
    shot(os.path.join(A, f + '.png'), dst)
for f, dst in [('Project', 'PM06-1')]: shot(os.path.join(A, f + '.png'), dst)
for f, dst in [('Enterprise', 'PM07-1')]: shot(os.path.join(A, f + '.png'), dst)
for f, dst in [('Tools', 'PM08-1'), ('Tools_Reports', 'PM08-2'), ('Tools_Summarize', 'PM08-3'), ('Tools__asopened', 'PM11-6')]:
    shot(os.path.join(A, f + '.png'), dst)
for f, dst in [('Admin', 'PM09-1')]: shot(os.path.join(A, f + '.png'), dst)
for f, dst in [('Help', 'PM10-1')]: shot(os.path.join(A, f + '.png'), dst)
if os.path.exists(os.path.join(D, 'Project-Thresholds-main.png')):
    shot(os.path.join(D, 'Project-Thresholds-main.png'), 'PM02-1', (0, 42, 700, 82))
shot(os.path.join(D, 'Edit-Assign-Resources-by-Role-0.png'), 'PM13-1')
shot(os.path.join(D, 'Enterprise-Role-Codes-0.png'), 'PM13-2')
shot(os.path.join(D, 'View-Reset-All-Toolbars-0.png'), 'PM13-3')
shot(os.path.join(D, 'Tools-Report-Wizard-0.png'), 'PM13-4')
print('chrome ok, refs ok')
