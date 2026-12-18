# HANDOFF-CODEX — מצב אחרי שילוב Studio 4.0 (גרסה 1.145.0)

## מה בוצע
מיזוג תלת-כיווני (בסיס 1.141.0 / שלנו 1.144.0 / Codex 4.0). **אין לדרוס** את הריפו מ-ZIP; עבדו מעל הענף `claude/steel-1-97-0-full-test-1lezzs` (גיבוי: תג `backup-pre-4.0` ו-bundle).
- התנגשויות שנפתרו: `purlins.ts`/`generate.ts` — נלקח המימוש של Codex (הארכה לפי פורלין); `detail.ts` — תיקון תמוכות RS שלנו (במקום regex) ו-`targetOf` משולב (`rootOn` של מישורי עזר + `member:` של Codex); `tests/modules.mjs` — איחוד.
- לא נלקחו: `playwright.config.ts` (CHROME_BIN סביבתי), `qa4/`, `vendor/`, קבצי הדגמה, `changes-40.patch`.

## נוסף בצד Claude מאז 1.141 (חובה לשמר)
`connector/studioContract.ts` (בעלות/הקשר/השפעה/החלה אטומית), `Project.detailOwner`, מישורי עזר (`CustomDetail.planes`, `rootOn`), תיקון תמוכות RS, שער NC1 (`nc1Gate`/`verifyNc1`), `siteOwner`. ראו `docs/user-guide.md` 1.141–1.144.

## ממשקים משותפים — כללים
שינוי ב-`CustomDetail`, `assignDetail`, מפתחות אתר, מזהי חלקים, קודי QA — רק בתיאום (ראו חוזה האינטגרציה בחבילת ה-handoff). מתכונים חדשים בסטודיו חייבים לשמור `generate()` דטרמיניסטי.

## שינויי מנוע של Codex הדורשים תשומת לב
- `solid.ts`: cope לא משפיע על מעטפת הפרופיל + `splitCopeSeams` — נבדק: 7/9 פרויקטי דוגמה זהים בבייטים (מוצקים, NC1).
- `weldContact.ts`: אורך ריתוך משולש-תמיכה↔פלטה בתושבת פטה מותאמת 120→330 מ"מ (דורש אישור הנדסי).
- `detail.ts`: `ev` שומר את השגיאה הראשונה (`??=`); דגל `horizontalBrace` על פרט = שער אתר ספציפי לאגד B (מנוגד ל"גנרי בלבד"; מומלץ להחליף בתנאי התאמה גנרי).
- `clash.ts`: דגימת משולשים לאלמנטים עם cope.

## פערים פתוחים (לא נטען שהושלמו)
R1–R3 לא הוכחו מאפס בכלים הגנריים (יצירה/שינוי חתכים/העתקה/שרטוטים); סולבר אילוצים (Coincident…Center) ושמירה פרמטרית לשינוי חתך; סימולציית הרכבה; השוואת OpenCascade (לא נבדקה, אין החלפת מנוע); מטריצת 479 רשומות — רק 56 הוערכו (22 עברו/23 חלקיות/11 חסרות). ראו `docs/studio4/KAYAN-4.0-TRACKER.html`.

## בדיקות
`npm run test:smoke`, `npm run test:mod -- connections`, `npm run test:full` — תוצאות הרצת השילוב בהודעת המסירה ובקומיט.
