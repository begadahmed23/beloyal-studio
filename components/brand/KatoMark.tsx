"use client";

import { KATO_MARK } from "@/lib/business/demo-cafe-cards";

type Props = {
  active?: boolean;
  size?: number;
  className?: string;
};

export default function KatoMark({
  active = false,
  size = 42,
  className,
}: Props) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 500 500"
      width={size}
      height={size}
      fill="none"
      className={className}
      style={{
        overflow: "visible",
      }}
    >
      <path fill="currentColor" fillRule="evenodd" d={KATO_MARK} />
    </svg>
  );
}
