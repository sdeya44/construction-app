import { detailPresets } from '../geometry/detail';
import { BUILTIN_RECIPES, KNEE_FIN_RECIPE_ID, STRUT_FIN_RECIPE_ID, STRUT_END_RECIPE_ID, STRUT_WELD_RECIPE_ID, CLEAT_RUN_RECIPE_ID, CLEAT_PLATE_RECIPE_ID, CLEAT_STAND_RECIPE_ID, LOCK_PLATE_RECIPE_ID, SIDE_RECIPE_ID, EAVE_RECIPE_ID, BASE_EMBEDDED_RECIPE_ID, BASE_BOLTED_RECIPE_ID } from '../geometry/convRecipes';
import type { CustomDetail } from '../model/types';
import { BEAM_SPLICE_BOLTED_RECIPE_ID, PURLIN_SPLICE_RECIPE_ID } from '../geometry/spliceRecipes';

/** פרט מובנה → המתכון המקביל (פרט סטודיו שקול) */
export const BUILTIN_TO_RECIPE: Record<string, string> = { 'knee.fin': KNEE_FIN_RECIPE_ID, 'strut.fin': STRUT_FIN_RECIPE_ID, 'strut.endplate': STRUT_END_RECIPE_ID, 'strut.weld': STRUT_WELD_RECIPE_ID, 'cleat.run': CLEAT_RUN_RECIPE_ID, 'cleat.plate': CLEAT_PLATE_RECIPE_ID, 'cleat.stand': CLEAT_STAND_RECIPE_ID, 'lock.plate': LOCK_PLATE_RECIPE_ID, 'side.endplate': SIDE_RECIPE_ID, 'eave.split': EAVE_RECIPE_ID, 'base.embedded': BASE_EMBEDDED_RECIPE_ID, 'base.bolted': BASE_BOLTED_RECIPE_ID, 'psplice.plate': PURLIN_SPLICE_RECIPE_ID, 'bsplice.bolted': BEAM_SPLICE_BOLTED_RECIPE_ID };
/** פרט מובנה בלי מתכון שקול → פרט ספרייה דומה כנקודת פתיחה (לא שקול) */
export const BUILTIN_TO_PRESET: Record<string, string> = { 'eave.single': 'lib-extended-end', 'ridge.endplate': 'lib-extended-end', 'portal.finH': 'lib-fin-web', 'portal.finV': 'lib-fin-web', 'roofx.gusset': 'preset-plate-plate', 'roofx.rod': 'preset-flange', 'wallx.gusset': 'preset-plate-plate', 'knee.angle': 'preset-flange', 'knee.flange': 'preset-flange', 'base.pile': 'lib-flush-end', 'bsplice.welded': 'lib-flush-end', 'lock.tongue': 'preset-fin' };

/** נקודת פתיחה לסטודיו לפרט מובנה (`knee.fin`…): מתכון שקול, או פרט ספרייה דומה; אחרת null (סטודיו ריק) */
export function builtinStartDraft(detail: string, title: string): CustomDetail | null {
  const rid = BUILTIN_TO_RECIPE[detail];
  const mk = rid ? BUILTIN_RECIPES[rid] : undefined;
  if (!mk) {
    const pid = BUILTIN_TO_PRESET[detail];
    const pr = pid ? detailPresets().find((x) => x.id === pid) : undefined;
    return pr ? { ...structuredClone(pr), id: `cd-${Date.now().toString(36)}`, name: `${title} (נקודת פתיחה דומה — לא שקול למובנה)` } : null;
  }
  return { ...structuredClone(mk()), id: `cd-${Date.now().toString(36)}`, name: `${title} (מבוסס על המובנה)` };
}
