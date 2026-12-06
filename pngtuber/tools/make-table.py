"""Build pngtuber/pose-guide.xlsx (+ pose-guide.csv) from poses.json: what each pose is and when to use it.
usage: python -I make-table.py <pngtuber dir>"""
import csv, json, os, sys
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter

root = sys.argv[1]
spec = json.load(open(os.path.join(root, 'poses.json'), encoding='utf8'))
wb = Workbook()
ws = wb.active; ws.title = 'Poses'
head = ['#', 'Pose ID', 'File', 'Name', 'Category', 'Emotion', 'Hotkey', 'When to use', 'Cue words / phrases', 'Avoid when', 'Eyes', 'Meme']
ws.append(head)
rows = []
for i, p in enumerate(spec['poses'], 1):
    e = p['spec'].get('eyes') or {}
    bits = [('wide' if e.get('eyeH', 0) > 0.2 else ''), ('angry slant' if e.get('lidTilt', 0) > 0.3 else 'sad slant' if e.get('lidTilt', 0) < -0.3 else ''),
            ('half-lidded' if e.get('lid', 0) >= 0.3 else ''), ('smiling (lower lids up)' if e.get('lidLow', 0) >= 0.2 else ''),
            ('one eye bigger' if e.get('eyeHL') else ''), ('small pupils' if e.get('pupil', 0) >= 0.3 else ''),
            ('looking aside' if abs(e.get('gazeX', 0)) > 0.4 else ''), ('looking up' if e.get('gazeY', 0) > 0.4 else 'looking down' if e.get('gazeY', 0) < -0.4 else '')]
    eyes = ', '.join(b for b in bits if b) or 'fully open'
    r = [i, p['id'], f"poses/{p['id']}.png", p['name'], p['category'], p['emotion'], p.get('key', ''), p['when'], p['cues'], p['avoid'], eyes, 'yes' if p.get('meme') else '']
    ws.append(r); rows.append(r)
for a in spec['angles']:
    r = ['', a['id'], f"poses/{a['id']}.png", a['name'], 'Turn', 'neutral, turned', '', 'Character facing away/sideways: looking at something on screen, walking off, transitions.', 'look over there, turn around, leaving, behind', 'Talking straight to camera', 'fully open', '']
    ws.append(r); rows.append(r)

hdr = PatternFill('solid', fgColor='1D2230')
for c in ws[1]: c.font = Font(bold=True, color='FFFFFF'); c.fill = hdr; c.alignment = Alignment(vertical='center', wrap_text=True)
widths = [4, 16, 30, 26, 11, 20, 8, 52, 44, 30, 20, 7]
for i, wdt in enumerate(widths, 1): ws.column_dimensions[get_column_letter(i)].width = wdt
for row in ws.iter_rows(min_row=2):
    for c in row: c.alignment = Alignment(vertical='top', wrap_text=True)
ws.freeze_panes = 'C2'; ws.auto_filter.ref = ws.dimensions

rules = wb.create_sheet('Agent rules')
for line in [
    ['How an editing agent should place poses over a talking-head video'],
    ['1', 'Read the transcript with timestamps. For each sentence, match its meaning and cue words against "When to use" and "Cue words"; pick at most ONE pose per sentence.'],
    ['2', 'Hold every pose at least 1.5 s (2-4 s is typical). Never switch faster than the speech changes topic.'],
    ['3', 'Default to "neutral" or "explain" between strong moments. About 1 strong reaction (Reaction / Negative / Meme) per 20-30 s keeps them funny.'],
    ['4', 'Open with "wave" in the first 3 s, close with "wave" or "double-thumbs" in the last 5 s.'],
    ['5', 'Meme poses (Meme column = yes) only for jokes, irony or exaggeration, never for sincere statements.'],
    ['6', 'Use "point-side" only when something appears on screen beside the character; "point-you" for direct calls to action.'],
    ['7', 'Do not repeat the same non-neutral pose twice in a row; if the same emotion continues, alternate with a related pose (angry -> rage, explain -> explain-both).'],
    ['8', 'Output cues as JSON: [{"t": seconds, "pose": "pose-id", "dur": seconds (optional, then back to neutral)}]. Load it in the player: /pngtuber/?cues=yourfile.json&autoplay, or paste it in /pngtuber/?control.'],
]:
    rules.append(line)
rules['A1'].font = Font(bold=True, size=13)
rules.column_dimensions['A'].width = 6; rules.column_dimensions['B'].width = 120
for row in rules.iter_rows(min_row=2):
    for c in row: c.alignment = Alignment(vertical='top', wrap_text=True)

ex = wb.create_sheet('Cue example')
ex.append(['t (s)', 'pose', 'dur (s)', 'transcript line'])
for r in [[0, 'wave', 2.5, 'Hey guys, welcome back!'], [3, 'explain', '', 'Today we are building a full studio in Minecraft.'],
          [7, 'idea', 3, 'And here is the trick nobody tells you...'], [11, 'point-side', 3, 'Look at this build right here.'],
          [15, 'facepalm', 2.5, 'Of course I forgot the roof.'], [18.5, 'shrug', 2.5, 'It is what it is.'],
          [22, 'cheer', 3, 'But we finally finished it!'], [26, 'point-you', 3, 'Let me know in the comments what to build next.'],
          [30, 'double-thumbs', '', 'Thanks for watching!']]:
    ex.append(r)
for c in ex[1]: c.font = Font(bold=True)
ex.column_dimensions['D'].width = 60

# Thumbnail set: faces x bodies (combine any face with any body) + the rendered combos
TH = json.load(open(os.path.join(root, 'thumbs.json'), encoding='utf8'))
for title, hdr2, rows2 in [
    ('Thumbnails', ['Combo ID', 'File', 'Name', 'Face', 'Body', 'Turn (deg right)', 'When to use'],
     [[c['id'], f"thumbs/{c['id']}.png", c['name'], c['face'], c['body'], c.get('turn', 25), c.get('when', '')] for c in TH['combos']]),
    ('Faces', ['Face ID', 'Name', 'Eye values'], [[k, v['name'], json.dumps(v['eyes'])] for k, v in TH['faces'].items()]),
    ('Bodies', ['Body ID', 'Name', 'Arms / legs / head'], [[k, v['name'], json.dumps({x: y for x, y in v.items() if x != 'name'})] for k, v in TH['bodies'].items()]),
]:
    sh = wb.create_sheet(title); sh.append(hdr2)
    for r in rows2: sh.append(r)
    for c in sh[1]: c.font = Font(bold=True, color='FFFFFF'); c.fill = hdr
    for i, wdt in enumerate([16, 26, 28, 14, 16, 14, 50][:len(hdr2)], 1): sh.column_dimensions[get_column_letter(i)].width = wdt if title == 'Thumbnails' else [16, 28, 90][i - 1]
    sh.freeze_panes = 'B2'

out = os.path.join(root, 'pose-guide.xlsx'); wb.save(out)
with open(os.path.join(root, 'pose-guide.csv'), 'w', newline='', encoding='utf-8-sig') as f:
    w = csv.writer(f); w.writerow(head); w.writerows(rows)
print(out, len(rows))
