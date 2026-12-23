/** כללי מספור מהדורות — משותף לפקודות (`commands.ts`), למיגרציה (`migrate.ts`) ולשחזור גרסה */
export const nextRev = (r: string) => (/^[A-Y]$/.test(r) ? String.fromCharCode(r.charCodeAt(0) + 1) : `${r}1`);
