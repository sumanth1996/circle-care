// Sprint 42, CC-334: what the website says about price. Every price on the site comes from here.

/**
 * The Care teams price, written exactly as it should read on the homepage (for example the amount and what it is
 * for). The Product Owner sets it before launch. While it is null, the Plans section and the cost answer say
 * "Price shared before launch" instead, so the site never shows a price nobody has agreed.
 */
export const CARE_TEAMS_PRICE: string | null = null;

/** Shown in place of the Care teams price until the Product Owner sets one. */
export const PRICE_PENDING = "Price shared before launch";

/** The Family plan during the pilot. Nothing is promised for after the pilot. */
export const FAMILY_PRICE = "$0";
export const FAMILY_PRICE_TERM = "during the pilot";

/** The Care teams price to show: the one the Product Owner set, or the placeholder while there is none. */
export function careTeamsPrice(price: string | null = CARE_TEAMS_PRICE): { text: string; set: boolean } {
  const p = price?.trim();
  return p ? { text: p, set: true } : { text: PRICE_PENDING, set: false };
}
