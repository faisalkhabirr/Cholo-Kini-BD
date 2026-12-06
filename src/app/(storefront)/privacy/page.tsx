import type { Metadata } from "next";
import { PolicyPage } from "@/components/storefront/policy-page";
import { POLICIES } from "@/lib/policies";

export const metadata: Metadata = {
  title: POLICIES.privacy.title,
  description: POLICIES.privacy.description,
  alternates: { canonical: "/privacy" },
};

export default function PrivacyPolicyPage() {
  return <PolicyPage slug="privacy" />;
}
