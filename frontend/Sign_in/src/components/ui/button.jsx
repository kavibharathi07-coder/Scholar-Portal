import * as React from "react";
import { twMerge } from "tailwind-merge";

function cn(...classes) {
  return twMerge(classes.filter(Boolean).join(" "));
}

const Button = React.forwardRef(
  (
    {
      className,
      variant = "default",
      size = "default",
      ...props
    },
    ref
  ) => {
    const variants = {
      default:
        "bg-slate-950 text-white shadow-sm hover:bg-slate-800",

      destructive:
        "bg-red-600 text-white hover:bg-red-700",

      outline:
        "border border-slate-300 bg-white text-slate-900 hover:bg-slate-100",

      secondary:
        "bg-slate-100 text-slate-900 hover:bg-slate-200",

      ghost:
        "text-slate-700 hover:bg-slate-100",

      link:
        "text-slate-900 underline-offset-4 hover:underline",
    };

    const sizes = {
      default:
        "h-10 px-4 py-2",

      sm:
        "h-9 rounded-md px-3",

      lg:
        "h-11 rounded-md px-8",

      icon:
        "h-10 w-10",
    };

    return (
      <button
        ref={ref}
        className={cn(
          "inline-flex cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-md text-sm font-medium transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50",
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      />
    );
  }
);

Button.displayName = "Button";

export { Button };