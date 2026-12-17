
// הנחות: שמות אינם תלויי רישיות; מזהים הם מספרים שלמים בטוחים.
// עומק הקינון נמדד בתוך רשימת הארגומנטים של חלק.
// מותר מקטע HEADER אחד ומקטע DATA אחד בלבד.

import { ok, fail } from '../kernel';
import type { Result } from '../kernel';

export type P21Value =
  | null
  | number
  | string
  | P21Value[]
  | { ref: number }
  | { enum: string }
  | { derived: true }
  | { type: string; args: P21Value[] };

export interface P21Part {
  type: string;
  args: P21Value[];
}

export interface P21Entity {
  id: number;
  parts: P21Part[];
}

export interface P21File {
  header: P21Part[];
  entities: P21Entity[];
}

type ErrorCode =
  | 'S14-HEADER'
  | 'S14-SYNTAX'
  | 'S14-DUPID'
  | 'S14-REF';

type TokenKind =
  | 'word'
  | 'number'
  | 'string'
  | 'enum'
  | 'ref'
  | 'symbol'
  | 'eof';

interface Token {
  kind: TokenKind;
  value: string;
  line: number;
}

interface Reference {
  id: number;
  line: number;
}

interface ValueFrame {
  args: P21Value[];
  state: 'first' | 'value' | 'separator';
}

class P21Error extends Error {
  constructor(
    readonly code: ErrorCode,
    readonly line: number,
    message: string,
  ) {
    super(`שורה ${line}: ${message}`);
    this.name = 'P21Error';
  }
}

class Lexer {
  private pos = 0;
  private line = 1;

  private readonly numberPattern =
    /[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[Ee][+-]?\d+)?/y;

  private readonly wordPattern =
    /[A-Za-z_][A-Za-z0-9_]*/y;

  private readonly enumPattern =
    /\.[A-Za-z_][A-Za-z0-9_]*\./y;

  private readonly refPattern = /#\d+/y;

  constructor(private readonly text: string) {}

  private syntax(message: string): never {
    throw new P21Error(
      'S14-SYNTAX',
      this.line,
      message,
    );
  }

  private advance(): string {
    const ch = this.text[this.pos++];

    if (ch === '\r') {
      this.line++;
    } else if (
      ch === '\n' &&
      this.text[this.pos - 2] !== '\r'
    ) {
      this.line++;
    }

    return ch;
  }

  private skipTrivia(): void {
    while (this.pos < this.text.length) {
      const ch = this.text[this.pos];

      if (/\s/.test(ch)) {
        this.advance();
        continue;
      }

      if (this.text.startsWith('/*', this.pos)) {
        this.pos += 2;

        while (
          this.pos < this.text.length &&
          !this.text.startsWith('*/', this.pos)
        ) {
          this.advance();
        }

        if (this.pos >= this.text.length) {
          this.syntax('הערה אינה סגורה');
        }

        this.pos += 2;
        continue;
      }

      break;
    }
  }

  private match(pattern: RegExp): string | null {
    pattern.lastIndex = this.pos;

    const result = pattern.exec(this.text);

    if (!result) {
      return null;
    }

    this.pos = pattern.lastIndex;
    return result[0];
  }

  next(): Token {
    this.skipTrivia();

    const line = this.line;

    if (this.pos >= this.text.length) {
      return { kind: 'eof', value: '', line };
    }

    const ch = this.text[this.pos];

    // סמני המעטפת אינם שמות יישויות רגילים.
    for (const marker of [
      'END-ISO-10303-21',
      'ISO-10303-21',
    ]) {
      if (
        this.text
          .slice(this.pos, this.pos + marker.length)
          .toUpperCase() === marker
      ) {
        this.pos += marker.length;

        return {
          kind: 'word',
          value: marker,
          line,
        };
      }
    }

    if (ch === "'") {
      this.pos++;

      const chunks: string[] = [];

      while (this.pos < this.text.length) {
        const current = this.advance();

        if (current === "'") {
          if (this.text[this.pos] === "'") {
            this.pos++;
            chunks.push("'");
            continue;
          }

          return {
            kind: 'string',
            value: chunks.join(''),
            line,
          };
        }

        if (current !== '\r' && current !== '\n') {
          chunks.push(current);
        }
      }

      this.syntax('מחרוזת אינה סגורה');
    }

    if (ch === '"') {
      this.syntax('ערכים בינאריים אינם נתמכים');
    }

    if ('(),;=$*'.includes(ch)) {
      this.pos++;

      return {
        kind: 'symbol',
        value: ch,
        line,
      };
    }

    if (ch === '#') {
      const value = this.match(this.refPattern);

      if (value === null) {
        this.syntax('מזהה יישות אינו תקין');
      }

      return {
        kind: 'ref',
        value: value.slice(1),
        line,
      };
    }

    if (ch === '.') {
      const value = this.match(this.enumPattern);

      if (value !== null) {
        return {
          kind: 'enum',
          value: value.slice(1, -1).toUpperCase(),
          line,
        };
      }
    }

    if (/[0-9.+-]/.test(ch)) {
      const value = this.match(this.numberPattern);

      if (value === null) {
        this.syntax('מספר אינו תקין');
      }

      const following = this.text[this.pos] ?? '';

      if (
        following !== '' &&
        /[A-Za-z0-9_.+-]/.test(following)
      ) {
        this.syntax('מספר אינו תקין');
      }

      if (!Number.isFinite(Number(value))) {
        this.syntax('מספר אינו סופי');
      }

      return {
        kind: 'number',
        value,
        line,
      };
    }

    const word = this.match(this.wordPattern);

    if (word !== null) {
      return {
        kind: 'word',
        value: word.toUpperCase(),
        line,
      };
    }

    this.syntax(`תו בלתי צפוי: ${ch}`);
  }
}

class Parser {
  private readonly lexer: Lexer;
  private current: Token;

  private readonly ids = new Set<number>();
  private readonly references: Reference[] = [];
  private readonly duplicates: Reference[] = [];

  constructor(text: string) {
    this.lexer = new Lexer(text);
    this.current = this.lexer.next();
  }

  private error(
    code: ErrorCode,
    message: string,
    line = this.current.line,
  ): never {
    throw new P21Error(code, line, message);
  }

  private syntax(message: string): never {
    return this.error('S14-SYNTAX', message);
  }

  private is(
    kind: TokenKind,
    value?: string,
  ): boolean {
    return (
      this.current.kind === kind &&
      (value === undefined ||
        this.current.value === value)
    );
  }

  private take(): Token {
    const token = this.current;
    this.current = this.lexer.next();
    return token;
  }

  private expect(
    kind: TokenKind,
    value?: string,
  ): Token {
    if (!this.is(kind, value)) {
      this.syntax(
        `צפוי ${value ?? kind}, התקבל ${
          this.current.value || 'סוף קובץ'
        }`,
      );
    }

    return this.take();
  }

  private marker(name: string): void {
    if (!this.is('word', name)) {
      this.error(
        'S14-HEADER',
        `חסר סמן המעטפת ${name}`,
      );
    }

    this.take();
    this.expect('symbol', ';');
  }

  private readId(token: Token): number {
    const id = Number(token.value);

    if (!Number.isSafeInteger(id) || id < 0) {
      this.error(
        'S14-SYNTAX',
        'מזהה יישות אינו מספר שלם בטוח',
        token.line,
      );
    }

    return id;
  }

  private readType(): string {
    const token = this.expect('word');

    if (!/^[A-Z_][A-Z0-9_]*$/.test(token.value)) {
      this.error(
        'S14-SYNTAX',
        'שם סוג אינו תקין',
        token.line,
      );
    }

    return token.value;
  }

  // מחסנית מפורשת במקום קריאות רקורסיביות.
  private readArgs(): P21Value[] {
    this.expect('symbol', '(');

    const root: P21Value[] = [];

    const stack: ValueFrame[] = [
      { args: root, state: 'first' },
    ];

    const append = (value: P21Value): void => {
      const frame = stack[stack.length - 1];

      frame.args.push(value);
      frame.state = 'separator';
    };

    const descend = (args: P21Value[]): void => {
      // רשימת השורש אינה נחשבת לקינון.
      if (stack.length > 2000) {
        this.syntax('עומק קינון גדול מ-2000');
      }

      stack.push({
        args,
        state: 'first',
      });
    };

    while (stack.length > 0) {
      const frame = stack[stack.length - 1];

      if (frame.state === 'separator') {
        if (this.is('symbol', ',')) {
          this.take();
          frame.state = 'value';
          continue;
        }

        if (this.is('symbol', ')')) {
          this.take();
          stack.pop();
          continue;
        }

        this.syntax('צפוי פסיק או סוגר ימני');
      }

      if (this.is('symbol', ')')) {
        if (frame.state !== 'first') {
          this.syntax('חסר ערך לאחר פסיק');
        }

        this.take();
        stack.pop();
        continue;
      }

      const token = this.current;

      switch (token.kind) {
        case 'number':
          append(Number(this.take().value));
          break;

        case 'string':
          append(this.take().value);
          break;

        case 'enum':
          append({
            enum: this.take().value,
          });
          break;

        case 'ref': {
          const id = this.readId(this.take());

          this.references.push({
            id,
            line: token.line,
          });

          append({ ref: id });
          break;
        }

        case 'word': {
          const type = this.readType();

          this.expect('symbol', '(');

          const args: P21Value[] = [];

          append({ type, args });
          descend(args);
          break;
        }

        case 'symbol': {
          if (token.value === '$') {
            this.take();
            append(null);
            break;
          }

          if (token.value === '*') {
            this.take();
            append({ derived: true });
            break;
          }

          if (token.value === '(') {
            this.take();

            const args: P21Value[] = [];

            append(args);
            descend(args);
            break;
          }

          this.syntax(
            `ערך בלתי צפוי: ${token.value}`,
          );
        }

        default:
          this.syntax('חסר ערך או סוגר ימני');
      }
    }

    return root;
  }

  private readPart(): P21Part {
    const type = this.readType();
    const args = this.readArgs();

    return { type, args };
  }

  private readEntity(): P21Entity {
    const token = this.expect('ref');
    const id = this.readId(token);

    if (this.ids.has(id)) {
      this.duplicates.push({
        id,
        line: token.line,
      });
    } else {
      this.ids.add(id);
    }

    this.expect('symbol', '=');

    const parts: P21Part[] = [];

    if (this.is('symbol', '(')) {
      this.take();

      if (this.is('symbol', ')')) {
        this.syntax('יישות מורכבת אינה יכולה להיות ריקה');
      }

      while (!this.is('symbol', ')')) {
        parts.push(this.readPart());
      }

      this.expect('symbol', ')');
    } else {
      parts.push(this.readPart());
    }

    this.expect('symbol', ';');

    return { id, parts };
  }

  parse(): P21File {
    const header: P21Part[] = [];
    const entities: P21Entity[] = [];

    this.marker('ISO-10303-21');
    this.marker('HEADER');

    while (!this.is('word', 'ENDSEC')) {
      if (
        this.is('eof') ||
        this.is('word', 'DATA') ||
        this.is('word', 'END-ISO-10303-21')
      ) {
        this.error(
          'S14-HEADER',
          'מקטע HEADER אינו שלם',
        );
      }

      header.push(this.readPart());
      this.expect('symbol', ';');
    }

    this.marker('ENDSEC');
    this.marker('DATA');

    while (!this.is('word', 'ENDSEC')) {
      if (
        this.is('eof') ||
        this.is('word', 'END-ISO-10303-21')
      ) {
        this.error(
          'S14-HEADER',
          'מקטע DATA אינו שלם',
        );
      }

      entities.push(this.readEntity());
    }

    this.marker('ENDSEC');
    this.marker('END-ISO-10303-21');

    if (!this.is('eof')) {
      this.syntax('תוכן נוסף לאחר סיום הקובץ');
    }

    // בדיקות מזהים והפניות רק לאחר השלמת התחביר.
    if (this.duplicates.length > 0) {
      const duplicate = this.duplicates[0];

      this.error(
        'S14-DUPID',
        `מזהה יישות כפול: #${duplicate.id}`,
        duplicate.line,
      );
    }

    for (const reference of this.references) {
      if (!this.ids.has(reference.id)) {
        this.error(
          'S14-REF',
          `הפניה ליישות שאינה קיימת: #${reference.id}`,
          reference.line,
        );
      }
    }

    return { header, entities };
  }
}

// בדיקת סמן הפתיחה בלי לפרש תוכן שאינו Part 21.
function hasOpeningMarker(text: string): boolean {
  let pos = 0;

  while (pos < text.length) {
    if (/\s/.test(text[pos])) {
      pos++;
      continue;
    }

    if (text.startsWith('/*', pos)) {
      const end = text.indexOf('*/', pos + 2);

      if (end < 0) {
        // המנתח ידווח על הערה שאינה סגורה.
        return true;
      }

      pos = end + 2;
      continue;
    }

    break;
  }

  return (
    text
      .slice(pos, pos + 12)
      .toUpperCase() === 'ISO-10303-21'
  );
}

export function parseP21(
  text: string,
): Result<P21File> {
  if (!hasOpeningMarker(text)) {
    return fail(
      'S14-HEADER',
      'הקובץ אינו מתחיל בסמן ISO-10303-21',
    );
  }

  try {
    return ok(new Parser(text).parse());
  } catch (error: unknown) {
    if (error instanceof P21Error) {
      return fail(error.code, error.message);
    }

    throw error;
  }
}

export function typeCounts(
  f: P21File,
): Record<string, number> {
  const counts: Record<string, number> = {};

  for (const entity of f.entities) {
    for (const part of entity.parts) {
      const previous =
        Object.prototype.hasOwnProperty.call(
          counts,
          part.type,
        )
          ? counts[part.type]
          : 0;

      Object.defineProperty(counts, part.type, {
        value: previous + 1,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
  }

  return counts;
}

export function sectionProfiles(
  f: P21File,
): { id: number; type: string; name: string }[] {
  const result: {
    id: number;
    type: string;
    name: string;
  }[] = [];

  for (const entity of f.entities) {
    if (entity.parts.length !== 1) {
      continue;
    }

    const part = entity.parts[0];

    if (!part.type.startsWith('SECTION_PROFILE_')) {
      continue;
    }

    result.push({
      id: entity.id,
      type: part.type,
      name:
        typeof part.args[1] === 'string'
          ? part.args[1]
          : '',
    });
  }

  return result.sort((a, b) => a.id - b.id);
}

function isFiniteNumber(
  value: unknown,
): value is number {
  return (
    typeof value === 'number' &&
    Number.isFinite(value)
  );
}

export function cartesianPoints(
  f: P21File,
): Map<number, [number, number, number]> {
  const points =
    new Map<number, [number, number, number]>();

  for (const entity of f.entities) {
    if (entity.parts.length !== 1) {
      continue;
    }

    const part = entity.parts[0];

    if (part.type !== 'CARTESIAN_POINT') {
      continue;
    }

    const coords = part.args[1];

    if (!Array.isArray(coords)) {
      continue;
    }

    if (coords.length !== 2 && coords.length !== 3) {
      continue;
    }

    const x = coords[0];
    const y = coords[1];
    const z = coords.length === 2 ? 0 : coords[2];

    if (
      !isFiniteNumber(x) ||
      !isFiniteNumber(y) ||
      !isFiniteNumber(z)
    ) {
      continue;
    }

    points.set(entity.id, [x, y, z]);
  }

  return points;
}
