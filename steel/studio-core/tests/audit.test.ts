/** AUD: ביקורת מחבר מול כללי התקן המזוקקים (knowledge/rules.json) */
import { describe, expect, it } from 'vitest';
import { createEngineStudio, memoryStorage } from '../engine-adapter';
import { auditBuild, maxNormalClearance } from '../audit';
import rules from '../../knowledge/rules.json';

describe('AUD ביקורת תקן', () => {
  it('AUD-01 rules.json: מינימומי מרווחים לפי טבלה 3.3 וכל קבוצה נושאת מקור וסטטוס', () => {
    const s = (rules as any).spacing;
    expect([s.min.e1, s.min.e2, s.min.p1, s.min.p2]).toEqual([1.2, 1.2, 2.2, 2.4]);
    for (const k of ['spacing', 'holeClearance', 'bolts', 'gamma', 'steel', 'fillet']) {
      expect((rules as any)[k].source).toBeTruthy(); expect(['verified', 'assumed', 'open']).toContain((rules as any)[k].status);
    }
    expect((rules as any).nationalAnnex.status).toBe('assumed'); expect((rules as any).nationalAnnex.usedRecommended.gM2).toBe((rules as any).gamma.gM2);
    expect((rules as any).bolts.grades['8.8']).toEqual([640, 800]);
    expect((rules as any).steel.grades.S355.fu).toBe(490);
  });
  it('AUD-02 מרווח קדח רגיל לפי טבלה 11 (כולל הערה e ל-M12/M14)', () => {
    expect(maxNormalClearance(12)).toBe(2); expect(maxNormalClearance(12, false)).toBe(1);
    expect(maxNormalClearance(16)).toBe(2); expect(maxNormalClearance(20)).toBe(2); expect(maxNormalClearance(27)).toBe(3);
  });
  it('AUD-03 סריקת כל המחברים × מפגשים: אין שגיאות מרווחי קצה/בורגים בספרייה; M12 d+2 לא נתפס כקדח חריג', () => {
    const a = createEngineStudio(memoryStorage()); const bad: string[] = []; let n = 0;
    for (const j of a.listJoints()) for (const c of a.listConnectors(j.id).filter((x) => x.fits)) {
      const f = auditBuild(a.build(j.id, a.getConnector(c.id)!)); n++;
      expect(f.filter((x) => x.rule === 'HOLE_CLEARANCE' && c.id === 'lib-seat')).toEqual([]);
      for (const x of f) if (x.severity === 'error') bad.push(c.id + ':' + x.rule + ':' + x.message);
    }
    expect(n).toBeGreaterThan(20); expect(bad).toEqual([]);
  });
  it('AUD-04 עותק ה-skill של rules.json זהה למקור (knowledge/rules.json)', async () => {
    const fs = await import('fs'); expect(fs.readFileSync('skills/steel-connector-expert/references/rules.json', 'utf8')).toBe(fs.readFileSync('knowledge/rules.json', 'utf8'));
  });
});
