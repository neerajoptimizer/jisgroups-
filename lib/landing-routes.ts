/** Pages with an inline business quote form in the original website layout. */
export const landingServiceSlugs = [
  "security-guard-services",
  "housekeeping-services",
  "facility-management-services",
  "payroll-services",
] as const;

export function isLandingPagePath(path: string) {
  const normalized = path.replace(/\/+$/, "");
  return path === "/" || landingServiceSlugs.some((slug) => normalized === `/services/${slug}`);
}
