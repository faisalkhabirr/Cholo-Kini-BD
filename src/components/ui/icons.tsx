import type { SVGProps } from "react";

type IconProps = {
  className?: string;
};

const base = {
  viewBox: "0 0 24 24",
  fill: "none",
  xmlns: "http://www.w3.org/2000/svg",
  "aria-hidden": true,
  focusable: "false",
} as const;

const stroke = {
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

function Svg({
  className = "h-5 w-5",
  children,
  ...rest
}: IconProps & SVGProps<SVGSVGElement>) {
  return (
    <svg {...base} className={className} {...rest}>
      {children}
    </svg>
  );
}

export function CartIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M2.75 4.5h1.9a1 1 0 0 1 .97.76l.68 2.84" {...stroke} />
      <path
        d="M6.3 8.1h13.15a1 1 0 0 1 .97 1.24l-1.28 5.1a2 2 0 0 1-1.94 1.52H9.4a2 2 0 0 1-1.94-1.52L6.3 8.1Z"
        fill="currentColor"
        fillOpacity=".18"
        {...stroke}
      />
      <circle cx="9.9" cy="19.2" r="1.55" fill="currentColor" />
      <circle cx="17" cy="19.2" r="1.55" fill="currentColor" />
    </Svg>
  );
}

export function SearchIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <circle
        cx="10.8"
        cy="10.8"
        r="6.4"
        fill="currentColor"
        fillOpacity=".16"
        {...stroke}
        strokeWidth={1.8}
      />
      <path d="M15.6 15.6l4.65 4.65" {...stroke} strokeWidth={2.1} />
      <path
        d="M8.2 8.4a3.6 3.6 0 0 1 2.5-1.5"
        {...stroke}
        strokeWidth={1.5}
        opacity=".7"
      />
    </Svg>
  );
}

export function MenuIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <rect x="3.5" y="6" width="17" height="2.2" rx="1.1" fill="currentColor" />
      <rect x="3.5" y="10.9" width="17" height="2.2" rx="1.1" fill="currentColor" />
      <rect x="3.5" y="15.8" width="17" height="2.2" rx="1.1" fill="currentColor" />
    </Svg>
  );
}

export function MoreIcon({ className }: IconProps) {
  return <MenuIcon className={className} />;
}

export function TrackIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path
        d="M2.9 6.3h10.8a.9.9 0 0 1 .9.9v8.4H4a1.1 1.1 0 0 1-1.1-1.1V6.9a.6.6 0 0 1 .3-.6Z"
        fill="currentColor"
        fillOpacity=".18"
        {...stroke}
      />
      <path
        d="M14.6 9.4h3.1a1 1 0 0 1 .82.43l1.98 2.8c.16.22.25.49.25.77v1.62a1.05 1.05 0 0 1-1.05 1.05h-.9"
        fill="currentColor"
        fillOpacity=".12"
        {...stroke}
      />
      <circle
        cx="7.2"
        cy="17.4"
        r="1.9"
        fill="currentColor"
        fillOpacity=".2"
        {...stroke}
      />
      <circle cx="7.2" cy="17.4" r=".65" fill="currentColor" />
      <circle
        cx="17.4"
        cy="17.4"
        r="1.9"
        fill="currentColor"
        fillOpacity=".2"
        {...stroke}
      />
      <circle cx="17.4" cy="17.4" r=".65" fill="currentColor" />
    </Svg>
  );
}

export function HelpIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <circle
        cx="12"
        cy="12"
        r="8.4"
        fill="currentColor"
        fillOpacity=".14"
        {...stroke}
      />
      <path
        d="M9.7 9.5a2.45 2.45 0 1 1 3.87 1.96c-.86.6-1.57 1.12-1.57 2.14"
        {...stroke}
        strokeWidth={1.8}
      />
      <circle cx="12" cy="16.7" r="1.05" fill="currentColor" />
    </Svg>
  );
}

export function ShopIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path
        d="M5.3 8.2h13.4l-1.05 9.9a2.1 2.1 0 0 1-2.09 1.88H8.44a2.1 2.1 0 0 1-2.09-1.88L5.3 8.2Z"
        fill="currentColor"
        fillOpacity=".18"
        {...stroke}
      />
      <path d="M8.7 8.1V6.5a3.3 3.3 0 0 1 6.6 0v1.6" {...stroke} />
      <path
        d="M9.2 12.2h5.6"
        {...stroke}
        strokeWidth={1.4}
        opacity=".55"
      />
    </Svg>
  );
}

export function AboutIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path
        d="M3.8 9.8l1.4-4.2A1.5 1.5 0 0 1 6.63 4.5h10.74a1.5 1.5 0 0 1 1.43 1.1l1.4 4.2"
        fill="currentColor"
        fillOpacity=".16"
        {...stroke}
      />
      <path
        d="M4.2 9.8a2 2 0 0 0 3.9 0 2 2 0 0 0 3.9 0 2 2 0 0 0 3.9 0 2 2 0 0 0 3.9 0"
        {...stroke}
        strokeWidth={1.6}
      />
      <path
        d="M5.2 9.7v8.1a1.3 1.3 0 0 0 1.3 1.3h11a1.3 1.3 0 0 0 1.3-1.3V9.7"
        fill="currentColor"
        fillOpacity=".16"
        {...stroke}
      />
      <path
        d="M9.7 19.1v-4.5h4.6v4.5"
        fill="currentColor"
        fillOpacity=".2"
        {...stroke}
        strokeWidth={1.5}
      />
    </Svg>
  );
}

export function PhoneIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path
        d="M7.1 3.9H5.4A2.1 2.1 0 0 0 3.3 6.2c.4 7.7 6.8 14.1 14.5 14.5a2.1 2.1 0 0 0 2.3-2.1v-1.7a1.3 1.3 0 0 0-.98-1.26l-2.9-.85a1.3 1.3 0 0 0-1.34.43l-1.14 1.3a12.7 12.7 0 0 1-5.03-5.03l1.3-1.14a1.3 1.3 0 0 0 .43-1.34l-.85-2.9A1.3 1.3 0 0 0 7.1 3.9Z"
        fill="currentColor"
        fillOpacity=".18"
        {...stroke}
      />
    </Svg>
  );
}

export function WhatsappIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path
        fill="currentColor"
        d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413Z"
      />
    </Svg>
  );
}

export function BanknoteIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <g transform="rotate(-6 12 12)">
        <rect
          x="4.6"
          y="4.3"
          width="16.4"
          height="9.4"
          rx="2"
          fill="currentColor"
          fillOpacity=".24"
          stroke="currentColor"
          strokeWidth="1.4"
        />
      </g>
      <rect
        x="2.6"
        y="7.4"
        width="18.8"
        height="11.4"
        rx="2.2"
        fill="currentColor"
        fillOpacity=".16"
        {...stroke}
      />
      <circle
        cx="12"
        cy="13.1"
        r="2.85"
        fill="currentColor"
        fillOpacity=".3"
        stroke="currentColor"
        strokeWidth="1.5"
      />
      <path d="M12 11.65l1.45 1.45L12 14.55l-1.45-1.45L12 11.65Z" fill="currentColor" />
      <path
        d="M5.5 10.4h1.4M17.1 15.8h1.4"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity=".65"
      />
      <path
        d="M5.5 15.8h1.4M17.1 10.4h1.4"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        opacity=".35"
      />
    </Svg>
  );
}

export function ShieldCheckIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path
        d="M12 3.1l7.2 2.8v5.55c0 4.5-2.95 7.7-7.2 9.45-4.25-1.75-7.2-4.95-7.2-9.45V5.9L12 3.1Z"
        fill="currentColor"
        fillOpacity=".16"
        {...stroke}
      />
      <path d="M8.7 12.1l2.25 2.25 4.4-4.6" {...stroke} strokeWidth={2} />
    </Svg>
  );
}

export const ShieldIcon = ShieldCheckIcon;

export function MapPinIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path
        d="M12 21.2c1.1-.85 7-5.55 7-11.15a7 7 0 1 0-14 0c0 5.6 5.9 10.3 7 11.15Z"
        fill="currentColor"
        fillOpacity=".16"
        {...stroke}
      />
      <circle cx="12" cy="9.9" r="2.45" fill="currentColor" />
    </Svg>
  );
}

export function MailIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <rect
        x="2.7"
        y="5.3"
        width="18.6"
        height="13.4"
        rx="2.6"
        fill="currentColor"
        fillOpacity=".16"
        {...stroke}
      />
      <path d="M4.3 7.4L12 13l7.7-5.6" {...stroke} />
    </Svg>
  );
}

export function CheckIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M5 12.6l4.2 4.2L19 7" {...stroke} strokeWidth={2.2} />
    </Svg>
  );
}

export function CloseIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M6 6l12 12M18 6L6 18" {...stroke} strokeWidth={2} />
    </Svg>
  );
}

export function PlusIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M12 5.5v13M5.5 12h13" {...stroke} strokeWidth={2} />
    </Svg>
  );
}

export function MinusIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M5.5 12h13" {...stroke} strokeWidth={2} />
    </Svg>
  );
}

export function ChevronLeftIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M14.5 6.5L9 12l5.5 5.5" {...stroke} strokeWidth={2} />
    </Svg>
  );
}

export function ChevronRightIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M9.5 6.5L15 12l-5.5 5.5" {...stroke} strokeWidth={2} />
    </Svg>
  );
}

export function ArrowLeftIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M19 12H5M11 6l-6 6 6 6" {...stroke} strokeWidth={1.9} />
    </Svg>
  );
}

export function ArrowRightIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M5 12h14M13 6l6 6-6 6" {...stroke} strokeWidth={1.9} />
    </Svg>
  );
}

export function ArrowUpIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M12 19V5M6 11l6-6 6 6" {...stroke} strokeWidth={1.9} />
    </Svg>
  );
}

export function ArrowDownIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path d="M12 5v14M6 13l6 6 6-6" {...stroke} strokeWidth={1.9} />
    </Svg>
  );
}

export function ZoomInIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <circle
        cx="10.7"
        cy="10.7"
        r="6.3"
        fill="currentColor"
        fillOpacity=".12"
        {...stroke}
        strokeWidth={1.8}
      />
      <path d="M15.4 15.4l4.8 4.8" {...stroke} strokeWidth={2.1} />
      <path d="M10.7 8v5.4M8 10.7h5.4" {...stroke} strokeWidth={1.7} />
    </Svg>
  );
}

export function ZoomOutIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <circle
        cx="10.7"
        cy="10.7"
        r="6.3"
        fill="currentColor"
        fillOpacity=".12"
        {...stroke}
        strokeWidth={1.8}
      />
      <path d="M15.4 15.4l4.8 4.8" {...stroke} strokeWidth={2.1} />
      <path d="M8 10.7h5.4" {...stroke} strokeWidth={1.7} />
    </Svg>
  );
}

export function AlertTriangleIcon({ className }: IconProps) {
  return (
    <Svg className={className}>
      <path
        d="M10.3 4.3L2.9 17.1A2 2 0 0 0 4.65 20h14.7a2 2 0 0 0 1.74-2.9L13.7 4.3a2 2 0 0 0-3.4 0Z"
        fill="currentColor"
        fillOpacity=".16"
        {...stroke}
      />
      <path d="M12 9v4.2" {...stroke} strokeWidth={2} />
      <circle cx="12" cy="16.2" r="1.05" fill="currentColor" />
    </Svg>
  );
}
