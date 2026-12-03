// Business details shown across the site. Change them here.
export const SITE = {
  brand: "Imports by Wilphil",
  product: "Duty Calculator",
  whatsapp: "254724577131",
  whatsappDisplay: "+254 724 577 131",
  email: "info@importsbywilphil.co.ke",
  /** Wilphil's main website. */
  website: "https://importsbywilphil.co.ke",
  websiteDisplay: "importsbywilphil.co.ke",
  stockUrl: "https://importsbywilphil.co.ke",
  crspUrl: "https://www.kra.go.ke/images/publications/New-CRSP---July-2025.xlsx",
  reportPrice: "KES 299",
};

export interface Plan {
  id: string; name: string; price: number; period: string; days: number | null; bestFor: string;
  /** One line of sales copy under the price. */
  pitch: string;
  /** "Most popular" or "Best value". */
  badge?: string;
  /** How much this pass saves, shown as a highlight. */
  save?: string;
  popular?: boolean;
}

const perDay = (price: number, days: number) => Math.ceil(price / days);

/** The three passes on sale. Prices in KES. */
export const PLANS: Plan[] = [
  { id: "DAY", name: "Day Pass", price: 200, period: "24 hours", days: 1, bestFor: "Auction day, or a quick shortlist",
    pitch: "Unlimited checks for 24 hours. Run every car on the auction list before you bid." },
  { id: "MONTH", name: "Monthly", price: 350, period: "30 days", days: 30, bestFor: "Shopping for your next car", popular: true, badge: "Most popular",
    pitch: `Unlimited checks for 30 days, under KES ${perDay(350, 30)} a day. Time to shortlist, compare and buy without the meter running.`,
    save: `Save KES ${(200 * 30 - 350).toLocaleString("en-KE")} vs daily passes` },
  { id: "YEAR", name: "Yearly", price: 2000, period: "a year", days: 365, bestFor: "Dealers, agents and regular importers", badge: "Best value",
    pitch: `Unlimited checks all year, about KES ${perDay(2000, 365)} a day. Quote every customer's car in seconds.`,
    save: `Save ${Math.round((1 - 2000 / (350 * 12)) * 100)}% vs monthly: KES ${(350 * 12 - 2000).toLocaleString("en-KE")}` },
];

/** Not a card: offered in one line under the passes. */
export const LIFETIME: Plan = {
  id: "LIFETIME", name: "Lifetime", price: 4999, period: "life", days: null, bestFor: "Pay once, never again",
  pitch: "Pay once and check every car, forever.",
};

/** Every pass the admin can switch on. */
export const ALL_PLANS: Plan[] = [...PLANS, LIFETIME];
export const whatsappLink = (text?: string) =>
  `https://wa.me/${SITE.whatsapp}${text ? `?text=${encodeURIComponent(text)}` : ""}`;

/** What Wilphil does after the duty: shown on the landing page, the estimate and the dashboard. */
export interface Service { id: string; title: string; body: string; cta: string; web: string; message: (car?: string) => string }
export const SERVICES: Service[] = [
  {
    id: "port", title: "Clearing and port charges",
    body: "KPA port fees, shipping line charges, clearing agent and KEBS inspection, quoted for your car before it lands.",
    cta: "Get a port and clearing quote", web: "Our clearing service",
    message: (car) => `Hi Wilphil, please quote the clearing and port charges${car ? ` for ${car}` : ""} at Mombasa.`,
  },
  {
    id: "clear", title: "Customs clearance",
    body: "Already bought the car? We lodge the entry, pay KRA, clear it at Mombasa and handle NTSA registration and plates.",
    cta: "Ask us to clear my car", web: "How clearance works",
    message: (car) => `Hi Wilphil, I'd like you to clear ${car ?? "my car"} at the port. Can we talk about the process and the cost?`,
  },
  {
    id: "import", title: "Import a specific car",
    body: "Tell us the make, model, year and budget. We find it at auction in Japan, the UK or Singapore, check it, ship it and deliver it road-ready.",
    cta: "Import this car with Wilphil", web: "See cars in stock",
    message: (car) => `Hi Wilphil, I'd like to import ${car ?? "a car"}. Can you find one and quote the full landed cost?`,
  },
];
