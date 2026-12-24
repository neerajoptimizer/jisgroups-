/**
 * Who sent an enquiry, for spotting repeat requests from the same person. Dependency-free: the
 * public form, the API handlers and the private inbox all use it.
 *
 * Phone numbers are compared by digits, ignoring the India country code and trunk prefix, so
 * "+91 98765 43210", "098765 43210" and "9876543210" are the same person. Email is compared
 * case-insensitively (required on business quotes, optional on the short form).
 */
export function enquiryContactKeys(data: { phone?: string; email?: string }): string[] {
  const keys: string[] = [];
  let digits = (data.phone || "").replace(/\D/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2); // international call prefix
  if (/^91\d{10}$/.test(digits)) digits = digits.slice(2); // India country code
  else if (/^0\d{10}$/.test(digits)) digits = digits.slice(1); // domestic trunk prefix
  if (digits.length >= 8) keys.push(`phone:${digits}`);
  const email = (data.email || "").trim().toLowerCase();
  if (email) keys.push(`email:${email}`);
  return keys;
}

/** Days an open request blocks another one from the same person, unless ENQUIRY_REPEAT_DAYS says otherwise. */
export const DEFAULT_REPEAT_DAYS = 30;

/** What a visitor sees when they send another request while their earlier one is still open. */
export const repeatEnquiryMessage = (phone: string) =>
  `We have already received your request from these contact details, and our team will get back to you shortly. For anything new or urgent, call ${phone}.`;
