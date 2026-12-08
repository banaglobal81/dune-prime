/**
 * Server components only. Read at build time (like the Google button): whether the account page
 * shows an empty "My stay cards" section. The stay cards and terms pages are always linked.
 */
export const vouchersOnSale = () => Boolean(process.env.STRIPE_SECRET_KEY);
