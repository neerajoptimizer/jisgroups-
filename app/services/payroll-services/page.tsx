import Link from "@/components/PageLink";
import {
  ArrowDown,
  ArrowRight,
  Banknote,
  Building2,
  Calculator,
  CheckCircle2,
  ClipboardCheck,
  FileSpreadsheet,
  Phone,
  ReceiptIndianRupee,
  UserRoundPlus,
  Users,
  Wallet,
} from "lucide-react";
import { ContactLink } from "@/components/ContactLink";
import { EnquiryForm } from "@/components/EnquiryForm";
import { JsonLd } from "@/components/JsonLd";
import { ClientMarquee, Faq, HeroQuoteCard, OtherServices, PageHero, SectionHeading, TrustPoints } from "@/components/sections";
import { WhatsAppIcon } from "@/components/WhatsApp";
import { buildMetadata, serviceSchema } from "@/lib/seo";
import { getService } from "@/lib/services";
import { site } from "@/lib/site";

/**
 * Payroll is the one service where JIS pays the client's own employees instead of deploying staff,
 * so it does not use the staffing page (ServiceDetail). Its copy is in lib/services.ts.
 */
const service = getService("payroll-services")!;
const path = `/services/${service.slug}`;

export const generateMetadata = () =>
  buildMetadata({
    title: "Payroll Services in India — Salary Processing & Payment",
    description:
      "Transfer your monthly salary fund to JIS and we pay your employees in their bank accounts. Salary sheet, salary slips and payment report. Proposal in 24 hours.",
    path,
    image: service.image,
    keywords: [
      service.keyword,
      "payroll services company",
      "payroll services in India",
      "payroll outsourcing",
      "salary processing services",
      "payroll services in Noida",
      "payroll services in Delhi NCR",
    ],
  });

const heroPoints = [
  "One transfer from you, every employee paid",
  "Nothing is paid until you approve the salary sheet",
  "Proposal in 24 hours, with full cost structure",
];

/** `sends` labels the arrow to the next step. */
const fundFlow = [
  { icon: Building2, title: "Your business", text: "Approves the salary sheet and transfers the total to JIS.", sends: "Salary fund" },
  { icon: Wallet, title: "JIS", text: "Checks the fund, pays each salary and sends you the payment report.", sends: "Salaries" },
  { icon: Users, title: "Your employees", text: "Get their salary in their own bank accounts." },
];

/** In the order of `service.roles`. */
const includedIcons = [Calculator, ClipboardCheck, Banknote, ReceiptIndianRupee, FileSpreadsheet, UserRoundPlus];

const comparison = [
  {
    name: "Payroll Services",
    fit: "Choose this if you already have your own team.",
    rows: [
      ["Employees", "On your rolls"],
      ["Hiring & replacements", "Done by you"],
      ["Salaries", "Paid by JIS from the fund you transfer"],
      ["You pay", "The salary fund and a service charge"],
    ],
  },
  {
    name: "Manpower Outsourcing",
    fit: "Choose this if you need people to work at your site.",
    rows: [
      ["Employees", "On JIS rolls, working at your site"],
      ["Hiring & replacements", "Done by JIS"],
      ["Salaries", "Paid by JIS, with PF and ESIC handled"],
      ["You pay", "One monthly invoice, based on attendance"],
    ],
    href: "/services/manpower-outsourcing-services",
  },
];

/** The path of the money, from the client's transfer to the employees' accounts. */
function FundFlow() {
  return (
    <div className="rounded-3xl bg-ink-900 p-6 sm:p-8">
      <h3 className="text-lg font-bold text-white">How your fund becomes salaries</h3>
      <ol className="mt-6">
        {fundFlow.map((step) => (
          <li key={step.title}>
            <div className={`flex items-start gap-4 rounded-2xl p-4 ${step.icon === Wallet ? "bg-brand-600" : "border border-white/10 bg-white/5"}`}>
              <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${step.icon === Wallet ? "bg-white text-brand-600" : "bg-brand-600 text-white"}`}>
                <step.icon className="h-5 w-5" aria-hidden="true" />
              </span>
              <div>
                <p className="font-semibold text-white">{step.title}</p>
                <p className={`mt-1 text-sm ${step.icon === Wallet ? "text-white/90" : "text-white/65"}`}>{step.text}</p>
              </div>
            </div>
            {step.sends && (
              <p className="flex items-center gap-2 py-3 pl-7 text-sm font-semibold text-white/85">
                <ArrowDown className="h-5 w-5 text-brand-500" aria-hidden="true" /> {step.sends}
              </p>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

export default function PayrollServicesPage() {
  return (
    <>
      <JsonLd data={serviceSchema({ name: service.name, description: service.summary, path })} />
      <PageHero
        eyebrow="Our Services"
        title="Payroll Services for Every Business"
        subtitle={service.summary}
        crumbs={[
          { name: "Services", path: "/services" },
          { name: service.name, path },
        ]}
        aside={
          <HeroQuoteCard
            dark
            title="Get a payroll quote"
            note="Response in 24 hours"
            source={`service-${service.slug}`}
            defaultService={service.name}
            businessQuote
            staffLabel="Number of employees"
          />
        }
      >
        <div className="mb-8">
          <ul className="space-y-3">
            {heroPoints.map((point) => (
              <li key={point} className="flex items-start gap-2 text-sm font-medium text-white sm:text-base">
                <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-brand-500" aria-hidden="true" />
                {point}
              </li>
            ))}
          </ul>
          <ContactLink action="call" service={service.name} placement="service-hero" href={site.phoneHref} className="btn-ghost mt-6">
            <Phone className="h-4 w-4" aria-hidden="true" /> Call {site.phone}
          </ContactLink>
        </div>
      </PageHero>

      {/* Overview */}
      <section className="section">
        <div className="container-x grid gap-12 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <p className="eyebrow">Overview</p>
            <h2 className="h2 mt-3">
              You send one fund.
              <br />
              Every employee gets paid.
            </h2>
            <div className="lead mt-6 space-y-5">
              {service.intro.map((p) => (
                <p key={p.slice(0, 40)}>{p}</p>
              ))}
            </div>
            <div className="mt-10">
              <TrustPoints items={service.highlights} />
            </div>
          </div>
          <aside className="lg:col-span-5">
            <FundFlow />
            <a href={site.phoneHref} className="mt-6 flex items-center justify-center gap-2 rounded-xl bg-ink-50 py-3 text-sm font-semibold text-ink-900">
              <Phone className="h-4 w-4 text-brand-600" /> Prefer to talk? {site.phone}
            </a>
            <a href={site.whatsappHref} target="_blank" rel="noopener noreferrer" className="mt-3 flex items-center justify-center gap-2 rounded-xl bg-[#25D366] py-3 text-sm font-semibold text-white">
              <WhatsAppIcon className="h-4 w-4" /> Chat on WhatsApp
            </a>
          </aside>
        </div>
      </section>

      {/* What the service covers */}
      <section className="section bg-ink-950">
        <div className="container-x">
          <SectionHeading light eyebrow="What we do" title="What's included in payroll" text="The monthly salary work, from attendance to the final report." />
          <ul className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {service.roles.map((item, i) => {
              const ItemIcon = includedIcons[i];
              return (
                <li key={item.title} className="rounded-2xl border border-white/10 bg-white/5 p-6">
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-600 text-white">
                    <ItemIcon className="h-5 w-5" aria-hidden="true" />
                  </span>
                  <h3 className="mt-5 text-lg font-bold text-white">{item.title}</h3>
                  <p className="mt-2 text-sm text-white/65">{item.text}</p>
                </li>
              );
            })}
          </ul>
        </div>
      </section>

      {/* Benefits + process */}
      <section className="section">
        <div className="container-x grid gap-14 lg:grid-cols-2">
          <div>
            <p className="eyebrow">Benefits</p>
            <h2 className="h2 mt-3 text-balance">Salary day without the extra work</h2>
            <div className="mt-8 grid gap-5 sm:grid-cols-2">
              {service.benefits.map((b) => (
                <div key={b.title} className="card">
                  <CheckCircle2 className="h-6 w-6 text-brand-600" aria-hidden="true" />
                  <h3 className="mt-4 font-bold">{b.title}</h3>
                  <p className="mt-1 text-sm text-ink-500">{b.text}</p>
                </div>
              ))}
            </div>
          </div>
          <div>
            <p className="eyebrow">How it works</p>
            <h2 className="h2 mt-3 text-balance">Your part and ours, step by step</h2>
            <ol className="relative mt-8 space-y-6 border-l-2 border-brand-100 pl-8">
              {service.process.map((p, i) => (
                <li key={p} className="relative">
                  <span className="absolute top-0 -left-[45px] flex h-8 w-8 items-center justify-center rounded-full bg-brand-600 text-sm font-bold text-white">
                    {i + 1}
                  </span>
                  <p className="pt-1 font-medium text-ink-900">{p}</p>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <ClientMarquee title="Organisations that trust JIS" />

      {/* Payroll or outsourcing */}
      <section className="section">
        <div className="container-x">
          <SectionHeading
            eyebrow="Which one do you need?"
            title="Payroll services or manpower outsourcing?"
            text="JIS pays the salaries in both. The difference is whose employees they are."
          />
          <div className="mt-12 grid gap-6 lg:grid-cols-2">
            {comparison.map((option) => (
              <div key={option.name} className={`flex flex-col rounded-2xl border-2 p-6 sm:p-8 ${option.href ? "border-ink-100" : "border-brand-600"}`}>
                <h3 className="text-xl font-bold">{option.name}</h3>
                <p className="mt-1 text-ink-500">{option.fit}</p>
                <dl className="mt-6 flex-1 divide-y divide-ink-100 border-y border-ink-100">
                  {option.rows.map(([label, value]) => (
                    <div key={label} className="grid gap-1 py-3 sm:grid-cols-[11rem_1fr] sm:gap-4">
                      <dt className="text-sm text-ink-500">{label}</dt>
                      <dd className="text-sm font-semibold text-ink-900">{value}</dd>
                    </div>
                  ))}
                </dl>
                {option.href ? (
                  <Link href={option.href} className="btn mt-6 self-start border border-ink-100 text-ink-900 hover:border-ink-900">
                    See manpower outsourcing <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <ContactLink href="#quote" action="quote" service={service.name} placement="service-comparison" className="btn-primary mt-6 self-start">
                    Get a payroll quote <ArrowRight className="h-4 w-4" />
                  </ContactLink>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      <Faq faqs={service.faqs} title="Payroll services: FAQs" />
      <OtherServices current={service.slug} />

      <section id="final-quote" className="section scroll-mt-28 bg-brand-600">
        <div className="container-x max-w-3xl">
          <h2 className="h2 text-white">Want JIS to run your payroll? Get your proposal in 24 hours</h2>
          <p className="mt-3 mb-8 text-white/85">Tell us how many employees you pay and where you are based.</p>
          <EnquiryForm variant="red" businessQuote staffLabel="Number of employees" defaultService={service.name} source={`service-${service.slug}-quote`} />
        </div>
      </section>
    </>
  );
}
