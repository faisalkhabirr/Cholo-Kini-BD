import Image from "next/image";

type BrandIconProps = {
  className?: string;
};

/** Full-colour Cash on Delivery wallet artwork from public/brand. */
export function CashLogoIcon({ className = "h-5 w-5" }: BrandIconProps) {
  return (
    <Image
      src="/brand/CashLogo.png"
      alt=""
      width={221}
      height={223}
      sizes="24px"
      className={`object-contain ${className}`}
    />
  );
}

/** Full-colour nationwide delivery scooter artwork from public/brand. */
export function DeliveryLogoIcon({ className = "h-5 w-5" }: BrandIconProps) {
  return (
    <Image
      src="/brand/deliveryLogo.png"
      alt=""
      width={181}
      height={181}
      sizes="24px"
      className={`object-contain ${className}`}
    />
  );
}
