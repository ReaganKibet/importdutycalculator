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

export const whatsappLink = (text?: string) =>
  `https://wa.me/${SITE.whatsapp}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
