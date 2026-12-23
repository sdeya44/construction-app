/** FLINK (T120): writeLinked מבדיל בין "אין קישור" לבין "הכתיבה נכשלה" (ידית קובץ מדומה) */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { linkToFile, retryLinked, writeLinked } from '../src/persist/fileLink';
import { newProject } from '../src/model/defaults';

type Fail = 'none' | 'denied' | 'create' | 'write' | 'close';
const handle = (mode: { fail: Fail }) => ({
  name: 'x.ksp.json',
  queryPermission: async () => (mode.fail === 'denied' ? 'prompt' : 'granted'),
  createWritable: async () => {
    if (mode.fail === 'create') throw new Error('create');
    return {
      write: async () => { if (mode.fail === 'write') throw new Error('write'); },
      close: async () => { if (mode.fail === 'close') throw new Error('close'); },
    };
  },
});
const project = () => { const p = newProject(); p.id = `T-${Math.random()}`; return p; };
const link = async (p: ReturnType<typeof project>, mode: { fail: Fail }) => {
  vi.stubGlobal('window', { showSaveFilePicker: async () => handle(mode) });
  return linkToFile(p);
};
afterEach(() => vi.unstubAllGlobals());

describe('writeLinked', () => {
  it('FLINK-01: בלי קישור — none', async () => { expect(await writeLinked(project())).toBe('none'); });
  it('FLINK-02: כתיבה מצליחה — ok, ו-linkToFile מחזיר שם ותוצאה', async () => {
    const p = project();
    expect(await link(p, { fail: 'none' })).toEqual({ name: 'x.ksp.json', result: 'ok' });
    expect(await writeLinked(p)).toBe('ok');
  });
  for (const fail of ['denied', 'create', 'write', 'close'] as const) {
    it(`FLINK-03: כשל (${fail}) — failed`, async () => {
      const p = project(), mode = { fail: 'none' as Fail };
      await link(p, mode);
      mode.fail = fail;
      expect(await writeLinked(p)).toBe('failed');
    });
  }
  it('FLINK-04: כשל כבר בקישור הראשון — linkToFile מחזיר failed', async () => {
    expect(await link(project(), { fail: 'write' })).toEqual({ name: 'x.ksp.json', result: 'failed' });
  });
});

describe('retryLinked', () => {
  it('FLINK-05: מבקש הרשאה מחדש וכותב', async () => {
    const p = project(); let perm = 'granted';
    vi.stubGlobal('window', { showSaveFilePicker: async () => ({ ...handle({ fail: 'none' }), queryPermission: async () => perm, requestPermission: async () => (perm = 'granted') }) });
    await linkToFile(p); perm = 'prompt';
    expect(await writeLinked(p)).toBe('failed');
    expect(await retryLinked(p)).toBe('ok');
  });
});
