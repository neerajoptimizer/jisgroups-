import { LegalPage } from "@/components/LegalPage";
import { site } from "@/lib/site";
import { buildMetadata } from "@/lib/seo";

export const generateMetadata = () => buildMetadata({
  title: "Privacy Policy",
  description: `How ${site.name} collects, uses and protects information submitted through this website.`,
  path: "/privacy-policy",
});

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      path="/privacy-policy"
      updated="29 December 2026"
      sections={[
        { heading: "Who we are", body: [`This website is operated by ${site.name} (${site.legalName}), ${site.address.full}. This policy explains how we handle personal information you share with us through this website.`] },
        { heading: "Information we collect", body: ["When you submit an enquiry or job application we collect the details you enter, such as your name, company, designation, phone number, email address, city and message. If one of our Google ads brought you here, we also save the click identifier that Google adds to the ad's link. We also collect basic technical information (such as browser type and pages visited) to keep the website secure and improve it."] },
        { heading: "How we use your information", body: ["We use your information to respond to your enquiry, prepare proposals, process job applications, communicate with you about our services and measure which of our ads bring genuine enquiries. We do not sell your personal information."] },
        { heading: "Sharing", body: ["We may share information with service providers who help us operate the website and deliver email, under appropriate confidentiality obligations, with Google as described below, or where required by law."] },
        {
          heading: "Google Ads",
          body: [
            "When you open this website from one of our Google ads, the link contains a click identifier (gclid, gbraid or wbraid). We keep it in a cookie for up to 90 days and save it with any enquiry you send in that time. You can delete the cookie in your browser at any time.",
            "If your enquiry came from an ad, we may tell Google its outcome so that we can measure and improve our advertising. We then share the click identifier, your email address and phone number, whether the enquiry was qualified, not qualified or became a customer, and when. This does not include your message. Google turns the email address and phone number into one-way codes (SHA-256 hashes), matches them with Google accounts and handles the information under its own privacy policy (policies.google.com/privacy).",
          ],
        },
        { heading: "Retention & security", body: ["We keep enquiry data only as long as needed for the purposes above and apply reasonable technical and organisational measures to protect it."] },
        { heading: "Your rights", body: [`You may request access to, correction of, or deletion of your personal information by writing to ${site.emails[0]}. We will respond in accordance with applicable Indian law, including the Digital Personal Data Protection Act, 2023.`] },
        { heading: "Contact", body: [`Questions about this policy can be sent to ${site.emails[0]} or by calling ${site.phone}.`] },
      ]}
    />
  );
}
