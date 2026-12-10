/** The dirham's fixed rate to the US dollar. For the dollar figure of a price. */
export const AED_PER_USD = 3.6725;

/** US cents for an amount in fils. */
export const usdCentsOfFils = (fils: number) => Math.round(fils / AED_PER_USD);
