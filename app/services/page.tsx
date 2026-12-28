import Link from "@/components/PageLink";
import { ArrowRight } from "lucide-react";
import { CtaBand, HowItWorks, PageHero, SectionHeading, ServicesGrid, WhyChoose } from "@/components/sections";
import { listingSeo } from "@/lib/service-defaults";
import { getServices, getServicesListing } from "@/lib/services";
import { buildMetadata } from "@/lib/seo";

export const generateMetadata = () => buildMetadata({ ...listingSeo, path: "/services" });

export default function ServicesPage() {
  const text = getServicesListing();
  return (
    <>
      <PageHero
        eyebrow={text.heroEyebrow}
        title={text.heroTitle}
        subtitle={text.heroSubtitle}
        crumbs={[{ name: "Services", path: "/services" }]}
      />
      <section className="section">
        <div className="container-x">
          <ServicesGrid />
        </div>
      </section>

      <section className="section bg-ink-50">
        <div className="container-x">
          <SectionHeading eyebrow="At a glance" title={text.tableTitle} />
          <div className="mt-12 overflow-x-auto rounded-2xl border border-ink-100 bg-white">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-ink-900 text-white">
                <tr>
                  <th scope="col" className="p-4 font-semibold">Service</th>
                  <th scope="col" className="p-4 font-semibold">What you get</th>
                  <th scope="col" className="p-4 font-semibold">Best for</th>
                  <th scope="col" className="p-4" />
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {getServices().map((s) => (
                  <tr key={s.slug} className="align-top">
                    <th scope="row" className="p-4 font-semibold text-ink-900">{s.name}</th>
                    <td className="p-4 text-ink-500">{s.roles.slice(0, 4).map((r) => r.title).join(", ")}</td>
                    <td className="p-4 text-ink-500">{s.summary}</td>
                    <td className="p-4">
                      <Link href={`/services/${s.slug}`} className="inline-flex items-center gap-1 font-semibold whitespace-nowrap text-brand-600">
                        Details <ArrowRight className="h-4 w-4" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      <WhyChoose />
      <HowItWorks />
      <CtaBand title={text.finalTitle} text={text.finalText} />
    </>
  );
}
