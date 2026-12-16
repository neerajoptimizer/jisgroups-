"use client";

import type { AnchorHTMLAttributes } from "react";
import { trackContact } from "@/lib/track";

type Props = AnchorHTMLAttributes<HTMLAnchorElement> & {
  action: "call" | "whatsapp" | "quote";
  service: string;
  placement: string;
};

export function ContactLink({ action, service, placement, children, ...props }: Props) {
  return (
    <a {...props} onClick={() => trackContact(action, service, placement)}>
      {children}
    </a>
  );
}
