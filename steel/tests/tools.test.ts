import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { hasTool, resolvePython } from './tools';

describe('איתור כלים חיצוניים לבדיקות', () => {
  it('TOOL-01: KAYAN_PY לא שמיש ⇒ דילוג עם סיבה, בלי נפילה ל-PATH; לא מוגדר ⇒ חיפוש ב-PATH', () => {
    const bad = resolvePython('ezdxf', { ...process.env, KAYAN_PY: 'C:/לא/קיים/python.exe' });
    expect(bad.ok).toBe(false);
    expect(bad.ok ? '' : bad.reason).toContain('KAYAN_PY');
    const env = { ...process.env };
    delete env.KAYAN_PY;
    const found = resolvePython('json', env);
    if (found.ok) expect(['python3', 'python']).toContain(found.cmd);
    else expect(found.reason).toContain('PATH');
    const missing = resolvePython('kayan_no_such_lib', env);
    expect(missing.ok).toBe(false);
    expect(missing.ok ? '' : missing.reason).toContain('kayan_no_such_lib');
    expect(hasTool('kayan-no-such-tool').ok).toBe(false);
  });

  it('TOOL-02: אין בבדיקות נתיב /tmp קבוע ואין command -v', () => {
    const bad: string[] = [];
    for (const dir of ['tests', 'e2e']) {
      for (const f of fs.readdirSync(path.resolve(dir)).filter((x) => x.endsWith('.ts') && x !== 'tools.test.ts')) {
        const s = fs.readFileSync(path.resolve(dir, f), 'utf8');
        for (const pat of ['/tmp/claude', 'command -v']) if (s.includes(pat)) bad.push(`${dir}/${f}: ${pat}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
