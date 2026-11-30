import React from "react";

export function Badge({ className = "", variant = "default", ...props }) {
  const variants = {
    default: "border-transparent bg-slate-900 text-white",
    secondary: "border-transparent bg-slate-100 text-slate-700",
  };

  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold ${variants[variant] || variants.default} ${className}`}
      {...props}
    />
  );
}
