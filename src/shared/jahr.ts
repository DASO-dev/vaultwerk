/** Liegt das Jahr in einem Bereich, den jemand meinen kann? */
export const jahrPasst = (iso: string): boolean => /^(?:19|20|21)\d\d-/.test(iso)
