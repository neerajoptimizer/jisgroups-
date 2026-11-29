import Legal from "@/components/Legal";
export const metadata = { title: "Terms & Conditions" };
export default function Page() {
  return <Legal title="Terms & Conditions" sections={[["Acceptance", "By using YouStaCart you agree to these terms. YouStaCart is a marketplace; products are sold by independent third-party sellers."], ["Accounts", "You are responsible for keeping your login credentials secure and for all activity under your account."], ["Pricing & Orders", "Prices are set by sellers and include applicable taxes. We may cancel orders affected by pricing errors or stock unavailability with a full refund."], ["Seller Responsibility", "Sellers are responsible for product quality, accuracy of listings, and compliance with applicable laws."], ["Governing Law", "These terms are governed by the laws of India, with courts at Noida, Uttar Pradesh having jurisdiction."]]} />;
}
