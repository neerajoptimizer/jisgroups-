import { getGallery } from "./site";

export interface LandingPageContent {
  slug: string;
  serviceName: string;
  metaTitle: string;
  description: string;
  highlight: string;
  headlineRest: string;
  intro: string;
  bullets: string[];
  formTitle: string;
  staffLabel: string;
  trustTitle: string;
  servicesTitle: string;
  roles: { title: string; text: string; href?: string }[];
  benefitsTitle: string;
  benefits: { title: string; text: string }[];
  stepsTitle: string;
  steps: { title: string; text: string }[];
  photos: { src: string; alt: string }[];
  faqTitle: string;
  faqs: { q: string; a: string }[];
  finalTitle: string;
  industriesTitle: string;
  industries: string[];
  relatedServices?: { label: string; href: string }[];
}

/** As written below: `photos` names the preferred gallery photos, picked from the gallery when the page renders. */
type LandingPageSource = Omit<LandingPageContent, "photos"> & { photos: string[] };

function servicePhotos(filenames: string[]) {
  const gallery = getGallery();
  const preferred = filenames
    .map((filename) => gallery.find((image) => image.src === `/images/gallery/${filename}.jpg`))
    .filter((image): image is (typeof gallery)[number] => Boolean(image));
  // The gallery is editable in the CMS. Use only current entries, filling any
  // removed service photos with other available images.
  return [...preferred, ...gallery.filter((image) => !preferred.some((item) => item.src === image.src))].slice(0, 4);
}

/** Copy and section content from the final desktop/mobile CRO previews. */
const landingPages: LandingPageSource[] = [
  {
    slug: "security-guard-services",
    serviceName: "Security Guard Services",
    metaTitle: "Security Guard Services for Companies in Delhi NCR",
    description:
      "Police-verified, trained and uniformed security guards for companies in Delhi NCR. JIS handles hiring, wages, PF, ESIC and replacements. Get a proposal in 24 hours.",
    highlight: "Security Guard Services",
    headlineRest: "for Companies",
    intro:
      "Police-verified, trained and uniformed guards for your site. JIS handles hiring, wages, PF, ESIC and replacements.",
    bullets: [
      "Proposal in 24 hours, with full cost structure",
      "Absent guard replaced before the shift starts",
      "No placement fee",
    ],
    formTitle: "Get a security guard quote",
    staffLabel: "Guards required",
    trustTitle: "A private security agency trusted by 36+ organisations",
    servicesTitle: "Security manpower services for every post",
    roles: [
      { title: "Security guards", text: "Access control, visitor entry, patrolling and material checks" },
      { title: "Security supervisors", text: "Rosters, shift briefings and incident reports" },
      { title: "Lady security guards", text: "Frisking, front desk and women’s safety duties" },
      { title: "Fire and safety marshals", text: "Fire watch, drills and evacuation support" },
    ],
    benefitsTitle: "Why companies choose our security guard agency",
    benefits: [
      {
        title: "No unmanned posts",
        text: "Relievers are planned into your contract, and no-shows are replaced before the shift starts",
      },
      { title: "Guards you can verify", text: "Identity, address and police checks done before deployment" },
      {
        title: "No PF or ESIC worries",
        text: "JIS handles wages and statutory dues, and shares compliance proofs every month",
      },
      { title: "One person to call", text: "Your own account manager, backed by a 24×7 operations desk" },
    ],
    stepsTitle: "Get security guards on site in 3 steps",
    steps: [
      { title: "Tell us your requirement", text: "Number of guards, city and shift timings" },
      { title: "Get your proposal in 24 hours", text: "Guard profiles, cost structure and a deployment plan" },
      { title: "Guards start within days", text: "Verified, trained and uniformed, with supervision in place" },
    ],
    photos: ["security-guards", "jis-team", "facility-staff", "housekeeping-team"],
    faqTitle: "Security guard services: your questions answered",
    faqs: [
      {
        q: "How much do security guard services cost?",
        a: "It depends on the number of guards, shift hours and site. Share these details and we send a proposal with the full cost structure within 24 hours.",
      },
      {
        q: "How soon can guards start?",
        a: "Usually within a few days of your work order, depending on the number of guards and the location.",
      },
      {
        q: "What happens if a guard does not turn up?",
        a: "Our 24×7 operations desk arranges a reliever for that shift.",
      },
      {
        q: "How do we compare security guard companies?",
        a: "Check guard verification, replacement support, supervision and compliance documents. Ask us for ours with your proposal.",
      },
    ],
    finalTitle: "Need security guards in Delhi NCR? Get your proposal in 24 hours",
    industriesTitle: "Security guards for offices, factories, hospitals and warehouses",
    industries: [
      "Corporate Offices", "Factories & Warehouses", "Hospitals", "Construction Sites",
      "Schools & Colleges", "Hotels & Resorts", "Malls", "Government",
    ],
  },
  {
    slug: "housekeeping-services",
    serviceName: "Housekeeping Services",
    metaTitle: "Commercial Housekeeping Services in Delhi NCR",
    description:
      "Trained, uniformed housekeeping teams for offices, hotels and institutions in Delhi NCR. Choose staff only or staff with machines and materials. Proposal in 24 hours.",
    highlight: "Commercial Housekeeping",
    headlineRest: "Services",
    intro:
      "Trained, uniformed teams with supervision and daily checklists. Take staff only, or staff with machines and cleaning materials.",
    bullets: [
      "Proposal in 24 hours, with full cost structure",
      "Absent staff replaced before the shift starts",
      "No placement fee",
    ],
    formTitle: "Get a housekeeping quote",
    staffLabel: "Staff required",
    trustTitle: "A housekeeping agency trusted by 36+ organisations",
    servicesTitle: "Office and corporate housekeeping services",
    roles: [
      { title: "Office housekeeping services", text: "Workstations, cabins, common areas and washrooms" },
      { title: "Hotel housekeeping", text: "Room attendants and public area cleaners" },
      { title: "Pantry and office assistants", text: "Tea and coffee service, pantry hygiene and meeting room setup" },
      { title: "Washroom attendants", text: "Frequent cleaning for malls, hospitals and busy offices" },
    ],
    benefitsTitle: "Why choose our housekeeping services company",
    benefits: [
      { title: "Cleaning you can check", text: "Area-wise schedules with daily checklists and supervisor sign-off" },
      { title: "Quality reviewed every month", text: "Monthly quality audits and feedback reviews with you" },
      { title: "No gaps when staff are absent", text: "No-shows are replaced before the shift starts" },
      { title: "Billed on attendance", text: "One invoice backed by attendance, with PF and ESIC handled by JIS" },
    ],
    stepsTitle: "Start office housekeeping in 3 steps",
    steps: [
      { title: "Tell us about your site", text: "Number of staff, city and areas to be cleaned" },
      { title: "Get your proposal in 24 hours", text: "Staff profiles, cost structure and a deployment plan" },
      { title: "Your team starts within days", text: "Verified, trained and uniformed, with supervision in place" },
    ],
    photos: ["table-cleaning", "cafeteria-cleaning", "office-sanitising", "pantry-staff"],
    faqTitle: "Housekeeping services: your questions answered",
    faqs: [
      {
        q: "How much do commercial housekeeping services cost?",
        a: "It depends on the number of staff, shift hours, your site, and whether you need machines and materials. We send the full cost structure within 24 hours.",
      },
      {
        q: "Do you bring cleaning materials and machines?",
        a: "Yes, if you want them. Choose staff only, or a full package with consumables, eco-friendly chemicals and machines.",
      },
      {
        q: "What do your housekeeping services include?",
        a: "Office cleaning, hotel housekeeping, pantry staff and hygiene support.",
      },
      {
        q: "How do we choose a housekeeping service provider?",
        a: "Check staff verification, training, replacement support and billing proof. We bill against attendance.",
      },
    ],
    finalTitle: "Need housekeeping staff in Delhi NCR? Get your proposal in 24 hours",
    industriesTitle: "Housekeeping for offices, hotels, schools and hospitals",
    industries: [
      "Corporate Offices", "Hotels & Resorts", "Schools & Colleges", "Hospitals",
      "Malls", "Factories & Warehouses", "Construction Sites", "Government",
    ],
  },
  {
    slug: "facility-management-services",
    serviceName: "Facility Management Services",
    metaTitle: "Facility Management & Manpower Services in Delhi NCR",
    description:
      "Front office, technical, admin and support staff under one contract in Delhi NCR. JIS manages the people, payroll and compliance. Get your manpower proposal in 24 hours.",
    highlight: "Facility Management & Manpower",
    headlineRest: "Services",
    intro:
      "Front office, technical, admin and support staff under one contract. JIS manages the people, payroll and compliance for you.",
    bullets: [
      "Proposal in 24 hours, with full cost structure",
      "One invoice for all your sites",
      "No placement fee",
    ],
    formTitle: "Get a manpower quote",
    staffLabel: "Staff required",
    trustTitle: "Manpower services trusted by 36+ organisations",
    servicesTitle: "Facility management services under one contract",
    roles: [
      { title: "Front office staff", text: "Reception, visitor handling and call management" },
      { title: "Technical staff", text: "Electricians, plumbers, HVAC technicians and lift operators" },
      { title: "Admin and office support", text: "Office assistants, pantry, data entry and mailroom staff" },
      { title: "Facility managers", text: "Daily operations, vendor coordination and SLA reporting" },
    ],
    relatedServices: [
      { label: "security guard services", href: "/services/security-guard-services" },
      { label: "housekeeping services", href: "/services/housekeeping-services" },
    ],
    benefitsTitle: "Why choose our facility management company",
    benefits: [
      { title: "One contract, one invoice", text: "Stop managing several vendors. Billing for all sites comes in one place" },
      { title: "See every site, every day", text: "Daily reports, attendance records and a monthly MIS" },
      { title: "Compliance handled", text: "JIS takes care of wages, PF and ESIC, and shares proofs every month" },
      { title: "Easy vendor change", text: "We plan the handover so your services keep running" },
    ],
    stepsTitle: "Set up facility management in 3 steps",
    steps: [
      { title: "Tell us your requirement", text: "Roles, number of staff and city" },
      { title: "Get your proposal in 24 hours", text: "Staff profiles, cost structure and a deployment plan" },
      { title: "Your team starts within days", text: "Verified, trained and uniformed, with supervision in place" },
    ],
    photos: ["jis-team", "facility-staff", "housekeeping-team", "pantry-staff"],
    faqTitle: "Facility management: your questions answered",
    faqs: [
      {
        q: "How much do facility management services cost?",
        a: "It depends on the roles, number of staff, shift hours and sites. Share your requirement and we send the full cost structure within 24 hours.",
      },
      {
        q: "What does facility management include?",
        a: "Front office, technical staff, admin support and a managed workforce with supervisors and daily reporting.",
      },
      {
        q: "Can you take over from our current vendor?",
        a: "Yes. We plan the handover so services keep running, and suitable staff already on your site can be absorbed after verification.",
      },
      {
        q: "How soon can staff start?",
        a: "Usually within a few days of your work order, depending on the number of staff and the location.",
      },
    ],
    finalTitle: "Need staff on site in Delhi NCR? Get your proposal in 24 hours",
    industriesTitle: "Manpower for offices, malls, hotels and warehouses",
    industries: [
      "Corporate Offices", "Malls", "Hotels & Resorts", "Factories & Warehouses",
      "Hospitals", "Schools & Colleges", "Construction Sites", "Government",
    ],
  },
];

export function getLandingPage(slug: string): LandingPageContent | undefined {
  const page = landingPages.find((p) => p.slug === slug);
  return page && { ...page, photos: servicePhotos(page.photos) };
}
