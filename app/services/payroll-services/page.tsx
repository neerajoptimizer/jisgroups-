import { Fragment } from "react";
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
import { notFound } from "next/navigation";
import { ContactLink } from "@/components/ContactLink";
import { EnquiryForm } from "@/components/EnquiryForm";
import { JsonLd } from "@/components/JsonLd";
import { ClientMarquee, Faq, HeroQuoteCard, OtherServices, PageHero, SectionHeading, TrustPoints } from "@/components/sections";
import { WhatsAppIcon } from "@/components/WhatsApp";
import { buildMetadata, serviceSchema } from "@/lib/seo";
import { servicePageText, serviceSeo, type Service } from "@/lib/service-content";
import { getService } from "@/lib/services";
import { site } from "@/lib/site";

/**
 * Payroll is the one service where JIS pays the client's own employees instead of deploying staff,
 * so it does not use the staffing page (ServiceDetail). Admins edit its text at /admin → Service
 * pages; the built-in text is in lib/service-defaults.ts.
 */
const slug = "payroll-services";
const path = `/services/${slug}`;

export function generateMetadata() {
  const service = getService(slug);
  if (!service) return {};
  return buildMetadata({
    ...serviceSeo(service),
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
}

/** In the order of `service.flow`: the client, JIS (the highlighted step) and the employees. */
const flowIcons = [Building2, Wallet, Users];
/** In the order of the built-in `service.roles`. */
const includedIcons = [Calculator, ClipboardCheck, Banknote, ReceiptIndianRupee, FileSpreadsheet, UserRoundPlus];

/** The path of the money, from the client's transfer to the employees' accounts. */
function FundFlow({ service }: { service: Service }) {
  return (
    <div className="rounded-3xl bg-ink-900 p-6 sm:p-8">
      <h3 className="text-lg font-bold text-white">{service.flowTitle}</h3>
      <ol className="mt-6">
        {service.flow.map((step, i) => {
          const StepIcon = flowIcons[i] ?? CheckCircle2;
          const jis = i === 1;
          return (
            <li key={i}>
              <div className={`flex items-start gap-4 rounded-2xl p-4 ${jis ? "bg-brand-600" : "border border-white/10 bg-white/5"}`}>
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${jis ? "bg-white text-brand-600" : "bg-brand-600 text-white"}`}>
                  <StepIcon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                  <p className="font-semibold text-white">{step.title}</p>
                  <p className={`mt-1 text-sm ${jis ? "text-white/90" : "text-white/65"}`}>{step.text}</p>
                </div>
              </div>
              {step.sends && i < service.flow.length - 1 && (
                <p className="flex items-center gap-2 py-3 pl-7 text-sm font-semibold text-white/85">
                  <ArrowDown className="h-5 w-5 text-brand-500" aria-hidden="true" /> {step.sends}
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

export default function PayrollServicesPage() {
  const service = getService(slug);
  const outsourcing = getService("manpower-outsourcing-services");
  if (!service || !outsourcing) notFound();
  const text = servicePageText(service);
  const comparison = [
    { name: service.name, fit: service.payrollFit, rows: service.compare.map((row) => ({ label: row.label, value: row.payroll })) },
    {
      name: outsourcing.shortName,
      fit: service.outsourcingFit,
      rows: service.compare.map((row) => ({ label: row.label, value: row.outsourcing })),
      href: `/services/${outsourcing.slug}`,
    },
  ];
  return (
    <>
      <JsonLd data={serviceSchema({ name: service.name, description: service.summary, path })} />
      <PageHero
        eyebrow={text.heroEyebrow}
        title={text.heroTitle}
        subtitle={text.heroSubtitle}
        crumbs={[
          { name: "Services", path: "/services" },
          { name: service.name, path },
        ]}
        aside={
          <HeroQuoteCard
            dark
            title={text.formTitle}
            note="Response in 24 hours"
            source={`service-${service.slug}`}
            defaultService={service.name}
            businessQuote
            staffLabel={text.staffLabel}
          />
        }
      >
        <div className="mb-8">
          {service.heroPoints.length > 0 && (
            <ul className="mb-6 space-y-3">
              {service.heroPoints.map((point, i) => (
                <li key={i} className="flex items-start gap-2 text-sm font-medium text-white sm:text-base">
                  <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-brand-500" aria-hidden="true" />
                  {point}
                </li>
              ))}
            </ul>
          )}
          <ContactLink action="call" service={service.name} placement="service-hero" href={site.phoneHref} className="btn-ghost">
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
              {text.overviewTitle.split("\n").map((line, i) => (
                <Fragment key={i}>
                  {i > 0 && <br />}
                  {line}
                </Fragment>
              ))}
            </h2>
            <div className="lead mt-6 space-y-5">
              {text.intro.map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
            <div className="mt-10">
              <TrustPoints items={service.highlights} />
            </div>
          </div>
          <aside className="lg:col-span-5">
            <FundFlow service={service} />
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
          <SectionHeading light eyebrow="What we do" title={text.rolesTitle} text={text.rolesText} />
          <ul className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {service.roles.map((item, i) => {
              const ItemIcon = includedIcons[i] ?? CheckCircle2;
              return (
                <li key={i} className="rounded-2xl border border-white/10 bg-white/5 p-6">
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
            <h2 className="h2 mt-3 text-balance">{text.benefitsTitle}</h2>
            <div className="mt-8 grid gap-5 sm:grid-cols-2">
              {service.benefits.map((b, i) => (
                <div key={i} className="card">
                  <CheckCircle2 className="h-6 w-6 text-brand-600" aria-hidden="true" />
                  <h3 className="mt-4 font-bold">{b.title}</h3>
                  <p className="mt-1 text-sm text-ink-500">{b.text}</p>
                </div>
              ))}
            </div>
          </div>
          <div>
            <p className="eyebrow">How it works</p>
            <h2 className="h2 mt-3 text-balance">{text.processTitle}</h2>
            <ol className="relative mt-8 space-y-6 border-l-2 border-brand-100 pl-8">
              {service.process.map((p, i) => (
                <li key={i} className="relative">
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

      <ClientMarquee title={text.trustTitle} />

      {/* Payroll or outsourcing */}
      <section className="section">
        <div className="container-x">
          <SectionHeading eyebrow="Which one do you need?" title={service.compareTitle} text={service.compareText} />
          <div className="mt-12 grid gap-6 lg:grid-cols-2">
            {comparison.map((option) => (
              <div key={option.href ?? path} className={`flex flex-col rounded-2xl border-2 p-6 sm:p-8 ${option.href ? "border-ink-100" : "border-brand-600"}`}>
                <h3 className="text-xl font-bold">{option.name}</h3>
                <p className="mt-1 text-ink-500">{option.fit}</p>
                <dl className="mt-6 flex-1 divide-y divide-ink-100 border-y border-ink-100">
                  {option.rows.map(({ label, value }, i) => (
                    <div key={i} className="grid gap-1 py-3 sm:grid-cols-[11rem_1fr] sm:gap-4">
                      <dt className="text-sm text-ink-500">{label}</dt>
                      <dd className="text-sm font-semibold text-ink-900">{value}</dd>
                    </div>
                  ))}
                </dl>
                {option.href ? (
                  <Link href={option.href} className="btn mt-6 self-start border border-ink-100 text-ink-900 hover:border-ink-900">
                    See {option.name.toLowerCase()} <ArrowRight className="h-4 w-4" />
                  </Link>
                ) : (
                  <ContactLink href="#quote" action="quote" service={service.name} placement="service-comparison" className="btn-primary mt-6 self-start">
                    {text.formTitle} <ArrowRight className="h-4 w-4" />
                  </ContactLink>
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      <Faq faqs={text.faqs} title={text.faqTitle} />
      <OtherServices current={service.slug} />

      <section id="final-quote" className="section scroll-mt-28 bg-brand-600">
        <div className="container-x max-w-3xl">
          <h2 className="h2 text-white">{text.finalTitle}</h2>
          <p className="mt-3 mb-8 text-white/85">{text.finalText}</p>
          <EnquiryForm variant="red" businessQuote staffLabel={text.staffLabel} defaultService={service.name} source={`service-${service.slug}-quote`} />
        </div>
      </section>
    </>
  );
}
