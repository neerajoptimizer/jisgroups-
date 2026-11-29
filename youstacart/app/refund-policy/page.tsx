import Legal from "@/components/Legal";
export const metadata = { title: "Refund & Return Policy" };
export default function Page() {
  return <Legal title="Refund & Return Policy" sections={[["Return Window", "Most items can be returned within 7 days of delivery in original condition with tags and packaging."], ["Non-returnable Items", "Innerwear, cosmetics once opened, grocery and personalised products are not returnable unless damaged or defective."], ["How to Return", "Go to My Account → My Orders, select the item and request a return. Our partner will pick it up from your address."], ["Refunds", "Refunds are issued to the original payment method within 5–7 business days after quality check. COD refunds go to your bank account or UPI."]]} />;
}
