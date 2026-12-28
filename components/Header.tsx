"use client";

import Image from "next/image";
import Link from "@/components/PageLink";
import { usePathname } from "next/navigation";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronDown, Clock, Mail, MapPin, Menu, Phone, X } from "lucide-react";
import { nav } from "@/lib/site-data";
import type { Service } from "@/lib/service-content";
import { industries } from "@/lib/industries";
import { featuredCities } from "@/lib/locations";
import { ContactLink } from "./ContactLink";
import { Icon } from "./Icon";
import { useSiteContact } from "./SiteContact";
import { WhatsAppIcon } from "./WhatsApp";

type MenuKey = "services" | "industries" | "locations";
/** Client components cannot read the content database, so the root layout passes the services in. */
export type MenuService = Pick<Service, "slug" | "name" | "shortName" | "summary" | "icon">;

function MegaMenu({ menu, services, onNavigate }: { menu: MenuKey; services: MenuService[]; onNavigate: () => void }) {
  if (menu === "services") {
    return (
      <div className="grid w-[720px] grid-cols-2 gap-2 p-4">
        {services.map((s, i) => (
          <Link
            key={s.slug}
            href={`/services/${s.slug}`}
            onClick={onNavigate}
            // The last of an odd number of services fills its row.
            className={`group flex gap-3 rounded-xl p-3 transition hover:bg-brand-50 ${i % 2 === 0 && i === services.length - 1 ? "col-span-2" : ""}`}
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-ink-900 text-white transition group-hover:bg-brand-600">
              <Icon name={s.icon} className="h-5 w-5" />
            </span>
            <span>
              <span className="block text-sm font-semibold text-ink-900">{s.name}</span>
              <span className="mt-0.5 line-clamp-2 block text-xs text-ink-500">{s.summary}</span>
            </span>
          </Link>
        ))}
        <Link href="/services" onClick={onNavigate} className="col-span-2 mt-1 rounded-lg bg-ink-50 px-4 py-2.5 text-center text-sm font-semibold text-brand-600 hover:bg-brand-50">
          View all services →
        </Link>
      </div>
    );
  }
  if (menu === "industries") {
    return (
      <div className="grid w-[520px] grid-cols-2 gap-1 p-4">
        {industries.map((i) => (
          <Link
            key={i.slug}
            href={`/industries/${i.slug}`}
            onClick={onNavigate}
            className="flex items-center gap-3 rounded-lg p-2.5 text-sm font-medium text-ink-700 transition hover:bg-brand-50 hover:text-brand-600"
          >
            <Icon name={i.icon} className="h-4 w-4 text-brand-600" />
            {i.name}
          </Link>
        ))}
      </div>
    );
  }
  return (
    <div className="w-[520px] p-4">
      <p className="px-2 pb-2 text-xs font-semibold tracking-widest text-ink-500 uppercase">Serving PAN India</p>
      <div className="grid grid-cols-3 gap-1">
        {featuredCities.map((c) => (
          <Link
            key={c.slug}
            href={`/locations/${c.slug}`}
            onClick={onNavigate}
            className="flex items-center gap-2 rounded-lg p-2 text-sm text-ink-700 transition hover:bg-brand-50 hover:text-brand-600"
          >
            <MapPin className="h-3.5 w-3.5 text-brand-600" aria-hidden="true" />
            {c.name}
          </Link>
        ))}
      </div>
      <Link href="/locations" onClick={onNavigate} className="mt-3 block rounded-lg bg-ink-50 px-4 py-2.5 text-center text-sm font-semibold text-brand-600 hover:bg-brand-50">
        All cities we serve →
      </Link>
    </div>
  );
}

/** Service pages (/services/<slug> and /services/<slug>/<city>) are landing pages with the quote form at the top. */
function landingServiceFor(services: MenuService[], pathname: string) {
  const slug = /^\/services\/([^/]+)(?:\/[^/]+)?\/?$/.exec(pathname)?.[1];
  return slug ? services.find((s) => s.slug === slug) : undefined;
}

/** Compact header for service landing pages: brand, phone and a jump to the page's quote form, without the menus. */
function LandingHeader({ service, scrolled }: { service: MenuService; scrolled: boolean }) {
  const site = useSiteContact();
  return (
    <header
      className={`sticky top-0 z-50 border-b bg-white/95 backdrop-blur transition-shadow ${
        scrolled ? "border-ink-100 shadow-lg shadow-ink-900/5" : "border-transparent"
      }`}
    >
      <div className="container-x flex h-16 items-center justify-between gap-3 sm:h-18">
        <Link href="/" className="flex min-w-0 items-center gap-2.5 sm:gap-3" aria-label={`${site.name} — Home`}>
          <Image src="/images/logo.png" alt={`${site.name} logo`} width={44} height={44} loading="eager" className="h-9 w-9 shrink-0 sm:h-11 sm:w-11" />
          <span className="min-w-0 leading-tight">
            <span className="block truncate font-display text-[15px] font-extrabold tracking-tight text-ink-900 sm:text-base">{site.name}</span>
            <span className="mt-0.5 block truncate text-[11px] text-ink-500 sm:text-[13px]">
              {/* Long names are cut off on screens narrower than 412px, so those get the short name. */}
              <span className="min-[412px]:hidden">{service.name.length > 24 ? service.shortName : service.name}</span>
              <span className="max-[412px]:hidden">{service.name}</span>
            </span>
          </span>
        </Link>
        <div className="flex shrink-0 items-center gap-6">
          <ContactLink
            href={site.phoneHref}
            action="call"
            service={service.name}
            placement="landing-header"
            aria-label={`Call ${site.phone}`}
            className="hidden font-display text-[15px] font-bold whitespace-nowrap text-ink-900 transition hover:text-brand-600 sm:block"
          >
            {site.phone}
          </ContactLink>
          <ContactLink href="#quote" action="quote" service={service.name} placement="landing-header" className="btn-primary px-3.5 py-2 text-[13px] sm:px-6 sm:py-3 sm:text-sm">
            Get a free quote
          </ContactLink>
        </div>
      </div>
    </header>
  );
}

export function Header({ services }: { services: MenuService[] }) {
  const site = useSiteContact();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [openMenu, setOpenMenu] = useState<MenuKey | null>(null);
  const [mobileSub, setMobileSub] = useState<MenuKey | null>(null);
  const [scrolled, setScrolled] = useState(false);
  const headerRef = useRef<HTMLElement>(null);
  const [menuTop, setMenuTop] = useState(0);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    setOpen(false);
    setOpenMenu(null);
  }, [pathname]);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
  }, [open]);

  // The menu panel starts right under the header, which sits lower while the top bar is still on screen.
  useLayoutEffect(() => {
    if (!open) return;
    const place = () => setMenuTop(Math.round(headerRef.current?.getBoundingClientRect().bottom ?? 0));
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open]);

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  const landingService = landingServiceFor(services, pathname);
  if (landingService) return <LandingHeader service={landingService} scrolled={scrolled} />;

  return (
    <>
      <div className="hidden bg-ink-950 text-xs text-ink-300 md:block">
        <div className="container-x flex h-10 items-center justify-between">
          <div className="flex items-center gap-6">
            <a href={site.phoneHref} className="flex items-center gap-1.5 hover:text-white">
              <Phone className="h-3.5 w-3.5 text-brand-500" aria-hidden="true" /> {site.phone}
            </a>
            <a href={site.whatsappHref} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1.5 hover:text-white">
              <WhatsAppIcon className="h-3.5 w-3.5 text-[#25D366]" /> WhatsApp
            </a>
            <a href={`mailto:${site.email}`} className="flex items-center gap-1.5 hover:text-white">
              <Mail className="h-3.5 w-3.5 text-brand-500" aria-hidden="true" /> {site.email}
            </a>
            <span className="hidden items-center gap-1.5 lg:flex">
              <Clock className="h-3.5 w-3.5 text-brand-500" aria-hidden="true" /> {site.hours}
            </span>
          </div>
          <div className="flex items-center gap-4">
            <Link href="/blog" className="hover:text-white">Insights</Link>
            <Link href="/faq" className="hover:text-white">FAQs</Link>
          </div>
        </div>
      </div>

      <header
        ref={headerRef}
        className={`sticky top-0 z-50 border-b bg-white/95 backdrop-blur transition-shadow ${
          scrolled ? "border-ink-100 shadow-lg shadow-ink-900/5" : "border-transparent"
        }`}
      >
        <div className="container-x flex h-20 items-center justify-between gap-4">
          <Link href="/" className="flex shrink-0 items-center gap-3" aria-label={`${site.name} — Home`}>
            <Image src="/images/logo.png" alt={`${site.name} logo`} width={56} height={56} loading="eager" className="h-14 w-14" />
            <span className="leading-tight">
              <span className="block font-display text-sm leading-tight font-extrabold tracking-tight text-ink-900 sm:whitespace-nowrap sm:text-lg">{site.name}</span>
              <span className="hidden text-[11px] font-medium tracking-wider text-ink-500 uppercase sm:block">Security · Housekeeping · Facility</span>
            </span>
          </Link>

          <nav aria-label="Main" className="hidden xl:block">
            <ul className="flex items-center gap-1">
              {nav.map((item) => {
                const menu = "menu" in item ? (item.menu as MenuKey) : null;
                return (
                  <li
                    key={item.href}
                    className="relative"
                    onMouseEnter={() => menu && setOpenMenu(menu)}
                    onMouseLeave={() => menu && setOpenMenu(null)}
                  >
                    <Link
                      href={item.href}
                      aria-expanded={menu ? openMenu === menu : undefined}
                      onFocus={() => menu && setOpenMenu(menu)}
                      className={`flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-medium transition ${
                        isActive(item.href) ? "text-brand-600" : "text-ink-700 hover:text-brand-600"
                      }`}
                    >
                      {item.label}
                      {menu && <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />}
                    </Link>
                    {menu && openMenu === menu && (
                      <div className="absolute top-full left-1/2 z-50 -translate-x-1/2 pt-3">
                        <div className="overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-2xl shadow-ink-900/10">
                          <MegaMenu menu={menu} services={services} onNavigate={() => setOpenMenu(null)} />
                        </div>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          </nav>

          <div className="flex items-center gap-2">
            <Link href="/get-a-quote" className="btn-primary hidden sm:inline-flex">
              Book Now
            </Link>
            <button
              type="button"
              className="inline-flex h-11 w-11 items-center justify-center rounded-lg border border-ink-100 text-ink-900 xl:hidden"
              aria-label={open ? "Close menu" : "Open menu"}
              aria-expanded={open}
              aria-controls="mobile-menu"
              onClick={() => setOpen((v) => !v)}
            >
              {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
            </button>
          </div>
        </div>

      </header>

      {/* Outside the header, whose backdrop blur would otherwise shrink this fixed panel to the header's size. */}
      {open && (
        <div
          id="mobile-menu"
          style={{ top: menuTop }}
          className="fixed inset-x-0 bottom-0 z-45 overflow-y-auto overscroll-contain border-t border-ink-100 bg-white xl:hidden"
          onClick={(e) => {
            // Close on any link, including one to the page that is already open.
            if ((e.target as Element).closest("a")) setOpen(false);
          }}
        >
          <nav aria-label="Mobile" className="container-x py-4">
            <ul className="divide-y divide-ink-100">
              {nav.map((item) => {
                const menu = "menu" in item ? (item.menu as MenuKey) : null;
                const list =
                  menu === "services"
                    ? services.map((s) => ({ href: `/services/${s.slug}`, label: s.name }))
                    : menu === "industries"
                      ? industries.map((i) => ({ href: `/industries/${i.slug}`, label: i.name }))
                      : menu === "locations"
                        ? [...featuredCities.map((c) => ({ href: `/locations/${c.slug}`, label: c.name })), { href: "/locations", label: "All cities →" }]
                        : [];
                return (
                  <li key={item.href} className="py-1">
                    <div className="flex items-center justify-between">
                      <Link href={item.href} className={`block py-3 text-base font-semibold ${isActive(item.href) ? "text-brand-600" : "text-ink-900"}`}>
                        {item.label}
                      </Link>
                      {menu && (
                        <button
                          type="button"
                          aria-label={`Toggle ${item.label} submenu`}
                          aria-expanded={mobileSub === menu}
                          onClick={() => setMobileSub(mobileSub === menu ? null : menu)}
                          className="p-3"
                        >
                          <ChevronDown className={`h-4 w-4 transition ${mobileSub === menu ? "rotate-180" : ""}`} />
                        </button>
                      )}
                    </div>
                    {menu && mobileSub === menu && (
                      <ul className="grid grid-cols-1 gap-1 pb-3 pl-3 sm:grid-cols-2">
                        {list.map((l) => (
                          <li key={l.href}>
                            <Link href={l.href} className="block py-1.5 text-sm text-ink-500 hover:text-brand-600">
                              {l.label}
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
              {[
                { href: "/blog", label: "Insights" },
                { href: "/faq", label: "FAQs" },
              ].map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="block py-3 text-base font-semibold text-ink-900">
                    {l.label}
                  </Link>
                </li>
              ))}
            </ul>
            <div className="mt-6 grid gap-3">
              <Link href="/get-a-quote" className="btn-primary w-full">Get a Free Quote</Link>
              <a href={site.phoneHref} className="btn-dark w-full">
                <Phone className="h-4 w-4" /> Call {site.phone}
              </a>
              <a href={site.whatsappHref} target="_blank" rel="noopener noreferrer" className="btn w-full bg-[#25D366] text-white">
                <WhatsAppIcon className="h-4 w-4" /> Chat on WhatsApp
              </a>
            </div>
          </nav>
        </div>
      )}
    </>
  );
}
