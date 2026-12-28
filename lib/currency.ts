// Prices are shown, and charged, in the currency of the country the event is in.
// Amounts are stored as hundredths of that currency (priceCents) for every country.
// Keep in step with my-app/lib/currency.ts.
const BY_COUNTRY: Record<string, string> = {
  IN: "INR", US: "USD", GB: "GBP", CA: "CAD", AU: "AUD", NZ: "NZD", SG: "SGD", AE: "AED", SA: "SAR",
  JP: "JPY", CN: "CNY", HK: "HKD", MY: "MYR", TH: "THB", CH: "CHF", SE: "SEK", NO: "NOK", DK: "DKK",
  ZA: "ZAR", BR: "BRL", MX: "MXN", NP: "NPR", LK: "LKR", BD: "BDT", PK: "PKR",
  AT: "EUR", BE: "EUR", DE: "EUR", ES: "EUR", FI: "EUR", FR: "EUR", GR: "EUR", IE: "EUR", IT: "EUR", NL: "EUR", PT: "EUR",
};

const SYMBOL: Record<string, string> = {
  INR: "₹", USD: "$", GBP: "£", CAD: "CA$", AUD: "A$", NZD: "NZ$", SGD: "S$", AED: "AED ", SAR: "SAR ",
  JPY: "¥", CNY: "CN¥", HKD: "HK$", MYR: "RM", THB: "฿", CHF: "CHF ", SEK: "SEK ", NOK: "NOK ", DKK: "DKK ",
  ZAR: "R", BRL: "R$", MXN: "MX$", NPR: "NPR ", LKR: "LKR ", BDT: "৳", PKR: "PKR ", EUR: "€",
};

/** INR when the country is unknown: that is what every older event was priced in. */
export const currencyOf = (country?: string | null) => BY_COUNTRY[String(country || "").toUpperCase()] || "INR";

export const symbolOf = (country?: string | null) => SYMBOL[currencyOf(country)];

/** money(49900, "IN") -> "₹499" */
export function money(cents: number | null | undefined, country?: string | null) {
  const locale = currencyOf(country) === "INR" ? "en-IN" : "en-US";
  return `${symbolOf(country)}${(Number(cents || 0) / 100).toLocaleString(locale, { maximumFractionDigits: 2 })}`;
}

// the payment gateway counts in the currency's smallest unit, and the yen has no hundredths
export const gatewayAmount = (cents: number, currency: string) => Math.round(currency === "JPY" ? cents / 100 : cents);
