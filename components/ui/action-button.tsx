"use client";

import type { ComponentProps, ReactNode } from "react";
import { CheckCircle2, LoaderCircle } from "lucide-react";

type Props = ComponentProps<"button"> & {
  icon: ReactNode;
  pending: boolean;
  success?: boolean;
};

export function ActionButton({
  type = "button",
  icon,
  pending,
  success = false,
  style,
  disabled,
  className,
  children,
  ...props
}: Props) {
  return (
    <button
      type={type}
      disabled={disabled || pending || success}
      aria-busy={pending}
      className={`touch-manipulation motion-safe:transition-colors ${className ?? ""}`}
      style={success ? { ...style, backgroundColor: "#047857", color: "#ffffff", borderColor: "#047857", opacity: 1 } : style}
      {...props}
    >
      <span aria-hidden="true" className="grid size-[18px] shrink-0 place-items-center">
        {success ? <CheckCircle2 size={18} /> : pending ? <LoaderCircle size={17} className="motion-safe:animate-spin" /> : icon}
      </span>
      <span className="min-w-0 text-balance">{children}</span>
    </button>
  );
}
