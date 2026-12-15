import { SUPPORT_EMAIL } from "@/lib/contact-server";

export type PolicySection = {
  heading: string;
  paragraphs?: string[];
  bullets?: string[];
};

export type Policy = {
  title: string;
  description: string;
  intro: string;
  updated: string;
  sections: PolicySection[];
};

export type PolicySlug = "privacy" | "terms" | "returns" | "shipping";

const UPDATED = "7 December 2026";

export const POLICIES: Record<PolicySlug, Policy> = {
  privacy: {
    title: "Privacy policy",
    description:
      "What ThreeCart collects, why we collect it, who we share it with, and how to ask us to correct or delete it.",
    intro:
      "This policy explains what we collect when you browse or order from ThreeCart, why we need it, and the choices you have. We keep it short and specific to how the store actually works.",
    updated: UPDATED,
    sections: [
      {
        heading: "What we collect",
        paragraphs: [
          "When you place an order we collect the details needed to confirm and deliver it: your name, phone number, email address, and delivery address. We also keep the items, quantities, prices, and delivery charge for that order.",
          "When you browse, we may collect basic technical information such as your device type, browser, pages viewed, and the site that referred you. Analytics and marketing cookies are used only after you allow them.",
        ],
      },
      {
        heading: "Why we use it",
        bullets: [
          "To confirm your order by phone and answer questions about it.",
          "To pack, dispatch, and deliver the order through our courier partners.",
          "To process cancellations, returns, replacements, and refunds.",
          "To prevent fraud and misuse of Cash on Delivery.",
          "To understand which products and pages are useful, but only with your consent for analytics.",
          "To meet accounting, tax, and other legal obligations.",
        ],
      },
      {
        heading: "Who we share it with",
        paragraphs: [
          "We share the name, phone number, and address with the courier that delivers your parcel. We share order contact details with our email provider when we send a confirmation or status message.",
          "We do not sell your personal information. We do not share your name or address with advertisers. If you allow marketing measurement, we may send a hashed version of your email or phone to measure ad performance; it is not readable as a phone number or email address in that form.",
        ],
      },
      {
        heading: "Payments and card data",
        paragraphs: [
          "At launch the store accepts Cash on Delivery only. We do not ask for card numbers, PINs, or mobile-banking passwords, and we never store them. If online payment is added later, it will use a hosted payment page and this policy will be updated.",
        ],
      },
      {
        heading: "Cookies and analytics",
        paragraphs: [
          "Necessary cookies keep the cart, your consent choice, and your staff session working. Analytics and marketing scripts load only after you allow them in the consent banner. You can change your choice at any time with the cookie settings link in the footer.",
        ],
      },
      {
        heading: "How long we keep it",
        paragraphs: [
          "We keep order records for as long as needed to handle warranty, returns, accounting, and legal requirements. Analytics data is kept according to the provider's retention setting. When information is no longer needed, we delete or anonymise it.",
        ],
      },
      {
        heading: "Your choices",
        paragraphs: [
          "You can ask us to show you the information we hold about you, correct it, or delete it. Email us from the address you used, or include the phone number on the order, so we can verify the request. We may keep records that the law requires us to keep.",
        ],
      },
      {
        heading: "Security",
        paragraphs: [
          "Staff access is limited by role and recorded in an audit log. The site uses HTTPS and passwords are stored with a modern password hash. No system is perfectly secure, so please tell us immediately if you suspect misuse of your order details.",
        ],
      },
      {
        heading: "Changes",
        paragraphs: [
          "If this policy changes in a way that affects you, we will update the date at the top of this page. The version published here applies to the current store.",
        ],
      },
      {
        heading: "Contact",
        paragraphs: [
          `Questions about privacy can be sent to ${SUPPORT_EMAIL}. We aim to reply within one business day.`,
        ],
      },
    ],
  },

  terms: {
    title: "Terms of service",
    description:
      "The rules for ordering from ThreeCart: confirmation, pricing, Cash on Delivery, delivery, returns, and liability.",
    intro:
      "These terms apply when you use this website or place an order. By placing an order you accept them. If anything is unclear, contact us before ordering.",
    updated: UPDATED,
    sections: [
      {
        heading: "About these terms",
        paragraphs: [
          "ThreeCart is a Bangladesh-based online store operated by ThreeCart. These terms are governed by the laws of Bangladesh. If a term is found to be unenforceable, the rest of the terms continue to apply.",
        ],
      },
      {
        heading: "Orders and confirmation",
        paragraphs: [
          "An order is a request to buy, not a completed contract. We call the phone number you provide to confirm the order, the address, and the delivery charge. The contract is formed when we confirm the order.",
          "We may decline or cancel an order if the phone number is unreachable, the address cannot be served, the item is out of stock, the order looks fraudulent, or a price was displayed in error.",
        ],
      },
      {
        heading: "Prices and payment",
        paragraphs: [
          "Prices are shown in Bangladeshi Taka (BDT) and include the product price only. The delivery charge depends on your shipping method (Inside CTG or Outside CTG) and is shown at checkout before you place the order.",
          "Cash on Delivery is the payment method at launch. Please pay the courier the exact amount shown on the order. We do not collect card details online.",
        ],
      },
      {
        heading: "Delivery",
        paragraphs: [
          "We deliver across Bangladesh through courier partners. We aim to hand confirmed orders to the courier within 72 hours. Delivery estimates are not guarantees; weather, holidays, strikes, and remote routes can add time.",
          "Please provide a reachable phone number and a complete address. If the courier cannot reach you or the address is wrong, the parcel may be returned and the order cancelled.",
        ],
      },
      {
        heading: "Returns and cancellations",
        paragraphs: [
          "You can cancel before the order is shipped. After shipping, use the returns process for damaged, wrong, or defective items. The returns policy on this site is part of these terms.",
        ],
      },
      {
        heading: "Product information",
        paragraphs: [
          "We describe products as accurately as we can, including compatibility and what is in the box. Colours may look slightly different on different screens. If a product arrives damaged, wrong, or defective, contact us rather than using it.",
        ],
      },
      {
        heading: "Acceptable use",
        bullets: [
          "Do not place fake orders, use someone else's phone number, or abuse Cash on Delivery.",
          "Do not attempt to access staff areas, other customers' orders, or the server.",
          "Do not copy the site, its images, or its content for commercial use without permission.",
        ],
      },
      {
        heading: "Liability",
        paragraphs: [
          "We are responsible for the product and service we provide. We are not liable for indirect or consequential losses, such as lost time or lost profit, to the extent the law allows. Nothing in these terms limits liability that cannot be limited by law.",
        ],
      },
      {
        heading: "Contact",
        paragraphs: [
          `Questions about these terms can be sent to ${SUPPORT_EMAIL}. We aim to reply within one business day.`,
        ],
      },
    ],
  },

  returns: {
    title: "Returns and refunds",
    description:
      "How to return a damaged, wrong, or unwanted item, how refunds work, and what we cannot accept.",
    intro:
      "We want the item you receive to be the item you ordered. If something is wrong, contact us quickly and keep the packaging until the issue is resolved.",
    updated: UPDATED,
    sections: [
      {
        heading: "Cancellations before shipping",
        paragraphs: [
          "You can cancel free of charge before the order is handed to the courier. Contact us with your order number and the phone number used at checkout. Once the parcel is shipped, it cannot be cancelled; use the return process instead.",
        ],
      },
      {
        heading: "Damaged, wrong, or defective items",
        paragraphs: [
          "Contact us within 48 hours of delivery if the item arrived damaged, is not what you ordered, or does not work. Include your order number and a clear photo or short video of the item and the packaging.",
          "We will arrange a replacement or refund after reviewing the issue. Please do not use, install, or wash the item before we agree on the next step.",
        ],
      },
      {
        heading: "Change of mind",
        paragraphs: [
          "If you changed your mind, contact us within 3 days of delivery. The item must be unused, unwashed, and in its original packaging with all accessories and labels. Return shipping is paid by you unless the return is due to our error.",
        ],
      },
      {
        heading: "Items we cannot accept",
        bullets: [
          "Opened personal-care, hygiene, or baby-feeding items.",
          "Items that have been used, washed, installed, or damaged after delivery.",
          "Items missing the original packaging, accessories, manuals, or free gifts.",
          "Orders returned without contacting us first.",
        ],
      },
      {
        heading: "How to start a return",
        paragraphs: [
          `Email ${SUPPORT_EMAIL} with your order number, the phone number used at checkout, what is wrong, and a photo if the item is damaged or defective. We will confirm whether the return is approved and give you the next steps.`,
        ],
      },
      {
        heading: "Refunds and replacements",
        paragraphs: [
          "When a return is approved, we will tell you where to send the item or arrange a pickup. Once it reaches us and is checked, we will send a replacement or issue a refund. We agree the refund method with you, for example bKash or a bank transfer, and aim to process it within 7 business days. Cash-on-delivery orders are refunded through that agreed method, not by the courier.",
        ],
      },
      {
        heading: "Contact",
        paragraphs: [
          `Returns questions can be sent to ${SUPPORT_EMAIL}. Include the order number so we can find the order quickly.`,
        ],
      },
    ],
  },

  shipping: {
    title: "Shipping and delivery",
    description:
      "Where ThreeCart delivers, how orders are confirmed, delivery charges, Cash on Delivery, and tracking.",
    intro:
      "Every order is confirmed by phone before dispatch. Here is what to expect from confirmation to delivery.",
    updated: UPDATED,
    sections: [
      {
        heading: "Where we deliver",
        paragraphs: [
          "We deliver across Bangladesh through courier partners. Choose Inside CTG or Outside CTG at checkout; if you are unsure about your area, contact us before ordering.",
        ],
      },
      {
        heading: "Confirmation and dispatch",
        paragraphs: [
          "We call the phone number you enter at checkout to confirm the order, address, and delivery charge. Please keep that number reachable. We aim to hand confirmed orders to the courier within 72 hours.",
        ],
      },
      {
        heading: "Delivery time",
        paragraphs: [
          "Most orders arrive within 2–5 business days after dispatch. Remote areas, holidays, and bad weather can take longer. These are estimates, not guarantees.",
        ],
      },
      {
        heading: "Delivery charges",
        paragraphs: [
          "The delivery charge depends on your shipping method — Inside CTG or Outside CTG — and is shown at checkout before you place the order. The total on the confirmation page is the amount to pay the courier. We do not add hidden charges at the door.",
        ],
      },
      {
        heading: "Cash on Delivery",
        paragraphs: [
          "Pay the courier in cash when the parcel arrives. Check the parcel in front of the courier if possible. If it is damaged or the wrong item, follow the returns process instead of paying and keeping it.",
        ],
      },
      {
        heading: "Tracking",
        paragraphs: [
          "Use the Track Order page with the order number and the mobile number you used at checkout. If the tracking page does not recognise the order, contact us with the order number and the phone number used at checkout.",
        ],
      },
      {
        heading: "Failed delivery",
        paragraphs: [
          "The courier may call you before delivery. If repeated attempts fail because the phone is unreachable or the address is incomplete, the parcel may be returned and the order cancelled. Contact us as soon as you know you will be unavailable so we can coordinate.",
        ],
      },
      {
        heading: "Contact",
        paragraphs: [
          `Delivery questions can be sent to ${SUPPORT_EMAIL}. Include the order number and the phone number used at checkout.`,
        ],
      },
    ],
  },
};
