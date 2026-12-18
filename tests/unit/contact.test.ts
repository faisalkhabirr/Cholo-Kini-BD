import { describe, expect, it } from "vitest";
import {
  SUPPORT_EMAIL_PUBLIC,
  SUPPORT_PHONE,
  SUPPORT_WHATSAPP,
  supportMailtoHref,
  supportTelHref,
  supportWhatsAppHref,
} from "@/lib/contact";

describe("public contact details", () => {
  it("exposes the approved phone, WhatsApp and email values", () => {
    expect(SUPPORT_PHONE).toBe("+8801895712707");
    expect(SUPPORT_WHATSAPP).toBe("+8801895712707");
    expect(SUPPORT_EMAIL_PUBLIC).toBe("threecartshopbd@gmail.com");
  });

  it("builds tel, WhatsApp and mailto links safely", () => {
    expect(supportTelHref()).toBe("tel:+8801895712707");
    expect(supportWhatsAppHref()).toBe("https://wa.me/8801895712707");
    expect(supportWhatsAppHref(SUPPORT_WHATSAPP, "Hi ThreeCart")).toBe(
      "https://wa.me/8801895712707?text=Hi%20ThreeCart",
    );
    expect(supportMailtoHref()).toBe("mailto:threecartshopbd@gmail.com");
  });
});
