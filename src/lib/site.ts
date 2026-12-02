// Business details shown across the site. Change them here.
export const SITE = {
  brand: "Imports by Wilphil",
  product: "Duty Calculator",
  whatsapp: "254724577131",
  whatsappDisplay: "+254 724 577 131",
  email: "info@importsbywilphil.com",
  /** Wilphil's main website. */
  website: "https://importsbywilphil.co.ke",
  websiteDisplay: "importsbywilphil.co.ke",
  stockUrl: "https://importsbywilphil.co.ke",
  crspUrl: "https://www.kra.go.ke/images/publications/New-CRSP---July-2025.xlsx",
  reportPrice: "KES 299",
};

export interface Plan { id: string; name: string; price: number; period: string; days: number | null; bestFor: string; popular?: boolean }

/** Paid plans shown when the free calculations run out. Prices in KES. */
export const PLANS: Plan[] = [
  { id: "DAY", name: "Day Pass", price: 200, period: "24 hours", days: 1, bestFor: "Checking a few cars today" },
  { id: "MONTH", name: "Monthly", price: 500, period: "30 days", days: 30, bestFor: "Shopping for your next car", popular: true },
  { id: "YEAR", name: "Yearly", price: 2000, period: "a year", days: 365, bestFor: "Dealers, agents and regular importers" },
]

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
