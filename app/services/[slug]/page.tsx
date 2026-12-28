import { notFound } from "next/navigation";
import { ServiceDetail } from "@/components/ServiceDetail";
import { serviceSeo } from "@/lib/service-content";
import { getService } from "@/lib/services";
import { buildMetadata } from "@/lib/seo";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const s = getService(slug);
  if (!s) return {};
  return buildMetadata({
    ...serviceSeo(s),
    path: `/services/${s.slug}`,
    image: s.image,
    keywords: [s.keyword, `${s.keyword} company`, `${s.keyword} in India`, `${s.keyword} in Noida`, `${s.keyword} in Delhi NCR`],
  });
}

export default async function ServicePage({ params }: Props) {
  const { slug } = await params;
  const service = getService(slug);
  if (!service) notFound();
  return <ServiceDetail service={service} />;
}
