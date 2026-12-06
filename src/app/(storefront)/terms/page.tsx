import type { Metadata } from "next";
import { PolicyPage } from "@/components/storefront/policy-page";
import { POLICIES } from "@/lib/policies";

export const metadata: Metadata = {
  title: POLICIES.terms.title,
  description: POLICIES.terms.description,
  alternates: { canonical: "/terms" },
};

export default function TermsPage() {
  return <PolicyPage slug="terms" />;
}
