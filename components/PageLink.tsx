import type { AnchorHTMLAttributes } from "react";

/**
 * Link between pages of the public website. A plain <a> on purpose, instead of next/link: every page
 * change is a full page load, so the page is fetched afresh and Tag Manager starts on each one.
 */
export default function PageLink({ href, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  return <a href={href} {...props} />;
}
