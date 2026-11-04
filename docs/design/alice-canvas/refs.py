# Crops reference snapshots of the original ALICE UI from local training-video frames into project/ref/ (gitignored:
# third-party screenshots go to the private canvas only, never into git). Crops drop browser bars, user names and taskbars.
# Run: python refs.py <frames dir>   (frames/<video>/NNNN.png, one frame per 5 s)
import sys, os
from PIL import Image
F = sys.argv[1]
J, E, T, Q, C, P, R, A = ('Recipe_Matrix_Import___June_2020_update', 'Export_Recipe_Matrix', 'Recipe_Matrix_Template', 'Equipment',
    'Task_Continuity_Constraint', 'How_to_use_production_rates_in_ALICE_', 'Recipes', 'How_to_use_the_Adjacency_Constraint_in_ALICE')
# board: [(video, frame, (left, top, right, bottom) as fractions)]
CROPS = {
  'A01': [(E, '0011', (.5, .12, 1, .62))],
  'A02': [(J, '0033', (.4, .15, .75, .5)), (J, '0035', (.3, .12, .7, .58)), (J, '0037', (.3, .12, .7, .45))],
  'A03': [(R, '0011', (.13, .11, 1, 1))],
  'A04': [(Q, '0016', (.33, .1, 1, 1)), (Q, '0014', (.33, .1, 1, 1))],
  'A05': [(C, '0015', (.2, .1, .85, 1)), (C, '0019', (.2, .1, .85, 1)), (C, '0023', (.2, .1, .85, 1))],
  'A06': [(T, '0020', (0, .06, 1, 1)), (E, '0015', (0, .06, 1, 1))],
  'A07': [(Q, '0006', (.18, .13, 1, 1)), (Q, '0010', (.18, .13, 1, 1)), (P, '0012', (.18, .08, 1, .95))],
  'A08': [(A, '0044', (0, .11, 1, 1)), (R, '0077', (.33, .12, 1, .6))],
  'A09': [(A, '0071', (0, .11, 1, 1)), (A, '0085', (0, .11, 1, 1)), (A, '0096', (0, .11, 1, 1))],
  'A10': [(P, '0026', (0, .12, 1, .93)), (P, '0025', (0, .12, 1, .93))],
  'A11': [(P, '0025', (.1, .12, .6, .93))],
}
out = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'project', 'ref')
os.makedirs(out, exist_ok=True)
for b, shots in CROPS.items():
    for i, (v, f, (l, t, r, btm)) in enumerate(shots, 1):
        im = Image.open(os.path.join(F, v, f + '.png')).convert('RGB')
        w, h = im.size
        im.crop((int(l * w), int(t * h), int(r * w), int(btm * h))).save(os.path.join(out, f'{b}-{i}.jpg'), quality=85)
print('ok', sum(len(s) for s in CROPS.values()))
