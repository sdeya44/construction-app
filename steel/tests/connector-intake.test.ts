import { describe, expect, it } from 'vitest';
// @ts-expect-error — מודול JS ללא טיפוסים
import { checkPaths, extractBlocks } from '../scripts/stage-intake.mjs';

const reply = (s: string, t: string) => `הנה:\n\`\`\`ts\n// FILE: ${s}\nexport const a = 1;\n\`\`\`\nטקסט\n\`\`\`ts\n// FILE: ${t}\nimport { it } from 'vitest';\n\`\`\`\nהנחות: אין`;

describe('קליטת חבילת שלב (stage-intake)', () => {
  it('INT-03: הדבקה בלי גדרות קוד ושלבים מרובים; חוסר זוג מימוש/בדיקה נדחה', () => {
    const raw = '// FILE: src/connector/stages/a.ts\nexport const a = 1;\n// FILE: tests/stage-a.test.ts\nimport x;\n// FILE: src/connector/stages/b.ts\nexport const b = 2;\n// FILE: tests/stage-b.test.ts\nimport y;\n';
    const b = extractBlocks(raw);
    expect(b.map((x: { file: string }) => x.file)).toEqual(['src/connector/stages/a.ts', 'tests/stage-a.test.ts', 'src/connector/stages/b.ts', 'tests/stage-b.test.ts']);
    expect(b[0].code).toBe('export const a = 1;\n');
    expect(checkPaths(b)).toEqual([]);
    expect(checkPaths(b.slice(0, 3)).join()).toMatch('חסר קובץ בדיקות עבור b');
  });
  it('INT-01: חילוץ שני בלוקים ונתיבים תקינים', () => {
    const b = extractBlocks(reply('src/connector/stages/boltRules.ts', 'tests/stage-boltRules.test.ts'));
    expect(b.map((x: { file: string }) => x.file)).toEqual(['src/connector/stages/boltRules.ts', 'tests/stage-boltRules.test.ts']);
    expect(b[0].code).toBe('export const a = 1;\n');
    expect(checkPaths(b)).toEqual([]);
  });
  it('INT-02: סירוב לנתיבים מחוץ למותר, לכפולים ולחסרים', () => {
    for (const bad of ['src/model/types.ts', '../x.ts', '/etc/passwd', 'src/connector/kernel.ts', 'src/connector/stages/../kernel.ts', 'tests/other.test.ts'])
      expect(checkPaths(extractBlocks(reply(bad, 'tests/stage-a.test.ts'))).length, bad).toBeGreaterThan(0);
    expect(checkPaths(extractBlocks(reply('src/connector/stages/a.ts', 'src/connector/stages/a.ts'))).length).toBeGreaterThan(0);
    expect(checkPaths(extractBlocks('```ts\n// FILE: src/connector/stages/a.ts\nx\n```')).join()).toMatch('חסר');
  });
});
