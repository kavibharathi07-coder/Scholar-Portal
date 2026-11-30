import React from "react";

export function Avatar({ className = "", ...props }) {
  return <div className={`relative flex shrink-0 overflow-hidden rounded-full ${className}`} {...props} />;
}

export function AvatarImage({ className = "", ...props }) {
  return <img className={`aspect-square h-full w-full object-cover ${className}`} {...props} />;
}

export function AvatarFallback({ className = "", ...props }) {
  return (
    <div className={`flex h-full w-full items-center justify-center rounded-full bg-slate-100 text-slate-700 ${className}`} {...props} />
  );
}
