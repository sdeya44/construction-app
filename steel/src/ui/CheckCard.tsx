import { useMemo, useState } from 'react';
import type { CustomDetail } from '../model/types';
import type { DetailResult } from '../geometry/detail';
import { checkConn, CAPACITY_VERIFIED, type SteelGrade } from '../geometry/connCheck';

/** בדיקת חוזק ראשונית של המחבר מול עומס שהמשתמש מזין (גזירה V ומתיחה N). לא תכן, ולא אומתה מול נוסח התקן. */
export function CheckCard({ det, res }: { det: CustomDetail; res: DetailResult }) {
  const [V, setV] = useState('0'), [N, setN] = useState('0'), [steel, setSteel] = useState<SteelGrade>('S355');
  const c = useMemo(() => checkConn(det, res, { V: Number(V) || 0, N: Number(N) || 0, steel }), [det, res, V, N, steel]);
  const loaded = (Number(V) || 0) > 0 || (Number(N) || 0) > 0;
  const pct = (u: number) => (Number.isFinite(u) ? `${Math.round(u * 100)}%` : '∞');
  return (
    <details className="ss-card p6-chk" data-testid="p6-chk">
      <summary data-testid="p6-chk-sum">בדיקת חוזק ראשונית{loaded ? ` · ניצולת מרבית ${pct(c.maxUtil)} · ${c.ok ? 'עובר' : 'לא עובר'}` : ' · הזינו עומס'}</summary>
      <div className="p6-chk-in">
        <label>גזירה V (ק״נ)<input className="inp mono" dir="ltr" inputMode="decimal" data-testid="p6-chk-v" value={V} onChange={(e) => setV(e.target.value)} /></label>
        <label>מתיחה N (ק״נ)<input className="inp mono" dir="ltr" inputMode="decimal" data-testid="p6-chk-n" value={N} onChange={(e) => setN(e.target.value)} /></label>
        <label>פלדה<select className="inp" data-testid="p6-chk-steel" value={steel} onChange={(e) => setSteel(e.target.value as SteelGrade)}><option>S235</option><option>S275</option><option>S355</option></select></label>
      </div>
      {loaded && <table className="p6-chk-t" data-testid="p6-chk-table"><tbody>
        {c.rows.map((r) => <tr key={r.id} className={r.util > 1 ? 'bad' : r.util > 0.85 ? 'warn' : ''} title={r.note}><td>{r.label}</td><td dir="ltr">{r.demand}/{r.capacity} ק״נ</td><td dir="ltr"><b>{pct(r.util)}</b></td></tr>)}
      </tbody></table>}
      {c.warnings.map((w) => <p key={w} className="muted p6-chk-n">{w}</p>)}
      <p className="p6-chk-n" data-testid="p6-chk-note">בדיקה גסה ושמרנית: חלוקת עומס שווה בין הברגים, ללא מומנט, שפה מינימלית. {CAPACITY_VERIFIED ? '' : 'הנוסחאות לא אומתו מול נוסח התקן. '}אינה תכן ואינה אישור מהנדס.</p>
    </details>
  );
}
