import React from "react";

export function Separator({ className = "", orientation = "horizontal", ...props }) {
  return (
    <div
      role="separator"
      aria-orientation={orientation}
      className={orientation === "vertical" ? `h-full w-px bg-slate-200 ${className}` : `h-px w-full bg-slate-200 ${className}`}
      {...props}
    />
  );
}
