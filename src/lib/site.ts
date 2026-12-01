// Business details shown across the site. Change them here.
export const SITE = {
  brand: "Imports by Wilphil",
  product: "Duty Calculator",
  whatsapp: "254724577131",
  whatsappDisplay: "+254 724 577 131",
  email: "info@importsbywilphil.com",
  stockUrl: "https://importsbywilphil.netlify.app",
  crspUrl: "https://www.kra.go.ke/images/publications/New-CRSP---July-2025.xlsx",
  reportPrice: "KES 299",
};

export interface Plan { id: string; name: string; price: number; period: string; days: number | null; bestFor: string; popular?: boolean }

/** Paid plans shown when the free calculations run out. Prices in KES. */
export const PLANS: Plan[] = [
  { id: "DAY", name: "Day Pass", price: 250, period: "24 hours", days: 1, bestFor: "Checking a few cars today" },
  { id: "YEAR", name: "Yearly", price: 1000, period: "a year", days: 365, bestFor: "Regular importers and consultants", popular: true },
  { id: "LIFETIME", name: "Lifetime", price: 4990, period: "life", days: null, bestFor: "Dealers and agents" },
];

export const whatsappLink = (text?: string) =>
  `https://wa.me/${SITE.whatsapp}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
