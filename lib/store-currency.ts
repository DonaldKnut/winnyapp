export const storeCurrencies = [
  { code: "USD", label: "US Dollar" },
  { code: "GBP", label: "British Pound" },
  { code: "EUR", label: "Euro" },
  { code: "NGN", label: "Nigerian Naira" },
  { code: "GHS", label: "Ghanaian Cedi" },
  { code: "KES", label: "Kenyan Shilling" },
  { code: "CAD", label: "Canadian Dollar" },
  { code: "AUD", label: "Australian Dollar" }
] as const;

const currencyLocales: Record<string, string> = {
  USD: "en-US",
  GBP: "en-GB",
  EUR: "en-IE",
  NGN: "en-NG",
  GHS: "en-GH",
  KES: "en-KE",
  CAD: "en-CA",
  AUD: "en-AU"
};

export function formatCurrency(amount: number, currency = "USD"): string {
  const safeCurrency = storeCurrencies.some((option) => option.code === currency) ? currency : "USD";
  return new Intl.NumberFormat(currencyLocales[safeCurrency], {
    style: "currency",
    currency: safeCurrency
  }).format(amount);
}
