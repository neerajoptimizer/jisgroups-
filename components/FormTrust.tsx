import { BadgeCheck, Lock } from "lucide-react";

/** Reassurance line shown under every enquiry form. */
export function FormTrust({ light = false }: { light?: boolean }) {
  const c = light ? "text-white/75" : "text-ink-500";
  return (
    <ul className={`flex flex-wrap gap-x-4 gap-y-1 text-xs ${c}`}>
      <li className="flex items-center gap-1">
        <Lock className="h-3.5 w-3.5" aria-hidden="true" /> SSL-secured & confidential
      </li>
      <li className="flex items-center gap-1">
        <BadgeCheck className="h-3.5 w-3.5" aria-hidden="true" /> No spam, no placement fee
      </li>
    </ul>
  );
}
