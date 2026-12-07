/**
 * Server components only. Read at build time: the menu link and indexing appear once the
 * server has a Stripe key (like the Google button).
 */
export const vouchersOnSale = () => Boolean(process.env.STRIPE_SECRET_KEY);
