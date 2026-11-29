import Legal from "@/components/Legal";
export const metadata = { title: "Shipping Policy" };
export default function Page() {
  return <Legal title="Shipping Policy" sections={[["Delivery Coverage", "We deliver to 19,000+ pin codes across India through trusted logistics partners."], ["Delivery Time", "Orders are typically delivered in 2–5 business days; remote areas may take up to 7 days."], ["Shipping Charges", "Free delivery on orders above ₹499. Orders below ₹499 carry a ₹49 delivery fee."], ["Order Tracking", "You will receive tracking updates via SMS/email, and can track anytime on the Track Order page."]]} />;
}
