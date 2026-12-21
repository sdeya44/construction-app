#!/usr/bin/env python3
"""חיפוש בתקנים המקומיים של המשתמש (PDF מחוץ לריפו — זכויות יוצרים). שימוש:
  python3 knowledge/kb_search.py "Table 3.3" [--dir DIR] [--pages 3]
משתנה סביבה KB_DIR מחליף את ברירת המחדל. הפלט: קובץ, עמוד והקשר — לאימות ערך מול הנוסח, לא להעתקה לריפו."""
import argparse, os, re, subprocess, sys

def pages(pdf):
    try:
        out = subprocess.run(['pdftotext', '-layout', pdf, '-'], capture_output=True, text=True, timeout=120).stdout
    except Exception as e:
        print(f'שגיאה בקריאת {pdf}: {e}', file=sys.stderr); return []
    return out.split('\f')

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('query'); ap.add_argument('--dir', default=os.environ.get('KB_DIR', '.'))
    ap.add_argument('--ctx', type=int, default=2); ap.add_argument('--max', type=int, default=20)
    a = ap.parse_args(); rx = re.compile(a.query, re.I); n = 0
    for f in sorted(os.listdir(a.dir)):
        if not f.lower().endswith('.pdf'): continue
        for i, pg in enumerate(pages(os.path.join(a.dir, f)), 1):
            lines = pg.splitlines()
            for k, ln in enumerate(lines):
                if rx.search(ln):
                    print(f'{f} עמ\' {i}:\n  ' + '\n  '.join(lines[max(0, k - a.ctx):k + a.ctx + 1])); n += 1
                    if n >= a.max: return
    if not n: print('לא נמצא (ייתכן שהעמוד סרוק כתמונה — לבדוק ידנית)')
main()
