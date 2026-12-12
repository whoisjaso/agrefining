// AG Refining business facts: the single source of truth for the public site.
//
// Every page, the footer, the contact page, the JSON-LD graph, the metadata,
// llms.txt, llms-full.txt, robots.txt, the Markdown copies and the Spanish
// pages read these values through scripts/build.mjs. Change a fact here and
// nowhere else. Each field is tagged in BUSINESS-INFORMATION-VERIFICATION.md
// as verified, or as waiting on the owner.
//
// Not covered: the serverless functions under /api and the private /desk and
// /owner apps keep their own copies of the phone and address.

/**
 * @typedef {Object} OpeningHours
 * @property {string[]} days    Schema.org day names.
 * @property {string} label     Human label, for example "Monday to Friday".
 * @property {string} opens     24-hour "HH:MM".
 * @property {string} closes    24-hour "HH:MM".
 * @property {string} display   Human range, for example "9:00 AM to 5:00 PM".
 */

/**
 * @typedef {Object} BusinessInfo
 * @property {string} name
 * @property {string} legalName
 * @property {string[]} alternateNames
 * @property {string} url                 Canonical origin, no trailing slash.
 * @property {{display: string, e164: string}} phone
 * @property {string} email
 * @property {{street: string, locality: string, region: string, postalCode: string, country: string, cityLine: string}} address
 * @property {{latitude: number, longitude: number}} geo
 * @property {OpeningHours[]} hours
 * @property {string} hoursLine
 * @property {string} landmark
 * @property {string} serviceArea
 * @property {string[]} languages
 * @property {{name: string, jobTitle: string, description: string}} owner
 * @property {{name: string}} founder
 * @property {string} category
 * @property {string[]} metals
 * @property {string} firstPublished      ISO date the current site first went live.
 */

/** @type {Readonly<BusinessInfo>} */
export const business = Object.freeze({
  name: "AG Refining",
  legalName: "AG Refining",
  alternateNames: ["Ag Refining", "AG Refining Houston"],
  url: "https://www.agrefining.com",
  phone: { display: "(281) 898-2719", e164: "+12818982719" },
  email: "dennis@agrefining.com",
  address: {
    street: "9125 Airport Blvd., Suite B-1",
    locality: "Houston",
    region: "TX",
    postalCode: "77061",
    country: "US",
    cityLine: "Houston, TX 77061"
  },
  // Map pin for the shop: the pin on the Google Business Profile listing (read Dec 7, 2026).
  // The static map images in /images are centred on this point; rebuild them if it changes.
  geo: { latitude: 29.6532837, longitude: -95.2542548 },
  // Hours match the verified Google Business Profile (set Nov 2026). Closed Sunday.
  hours: [
    { days: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"], label: "Monday to Friday", opens: "09:00", closes: "17:00", display: "9:00 AM to 5:00 PM" },
    { days: ["Saturday"], label: "Saturday", opens: "09:00", closes: "12:00", display: "9:00 AM to 12:00 PM" }
  ],
  hoursLine: "Monday to Friday 9:00 AM to 5:00 PM, Saturday 9:00 AM to 12:00 PM, closed Sunday",
  landmark: "on Airport Blvd. near William P. Hobby Airport in southeast Houston",
  serviceArea: "Greater Houston Metro Area",
  languages: ["English", "Spanish"],
  owner: { name: "Dennis Stevens", jobTitle: "Owner", description: "Owner of AG Refining in Houston. He runs the family business built by his father, founder John Stevens." },
  founder: { name: "John Stevens" },
  category: "Precious metals buying and recovery",
  metals: ["Gold", "Silver", "Platinum", "Palladium"],
  firstPublished: "2026-07-30"
});

// Stable identifiers for the JSON-LD entity graph. Never change these once
// they are live: search engines and AI systems key the business on them.
export const entityIds = Object.freeze({
  organization: `${business.url}/#organization`,
  business: `${business.url}/#business`,
  website: `${business.url}/#website`,
  owner: `${business.url}/about#dennis-stevens`
});
