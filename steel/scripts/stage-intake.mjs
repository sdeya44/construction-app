#!/usr/bin/env node
/**
 * קליטת תשובת בינה חיצונית לחבילת שלב: מחלץ מקובץ התשובה בלוקי קוד שמתחילים ב-`// FILE: <נתיב>`
 * וכותב אותם — אך ורק לנתיבים מותרים:  src/connector/stages/<שם>.ts  ו-tests/stage-<שם>.test.ts.
 * כל נתיב אחר (כולל ../, נתיב מוחלט, או קובץ קיים שאינו שלב) ⇒ סירוב ללא כתיבה כלל.
 *
 *   node scripts/stage-intake.mjs reply.md          כותב את הקבצים
 *   node scripts/stage-intake.mjs reply.md --dry    מציג מה ייכתב
 *   node scripts/stage-intake.mjs reply.md --force  מאפשר דריסת שלב קיים
 *
 * אחרי הקליטה: npm run test:mod -- connector · npx tsc --noEmit · חיבור למודל (מתאם) · בדיקת אינטגרציה.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OK_PATH = [/^src\/connector\/stages\/[A-Za-z0-9_-]+\.ts$/, /^tests\/stage-[A-Za-z0-9_-]+\.test\.ts$/];

export function extractBlocks(text) {
  const out = [];
  const re = /```[a-z]*\n([\s\S]*?)```/g;
  let m;
  while ((m = re.exec(text))) {
    const body = m[1];
    const first = body.split('\n', 1)[0] ?? '';
    const f = /^\/\/\s*FILE:\s*(\S+)\s*$/.exec(first.trim());
    if (f) out.push({ file: f[1], code: body.slice(first.length + 1).replace(/\s+$/, '') + '\n' });
  }
  if (out.length) return out;
  // הדבקה בלי גדרות קוד: כל בלוק מתחיל בשורת `// FILE: <נתיב>` ונמשך עד השורה כזו הבאה
  const lines = text.split('\n');
  let cur = null;
  for (const line of lines) {
    const f = /^\/\/\s*FILE:\s*(\S+)\s*$/.exec(line.trim());
    if (f && /^(src|tests)\//.test(f[1])) { cur = { file: f[1], rows: [] }; out.push(cur); } else if (cur) cur.rows.push(line);
  }
  return out.map((b) => ({ file: b.file, code: b.rows.join('\n').replace(/\s+$/, '') + '\n' }));
}

export function checkPaths(blocks) {
  const errs = [];
  const seen = new Set();
  for (const b of blocks) {
    if (!OK_PATH.some((r) => r.test(b.file))) errs.push(`נתיב לא מותר: ${b.file}`);
    if (seen.has(b.file)) errs.push(`נתיב כפול: ${b.file}`);
    seen.add(b.file);
  }
  const kinds = blocks.map((b) => (b.file.startsWith('tests/') ? 't' : 's'));
  if (!kinds.includes('s') || !kinds.includes('t')) errs.push('חסר בלוק מימוש או בלוק בדיקות');
  const stem = (f) => f.replace(/^.*\//, '').replace(/^stage-/, '').replace(/\.(test\.)?ts$/, '');
  const impl = new Set(blocks.filter((b) => !b.file.startsWith('tests/')).map((b) => stem(b.file)));
  const tst = new Set(blocks.filter((b) => b.file.startsWith('tests/')).map((b) => stem(b.file)));
  for (const n of impl) if (!tst.has(n)) errs.push(`חסר קובץ בדיקות עבור ${n}`);
  for (const n of tst) if (!impl.has(n)) errs.push(`חסר קובץ מימוש עבור ${n}`);
  return errs;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [file, ...flags] = process.argv.slice(2);
  if (!file) { console.error('שימוש: node scripts/stage-intake.mjs <קובץ-תשובה> [--dry] [--force]'); process.exit(1); }
  const blocks = extractBlocks(fs.readFileSync(file, 'utf8'));
  const errs = checkPaths(blocks);
  if (!flags.includes('--force')) for (const b of blocks) if (fs.existsSync(path.join(ROOT, b.file))) errs.push(`הקובץ כבר קיים (השתמש ב---force): ${b.file}`);
  if (errs.length) { console.error(errs.map((e) => `✗ ${e}`).join('\n')); process.exit(2); }
  for (const b of blocks) {
    console.log(`${flags.includes('--dry') ? 'ייכתב' : 'נכתב'}: ${b.file} (${b.code.split('\n').length - 1} שורות)`);
    if (!flags.includes('--dry')) { fs.mkdirSync(path.dirname(path.join(ROOT, b.file)), { recursive: true }); fs.writeFileSync(path.join(ROOT, b.file), b.code); }
  }
}
