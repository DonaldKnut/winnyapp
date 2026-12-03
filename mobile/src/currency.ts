export const mobileCurrencies = ["USD", "GBP", "EUR", "NGN", "GHS", "KES", "CAD", "AUD"] as const;

const locales: Record<string, string> = {
  USD: "en-US",
  GBP: "en-GB",
  EUR: "en-IE",
  NGN: "en-NG",
  GHS: "en-GH",
  KES: "en-KE",
  CAD: "en-CA",
  AUD: "en-AU"
};

export function formatMoney(amount: number, currency = "USD") {
  const code = mobileCurrencies.some((item) => item === currency) ? currency : "USD";
  return new Intl.NumberFormat(locales[code], { style: "currency", currency: code }).format(amount);
}
