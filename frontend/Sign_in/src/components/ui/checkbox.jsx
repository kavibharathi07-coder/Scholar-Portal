import React from "react";

export const Checkbox = React.forwardRef(function Checkbox(
  { className = "", checked, onCheckedChange, ...props },
  ref
) {
  return (
    <input
      ref={ref}
      type="checkbox"
      checked={checked}
      onChange={(event) => onCheckedChange?.(event.target.checked)}
      className={`h-4 w-4 rounded border-slate-300 text-indigo-600 ${className}`}
      {...props}
    />
  );
});
