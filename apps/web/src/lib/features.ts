/**
 * The full production calculation — assembly rules, parts list, cutting,
 * edge band and hardware — is hidden until the company's contract covers it
 * (owner's decision). Without it MAKAM is a pricing tool: sheet materials by
 * area × the price list's coefficient. Turn it on with
 * NEXT_PUBLIC_PRODUCTION_DETAILS=1 at build time (public: it only shows or hides UI).
 */
export const PRODUCTION_DETAILS = process.env.NEXT_PUBLIC_PRODUCTION_DETAILS === "1";
