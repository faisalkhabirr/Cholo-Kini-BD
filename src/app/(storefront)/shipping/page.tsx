import type { Metadata } from "next";
import { PolicyPage } from "@/components/storefront/policy-page";
import { POLICIES } from "@/lib/policies";

export const metadata: Metadata = {
  title: POLICIES.shipping.title,
  description: POLICIES.shipping.description,
  alternates: { canonical: "/shipping" },
};

export default function ShippingPage() {
  return <PolicyPage slug="shipping" />;
}
