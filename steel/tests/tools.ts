/**
 * איתור כלים חיצוניים לבדיקות (Python + ספרייה, pdfinfo, pdftotext).
 * הפעלה ב-execFileSync עם מערך ארגומנטים, בלי shell — עובד עם נתיבים שיש בהם רווחים ועברית.
 * כלי חסר ⇒ הבדיקה מדלגת עם סיבה; לעולם לא "עוברת" בלי לבדוק.
 */
import { execFileSync } from 'node:child_process';

export type Tool = { ok: true; cmd: string } | { ok: false; reason: string };
type Env = Record<string, string | undefined>;

const imports = (cmd: string, lib: string, env: Env) => {
  try { execFileSync(cmd, ['-c', `import ${lib}`], { stdio: 'ignore', env: env as NodeJS.ProcessEnv, timeout: 30_000 }); return true; } catch { return false; }
};

/** KAYAN_PY אם הוגדר (בלי נפילה ל-PATH), אחרת python3/python מה-PATH שיש בו הספרייה */
export function resolvePython(lib: string, env: Env = process.env): Tool {
  const own = env.KAYAN_PY;
  if (own) return imports(own, lib, env) ? { ok: true, cmd: own } : { ok: false, reason: `KAYAN_PY (${own}) אינו שמיש או שאין בו ${lib}` };
  for (const cmd of ['python3', 'python']) if (imports(cmd, lib, env)) return { ok: true, cmd };
  return { ok: false, reason: `אין ב-PATH Python עם ${lib} (אפשר להגדיר KAYAN_PY)` };
}

export function hasTool(name: string): Tool {
  try { execFileSync(name, ['-v'], { stdio: 'ignore', timeout: 30_000 }); } catch (e) {
    // קוד יציאה שונה מ-0 ב‎-v עדיין אומר שהכלי קיים
    if (typeof (e as { status?: unknown }).status !== 'number') return { ok: false, reason: `${name} אינו מותקן` };
  }
  return { ok: true, cmd: name };
}

/** הרצת קוד Python על קבצים; מחזיר stdout */
export const runPy = (py: string, code: string, ...args: string[]) => execFileSync(py, ['-c', code, ...args], { encoding: 'utf8' }).trim();

/** כותרת לבדיקה עם it.skipIf(!tool.ok): כשהכלי חסר, הסיבה מופיעה בשם הבדיקה המדולגת */
export const titled = (name: string, t: Tool) => (t.ok ? name : `${name} — דולג: ${t.reason}`);

/** הפקודה של כלי קיים (בתוך בדיקה שכבר סוננה ב-skipIf) */
export const cmdOf = (t: Tool) => { if (!t.ok) throw new Error(t.reason); return t.cmd; };
