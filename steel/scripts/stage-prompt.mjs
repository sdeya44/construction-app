#!/usr/bin/env node
/**
 * מחולל "חבילת שלב" (docs/connector-platform.md §4): מרכיב פרומפט מוכן לשליחה לבינה חיצונית
 * ממפרט השלב (docs/stages/<שם>.md) + הליבה `src/connector/kernel.ts` מילולית + כללים וקריטריון החזרה קבועים.
 *
 *   node scripts/stage-prompt.mjs s1-boltrules      ⇒ docs/stages/prompts/s1-boltrules.prompt.md
 *   node scripts/stage-prompt.mjs --all             ⇒ כל המפרטים
 *   node scripts/stage-prompt.mjs --list
 *
 * המפרט חייב להכיל את הכותרות: מטרה · מחוץ לתחום · חתימה מחייבת · דוגמאות מספריות · כללים נוספים · קריטריון קבלה.
 * הכותרת הראשית: `# S<n> — <שם>`, ובשורה שאחריה `קובץ: <שם>` (בלי סיומת; ייווצר src/connector/stages/<שם>.ts).
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SPECS = path.join(ROOT, 'docs/stages');
const OUT = path.join(SPECS, 'prompts');
const REQUIRED = ['מטרה', 'מחוץ לתחום', 'חתימה מחייבת', 'דוגמאות מספריות', 'כללים נוספים', 'קריטריון קבלה'];

const names = () => fs.readdirSync(SPECS).filter((f) => /^s\d+-.*\.md$/.test(f)).map((f) => f.replace(/\.md$/, '')).sort();

function sections(md) {
  const out = {};
  let cur = null;
  for (const line of md.split('\n')) {
    const m = /^##\s+(.+?)\s*$/.exec(line);
    if (m) { cur = m[1]; out[cur] = []; } else if (cur) out[cur].push(line);
  }
  return Object.fromEntries(Object.entries(out).map(([k, v]) => [k, v.join('\n').trim()]));
}

export function build(name) {
  const file = path.join(SPECS, `${name}.md`);
  if (!fs.existsSync(file)) throw new Error(`אין מפרט: ${file}`);
  const md = fs.readFileSync(file, 'utf8');
  const title = /^#\s+(.+)$/m.exec(md)?.[1];
  const fileName = /^קובץ:\s*(\S+)\s*$/m.exec(md)?.[1];
  if (!title || !fileName) throw new Error(`${name}: חסרה כותרת ראשית או שורת "קובץ:"`);
  const sec = sections(md);
  const missing = REQUIRED.filter((r) => !sec[r]);
  if (missing.length) throw new Error(`${name}: חסרות כותרות: ${missing.join(', ')}`);
  const kernel = fs.readFileSync(path.join(ROOT, 'src/connector/kernel.ts'), 'utf8').trimEnd();
  const id = /^S\d+/.exec(title)?.[0] ?? name;
  return `# חבילת שלב — ${title}

אתה מתכנת TypeScript בכיר. עליך לכתוב **מודול טהור אחד** ו**קובץ בדיקות** עבורו, בדיוק לפי החוזה שלהלן.
אין לך גישה למאגר הקוד. כל מה שצריך נמצא כאן. אל תשאל שאלות — אם משהו לא מוגדר, בחר את הפירוש הצר והפשוט ביותר ורשום אותו בהערה בראש הקובץ.

## מטרה
${sec['מטרה']}

## מחוץ לתחום (אסור לממש)
${sec['מחוץ לתחום']}

## חתימה מחייבת
קובץ יעד: \`src/connector/stages/${fileName}.ts\`. החתימות הבאות הן חוזה — אין לשנות שמות, סדר שדות או טיפוסים.

${sec['חתימה מחייבת']}

## טיפוסי הליבה (מועתקים מילולית מ-\`src/connector/kernel.ts\`; אסור לשנות)
ייבא אותם כך: \`import { ... } from '../kernel';\` (בקובץ הבדיקות: \`'../src/connector/kernel'\`). אל תעתיק ואל תגדיר אותם מחדש.

\`\`\`ts
${kernel}
\`\`\`

## דוגמאות מספריות (חובה שיעברו; הפכו אותן לבדיקות)
${sec['דוגמאות מספריות']}

## כללים נוספים לשלב
${sec['כללים נוספים']}

## כללים קבועים לכל השלבים
- TypeScript במצב \`strict\`, בלי \`any\`, בלי \`// @ts-ignore\`, בלי \`eval\`/\`Function\`, בלי תלויות חיצוניות ובלי ייבוא מלבד \`../kernel\`.
- פונקציות טהורות ודטרמיניסטיות: בלי מצב גלובלי, בלי \`Date\`/\`Math.random\`, בלי DOM/רשת/קבצים, בלי לשנות את הקלט.
- יחידות: מ"מ ומעלות. מספרים לא סופיים בקלט ⇒ \`fail\` עם הודעה בעברית, לא חריגה.
- כל הודעת שגיאה/אזהרה למשתמש — בעברית, עם קוד יציב באנגלית (\`${id}-...\`). אל תשנה קוד בין גרסאות.
- סיבוכיות: עד 2,000 איברי קלט — פחות משנייה.
- הערות בקוד בעברית וקצרות; בלי קוד מת ובלי קוד "לעתיד".
- אל תייצר ממשק משתמש. אל תקרא ל-\`console.log\`.

## פורמט החזרה (חובה — בדיוק שני בלוקי קוד, בלי טקסט ארוך ביניהם)
1. בלוק \`ts\` ראשון, עם הכותרת \`// FILE: src/connector/stages/${fileName}.ts\` — המימוש המלא.
2. בלוק \`ts\` שני, עם הכותרת \`// FILE: tests/stage-${fileName}.test.ts\` — בדיקות vitest (\`import { describe, expect, it } from 'vitest'\`). מזהי בדיקות: \`${id}-01\`, \`${id}-02\`… בשם ה-\`it\`. כל דוגמה מספרית לעיל ⇒ בדיקה אחת לפחות, ועוד בדיקות לקלט שגוי וגבולות.
3. אחרי הבלוקים: עד 5 שורות — הנחות שהנחת ומגבלות ידועות.

## קריטריון קבלה (כך אבדוק)
${sec['קריטריון קבלה']}
`;
}

const a = process.argv.slice(2);
if (a[0] === '--list') { console.log(names().join('\n')); process.exit(0); }
const todo = a[0] === '--all' ? names() : a.filter((x) => !x.startsWith('--'));
if (!todo.length) { console.error('שימוש: node scripts/stage-prompt.mjs <שם-מפרט> | --all | --list'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
for (const n of todo) {
  const p = path.join(OUT, `${n}.prompt.md`);
  fs.writeFileSync(p, build(n));
  console.log(`נוצר: ${path.relative(ROOT, p)}`);
}
