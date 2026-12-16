
// הנחות: שמות תלויי רישיות; רווח לפני סוגר פונקציה מותר.
// קודי EXG המפורשים בחוזה גוברים על הקידומת הכללית S6.
// ערכים ידועים נבדקים גם כאשר אינם בשימוש.

import { ok, fail } from '../kernel';
import type { Result } from '../kernel';

export interface ExprDef {
  name: string;
  expr: string;
}

export type EvalFn = (
  src: string,
  vars: Readonly<Record<string, number>>
) => number;

export interface GraphResult {
  order: string[];
  values: Record<string, number>;
  deps: Record<string, string[]>;
}

export function identsOf(
  expr: string,
  funcs: readonly string[]
): string[] {
  const functions = new Set(funcs);
  const seen = new Set<string>();
  const out: string[] = [];

  // מספרים נצרכים לפני מזהים, לרבות כתיב מדעי.
  const token =
    /(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?|[A-Za-z_\u0590-\u05FF][A-Za-z0-9_.\u0590-\u05FF]*/g;

  let match: RegExpExecArray | null;

  while ((match = token.exec(expr)) !== null) {
    const value = match[0];

    if (!/^[A-Za-z_\u0590-\u05FF]/.test(value)) {
      continue;
    }

    if (
      functions.has(value) &&
      /^\s*\(/.test(expr.slice(token.lastIndex))
    ) {
      continue;
    }

    if (!seen.has(value)) {
      seen.add(value);
      out.push(value);
    }
  }

  return out;
}

// תור עדיפויות לפי אינדקס ההגדרה המקורי.
class IndexHeap {
  private readonly data: number[] = [];

  get size(): number {
    return this.data.length;
  }

  push(value: number): void {
    const a = this.data;
    let i = a.length;

    a.push(value);

    while (i > 0) {
      const p = Math.floor((i - 1) / 2);

      if (a[p] <= value) break;

      a[i] = a[p];
      i = p;
    }

    a[i] = value;
  }

  pop(): number {
    const a = this.data;
    const root = a[0];
    const last = a.pop();

    if (last === undefined) {
      throw new Error('תור פנימי ריק');
    }

    if (a.length === 0) return root;

    let i = 0;

    while (true) {
      const left = i * 2 + 1;
      const right = left + 1;

      if (left >= a.length) break;

      const child =
        right < a.length && a[right] < a[left]
          ? right
          : left;

      if (a[child] >= last) break;

      a[i] = a[child];
      i = child;
    }

    a[i] = last;

    return root;
  }
}

function owns(
  obj: Readonly<Record<string, unknown>>,
  key: string
): boolean {
  return Object.prototype.hasOwnProperty.call(obj, key);
}

// כתיבה בטוחה גם לשמות כגון __proto__.
function put<T>(
  obj: Record<string, T>,
  key: string,
  value: T
): void {
  Object.defineProperty(obj, key, {
    value,
    enumerable: true,
    writable: true,
    configurable: true
  });
}

interface WalkFrame {
  node: number;
  next: number;
}

// איתור רכיבים קשירים היטב ללא רקורסיה.
function componentsOf(
  edges: readonly number[][],
  reverse: readonly number[][]
): {
  component: Int32Array;
  sizes: number[];
} {
  const n = edges.length;
  const seen = new Uint8Array(n);
  const finish: number[] = [];

  for (let start = 0; start < n; start++) {
    if (seen[start]) continue;

    seen[start] = 1;

    const stack: WalkFrame[] = [
      { node: start, next: 0 }
    ];

    while (stack.length > 0) {
      const top = stack[stack.length - 1];

      if (top.next >= edges[top.node].length) {
        finish.push(top.node);
        stack.pop();
        continue;
      }

      const next = edges[top.node][top.next++];

      if (!seen[next]) {
        seen[next] = 1;
        stack.push({ node: next, next: 0 });
      }
    }
  }

  const component = new Int32Array(n);
  component.fill(-1);

  const sizes: number[] = [];

  for (let i = finish.length - 1; i >= 0; i--) {
    const start = finish[i];

    if (component[start] !== -1) continue;

    const id = sizes.length;
    let size = 0;

    component[start] = id;

    const stack = [start];

    while (stack.length > 0) {
      const node = stack.pop()!;
      size++;

      for (const next of reverse[node]) {
        if (component[next] !== -1) continue;

        component[next] = id;
        stack.push(next);
      }
    }

    sizes.push(size);
  }

  return { component, sizes };
}

// בחירת המעגל הראשון לפי סדר ההגדרות והתלויות.
function firstCycle(
  edges: readonly number[][],
  reverse: readonly number[][]
): number[] {
  const { component, sizes } =
    componentsOf(edges, reverse);

  let start = -1;

  for (let i = 0; i < edges.length; i++) {
    if (
      sizes[component[i]] > 1 ||
      edges[i].includes(i)
    ) {
      start = i;
      break;
    }
  }

  if (start === -1) return [];

  const id = component[start];
  const seen = new Uint8Array(edges.length);

  seen[start] = 1;

  const stack: WalkFrame[] = [
    { node: start, next: 0 }
  ];

  while (stack.length > 0) {
    const top = stack[stack.length - 1];

    if (top.next >= edges[top.node].length) {
      stack.pop();
      continue;
    }

    const next = edges[top.node][top.next++];

    if (component[next] !== id) continue;

    if (next === start) {
      return [...stack.map(frame => frame.node), start];
    }

    if (!seen[next]) {
      seen[next] = 1;
      stack.push({ node: next, next: 0 });
    }
  }

  return [];
}

export function resolveGraph(
  defs: readonly ExprDef[],
  known: Readonly<Record<string, number>>,
  evalFn: EvalFn,
  funcs: readonly string[]
): Result<GraphResult> {
  const n = defs.length;
  const index = new Map<string, number>();

  const validName =
    /^[A-Za-z_\u0590-\u05FF][A-Za-z0-9_.\u0590-\u05FF]*$/;

  for (let i = 0; i < n; i++) {
    const name = defs[i].name;

    if (!validName.test(name)) {
      return fail(
        'EXG-NAME',
        `שם הגדרה לא תקין: ${name}`
      );
    }

    if (index.has(name)) {
      return fail(
        'EXG-DUP',
        `הגדרה כפולה בשם ${name}`
      );
    }

    if (owns(known, name)) {
      return fail(
        'EXG-SHADOW',
        `ההגדרה ${name} מתנגשת עם ערך ידוע`
      );
    }

    index.set(name, i);
  }

  const vars: Record<string, number> =
    Object.create(null);

  for (const name of Object.getOwnPropertyNames(known)) {
    const value = known[name];

    if (!Number.isFinite(value)) {
      return fail(
        'EXG-NUM',
        `הערך הידוע ${name} אינו מספר סופי`
      );
    }

    vars[name] = value;
  }

  const deps: Record<string, string[]> = {};
  const values: Record<string, number> = {};

  const edges: number[][] =
    Array.from({ length: n }, () => []);

  const reverse: number[][] =
    Array.from({ length: n }, () => []);

  const indegree = new Int32Array(n);
  const missing = new Set<string>();

  // בניית הגרף ואיסוף כל השמות החסרים.
  for (let i = 0; i < n; i++) {
    const def = defs[i];
    const names = identsOf(def.expr, funcs);

    put(deps, def.name, names);

    for (const name of names) {
      const dependency = index.get(name);

      if (dependency !== undefined) {
        edges[i].push(dependency);
        reverse[dependency].push(i);
        indegree[i]++;
      } else if (!owns(known, name)) {
        missing.add(name);
      }
    }
  }

  if (missing.size > 0) {
    return fail(
      'EXG-UNDEF',
      `מזהים לא מוגדרים: ${[...missing].join(', ')}`
    );
  }

  // מיון טופולוגי יציב בשיטת Kahn.
  const ready = new IndexHeap();
  const sorted: number[] = [];

  for (let i = 0; i < n; i++) {
    if (indegree[i] === 0) ready.push(i);
  }

  while (ready.size > 0) {
    const node = ready.pop();

    sorted.push(node);

    for (const next of reverse[node]) {
      indegree[next]--;

      if (indegree[next] === 0) {
        ready.push(next);
      }
    }
  }

  if (sorted.length !== n) {
    const cycle = firstCycle(edges, reverse);

    const path = cycle
      .map(i => defs[i].name)
      .join(' → ');

    return fail(
      'EXG-CYCLE',
      `תלות מעגלית: ${path}`
    );
  }

  // החישוב מתחיל רק לאחר אימות הגרף כולו.
  const order: string[] = [];

  for (const i of sorted) {
    const def = defs[i];
    let value: number;

    try {
      value = evalFn(def.expr, vars);
    } catch (error: unknown) {
      const message =
        error instanceof Error
          ? error.message
          : typeof error === 'string'
            ? error
            : 'שגיאה לא מזוהה';

      return fail(
        'EXG-EVAL',
        `שגיאה בחישוב ${def.name}: ${message}`
      );
    }

    if (!Number.isFinite(value)) {
      return fail(
        'EXG-EVAL',
        `חישוב ${def.name} החזיר ערך שאינו סופי`
      );
    }

    vars[def.name] = value;
    put(values, def.name, value);
    order.push(def.name);
  }

  return ok({ order, values, deps });
}

export function dependentsOf(
  defs: readonly ExprDef[],
  name: string,
  funcs: readonly string[]
): string[] {
  const reverse = new Map<string, string[]>();

  for (const def of defs) {
    for (const dependency of identsOf(def.expr, funcs)) {
      const list = reverse.get(dependency);

      if (list === undefined) {
        reverse.set(dependency, [def.name]);
      } else {
        list.push(def.name);
      }
    }
  }

  const seen = new Set<string>([name]);
  const queue: string[] = [name];
  const out: string[] = [];

  // מעבר איטרטיבי גם כאשר הגרף מעגלי.
  for (let i = 0; i < queue.length; i++) {
    for (const next of reverse.get(queue[i]) ?? []) {
      if (seen.has(next)) continue;

      seen.add(next);
      queue.push(next);
      out.push(next);
    }
  }

  return out.sort();
}
