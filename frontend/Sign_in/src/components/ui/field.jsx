import * as React from "react";
import { cn } from "../../lib/utils";

export function Field({ className = "", ...props }) {
  return <div className={cn("grid gap-2", className)} {...props} />;
}

export function FieldLabel({ className = "", ...props }) {
  return (
    <label
      className={cn("text-sm font-medium leading-none text-slate-700", className)}
      {...props}
    />
  );
}

export function FieldDescription({ className = "", ...props }) {
  return (
    <p
      className={cn("text-xs text-slate-500", className)}
      {...props}
    />
  );
}
