import type { Metadata } from "next";
import { PolicyPage } from "@/components/storefront/policy-page";
import { POLICIES } from "@/lib/policies";

export const metadata: Metadata = {
  title: POLICIES.returns.title,
  description: POLICIES.returns.description,
  alternates: { canonical: "/returns" },
};

export default function ReturnsPage() {
  return <PolicyPage slug="returns" />;
}
