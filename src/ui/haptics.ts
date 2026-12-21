/** Вібровідгук. Працює на Android (Chrome); iPhone/Safari вібрацію з вебу не підтримує — там просто нічого не станеться. */
export const haptic = (pattern: number | number[]) => {
  try { navigator.vibrate?.(pattern); } catch { /* не підтримується */ }
};
export const tick = () => haptic(8);
export const grab = () => haptic(18);
export const good = () => haptic([18, 40, 28]);
export const bad = () => haptic([70, 40, 70]);
export const rollBuzz = () => haptic([12, 30, 12, 30, 12, 30, 24]);
