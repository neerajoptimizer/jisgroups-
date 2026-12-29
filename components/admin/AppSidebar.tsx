"use client";

import {
  BadgeCheck,
  Briefcase,
  Building2,
  ChevronsUpDown,
  ExternalLink,
  FileSearch,
  GalleryHorizontalEnd,
  Handshake,
  History,
  Images,
  Inbox,
  LayoutDashboard,
  LogOut,
  MapPin,
  MessageSquareQuote,
  MousePointerClick,
  Newspaper,
  Plus,
  Search,
  Share2,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar";
import { sectionById, type SectionId } from "@/lib/settings-schema";
import { displayName } from "./client";
import { hashOf, useAdmin, type Route } from "./context";

export const SECTION_ICONS: Record<SectionId, LucideIcon> = {
  business: Building2,
  contact: MapPin,
  seo: Search,
  pages: FileSearch,
  social: Share2,
  registrations: BadgeCheck,
  highlights: Sparkles,
  testimonials: MessageSquareQuote,
  clients: Handshake,
  gallery: Images,
  banners: GalleryHorizontalEnd,
};

const CONTENT: SectionId[] = ["highlights", "testimonials", "clients", "gallery", "banners"];
const SETTINGS: SectionId[] = ["business", "contact", "seo", "pages", "social", "registrations"];

const same = (a: Route, b: Route) => hashOf(a) === hashOf(b);

export function AppSidebar({ route, onSignOut }: { route: Route; onSignOut: () => void }) {
  const { user, isAdmin, navigate, siteUrl } = useAdmin();
  const { isMobile, setOpenMobile } = useSidebar();

  const go = (r: Route) => {
    navigate(r);
    if (isMobile) setOpenMobile(false);
  };

  const item = (r: Route, label: string, Icon: LucideIcon, active = same(r, route)) => (
    <SidebarMenuItem key={hashOf(r)}>
      <SidebarMenuButton asChild isActive={active} tooltip={label}>
        <a
          href={hashOf(r)}
          onClick={(e) => {
            e.preventDefault();
            go(r);
          }}
        >
          <Icon />
          <span>{label}</span>
        </a>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );

  const sections = (ids: SectionId[]) => ids.map((id) => item({ page: "settings", section: id }, sectionById(id)!.title, SECTION_ICONS[id]));

  return (
    <Sidebar collapsible="icon">
      <SidebarHeader>
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton size="lg" asChild>
              <a
                href="#/"
                onClick={(e) => {
                  e.preventDefault();
                  go({ page: "dashboard" });
                }}
              >
                <span className="flex aspect-square size-8 items-center justify-center rounded-lg bg-white ring-1 ring-sidebar-border">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/images/logo.png" alt="" width={24} height={24} />
                </span>
                <span className="grid flex-1 text-left leading-tight">
                  <span className="truncate font-heading font-semibold">JIS Admin</span>
                  <span className="truncate text-xs text-muted-foreground">{siteUrl.replace(/^https?:\/\//, "")}</span>
                </span>
              </a>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>

      <SidebarContent>
        <SidebarGroup>
          <SidebarGroupContent>
            <SidebarMenu>
              {item({ page: "dashboard" }, "Dashboard", LayoutDashboard)}
              {isAdmin && item({ page: "enquiries" }, "Enquiries", Inbox)}
              {isAdmin && item({ page: "google-ads" }, "Google Ads", MousePointerClick)}
              <SidebarMenuItem>
                <SidebarMenuButton asChild isActive={route.page === "posts" || route.page === "post"} tooltip="Blog posts">
                  <a
                    href="#/posts"
                    onClick={(e) => {
                      e.preventDefault();
                      go({ page: "posts" });
                    }}
                  >
                    <Newspaper />
                    <span>Blog posts</span>
                  </a>
                </SidebarMenuButton>
                <SidebarMenuAction title="New post" aria-label="New post" onClick={() => go({ page: "post" })}>
                  <Plus />
                </SidebarMenuAction>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>

        {isAdmin && (
          <>
            <SidebarGroup>
              <SidebarGroupLabel>Website content</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>
                  {item({ page: "services" }, "Service pages", Briefcase, route.page === "services" || route.page === "service")}
                  {sections(CONTENT)}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
            <SidebarGroup>
              <SidebarGroupLabel>Settings</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>{sections(SETTINGS)}</SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
            <SidebarGroup>
              <SidebarGroupLabel>System</SidebarGroupLabel>
              <SidebarGroupContent>
                <SidebarMenu>{item({ page: "activity" }, "Activity log", History)}</SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </>
        )}
      </SidebarContent>

      <SidebarFooter>
        <SidebarMenu>
          <SidebarMenuItem>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <SidebarMenuButton size="lg" className="data-[state=open]:bg-sidebar-accent">
                  <Avatar className="size-8 rounded-lg">
                    <AvatarFallback className="rounded-lg bg-primary/10 font-semibold text-primary">{user.name.slice(0, 2).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <span className="grid flex-1 text-left text-sm leading-tight">
                    <span className="truncate font-medium">{displayName(user.name)}</span>
                    <span className="truncate text-xs text-muted-foreground">{user.role === "admin" ? "Administrator" : "Editor"}</span>
                  </span>
                  <ChevronsUpDown className="ml-auto size-4" />
                </SidebarMenuButton>
              </DropdownMenuTrigger>
              <DropdownMenuContent className="min-w-56 rounded-lg" side={isMobile ? "bottom" : "right"} align="end" sideOffset={4}>
                <DropdownMenuLabel className="font-normal">
                  <div className="grid text-sm leading-tight">
                    <span className="font-medium">{user.name}</span>
                    <span className="text-xs text-muted-foreground">{user.role === "admin" ? "Administrator · full access" : "Editor · blog posts"}</span>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuItem asChild>
                  <a href="/" target="_blank" rel="noopener noreferrer">
                    <ExternalLink /> View website
                  </a>
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={onSignOut}>
                  <LogOut /> Sign out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  );
}
