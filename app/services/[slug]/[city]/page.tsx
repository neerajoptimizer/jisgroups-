import { notFound } from "next/navigation";
import { ServiceDetail } from "@/components/ServiceDetail";
import { getCityService } from "@/lib/services";
import { citySeo } from "@/lib/local";
import { getCity } from "@/lib/locations";
import { buildMetadata } from "@/lib/seo";
import { site } from "@/lib/site";

type Props = { params: Promise<{ slug: string; city: string }> };

export async function generateMetadata({ params }: Props) {
  const { slug, city: citySlug } = await params;
  const s = getCityService(slug);
  const c = getCity(citySlug);
  if (!s || !c) return {};
  return buildMetadata({
    ...citySeo(s, c, site.phone),
    path: `/services/${s.slug}/${c.slug}`,
    image: s.image,
    keywords: [`${s.keyword} in ${c.name}`, `${s.keyword} ${c.name}`, `${s.shortName.toLowerCase()} in ${c.name}`, `${s.keyword} company in ${c.name}`, `${s.keyword} near me`],
  });
}

export default async function ServiceCityPage({ params }: Props) {
  const { slug, city: citySlug } = await params;
  const service = getCityService(slug);
  const city = getCity(citySlug);
  if (!service || !city) notFound();
  return <ServiceDetail service={service} city={city} />;
}
