// Which bank details each country needs. The app draws its form from this list,
// so adding or changing a country needs no app release.
export type PayoutField = {
  key: string; label: string; placeholder?: string;
  digits?: boolean; // number keyboard
  account?: boolean; // the account number itself: typed twice, last 4 shown
  optional?: boolean;
  pattern: RegExp; error: string;
};

const digits = (key: string, label: string, min: number, max: number, extra: Partial<PayoutField> = {}): PayoutField => ({
  key, label, digits: true, ...extra,
  pattern: new RegExp(`^\\d{${min},${max}}$`),
  error: `${label} must be ${min === max ? min : `${min} to ${max}`} digits.`,
});

const accountNumber = digits("accountNumber", "Account number", 4, 18, { account: true });
const bankName: PayoutField = { key: "bankName", label: "Bank name", pattern: /^.{2,80}$/, error: "Enter the bank's name." };
const swift: PayoutField = {
  key: "swift", label: "SWIFT / BIC code", placeholder: "8 or 11 characters",
  pattern: /^[A-Z]{6}[A-Z0-9]{2}([A-Z0-9]{3})?$/, error: "Enter a valid SWIFT / BIC code.",
};
const iban: PayoutField = {
  key: "iban", label: "IBAN", account: true, pattern: /^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/, error: "Enter a valid IBAN.",
};
const address: PayoutField = {
  key: "address", label: "Your address", placeholder: "Street, city, postal code",
  pattern: /^.{8,160}$/, error: "Enter your full address. Banks ask for it on transfers from abroad.",
};
// for every country without its own format: an international wire
const WIRE: PayoutField[] = [
  bankName, swift,
  { key: "accountNumber", label: "Account number or IBAN", account: true, pattern: /^[A-Z0-9]{5,34}$/, error: "Enter a valid account number." },
  address,
];
const EUROPE: PayoutField[] = [iban, { ...swift, optional: true }, address];

const COUNTRIES: [string, string, PayoutField[]][] = [
  ["IN", "India", [
    digits("accountNumber", "Account number", 9, 18, { account: true }),
    { key: "ifsc", label: "IFSC code", placeholder: "SBIN0001234", pattern: /^[A-Z]{4}0[A-Z0-9]{6}$/, error: "Enter a valid 11-character IFSC code." },
  ]],
  ["US", "United States", [
    digits("routing", "Routing number", 9, 9),
    digits("accountNumber", "Account number", 4, 17, { account: true }),
    { key: "accountType", label: "Account type", placeholder: "Checking or Savings", pattern: /^(CHECKING|SAVINGS)$/i, error: "Enter Checking or Savings." },
    address,
  ]],
  ["GB", "United Kingdom", [digits("sortCode", "Sort code", 6, 6), digits("accountNumber", "Account number", 8, 8, { account: true }), address]],
  ["CA", "Canada", [digits("institution", "Institution number", 3, 3), digits("transit", "Transit number", 5, 5), digits("accountNumber", "Account number", 5, 12, { account: true }), address]],
  ["AU", "Australia", [digits("bsb", "BSB", 6, 6), digits("accountNumber", "Account number", 5, 10, { account: true }), address]],
  ["NZ", "New Zealand", [digits("accountNumber", "Account number (bank, branch, account, suffix)", 15, 16, { account: true }), address]],
  ["MX", "Mexico", [digits("accountNumber", "CLABE", 18, 18, { account: true }), address]],
  ...([
    ["AE", "United Arab Emirates"], ["AT", "Austria"], ["BE", "Belgium"], ["BR", "Brazil"], ["CH", "Switzerland"], ["DE", "Germany"],
    ["DK", "Denmark"], ["ES", "Spain"], ["FI", "Finland"], ["FR", "France"], ["GR", "Greece"], ["IE", "Ireland"], ["IT", "Italy"],
    ["NL", "Netherlands"], ["NO", "Norway"], ["PK", "Pakistan"], ["PT", "Portugal"], ["SA", "Saudi Arabia"], ["SE", "Sweden"],
  ] as const).map(([code, name]): [string, string, PayoutField[]] => [code, name, EUROPE]),
  ...([
    ["BD", "Bangladesh"], ["CN", "China"], ["HK", "Hong Kong"], ["JP", "Japan"], ["LK", "Sri Lanka"], ["MY", "Malaysia"],
    ["NP", "Nepal"], ["SG", "Singapore"], ["TH", "Thailand"], ["ZA", "South Africa"],
  ] as const).map(([code, name]): [string, string, PayoutField[]] => [code, name, WIRE]),
];

const OTHER: [string, string, PayoutField[]] = [
  "OTHER", "Other country",
  [{ key: "countryName", label: "Country", pattern: /^.{2,60}$/, error: "Enter your country." }, ...WIRE],
];

const ALL = [...COUNTRIES.sort((a, b) => a[1].localeCompare(b[1])), OTHER];

export const countryForms = () => ALL.map(([code, name, fields]) => ({
  code, name, fields: fields.map(({ pattern, error, ...field }) => field),
}));

// IBAN's own check: move the first four to the end, letters become numbers, remainder 97 is 1
function ibanOk(value: string) {
  let rest = 0;
  for (const c of value.slice(4) + value.slice(0, 4)) {
    for (const d of String(parseInt(c, 36))) rest = (rest * 10 + Number(d)) % 97;
  }
  return rest === 1;
}

/** Cleaned values, or a message saying what to correct. */
export function readPayout(country: unknown, input: any): { values: Record<string, string>; account: string } | string {
  const form = ALL.find(([code]) => code === country);
  if (!form) return "Choose your country.";
  const values: Record<string, string> = {};
  let account = "";
  for (const field of form[2]) {
    let value = String(input?.[field.key] ?? "").trim();
    const freeText = ["bankName", "address", "countryName"].includes(field.key);
    if (!freeText) value = value.replace(/[\s-]/g, "").toUpperCase();
    if (!value && field.optional) continue;
    if (!field.pattern.test(value) || (field.key === "iban" && !ibanOk(value))) return field.error;
    values[field.key] = value;
    if (field.account) account = value;
  }
  return { values, account };
}
