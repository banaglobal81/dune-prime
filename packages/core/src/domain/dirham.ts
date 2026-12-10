/** The dirham's fixed rate to the US dollar. Used only to show a dollar figure beside a price. */
export const AED_PER_USD = 3.6725;

/** US cents for an amount in fils. */
export const usdCentsOfFils = (fils: number) => Math.round(fils / AED_PER_USD);
