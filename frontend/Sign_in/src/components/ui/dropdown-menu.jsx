import React, { createContext, useContext, useEffect, useRef, useState } from "react";

const DropdownContext = createContext(null);

export function DropdownMenu({ children }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);

  useEffect(() => {
    const handlePointerDown = (event) => {
      if (rootRef.current && !rootRef.current.contains(event.target)) setOpen(false);
    };
    document.addEventListener("pointerdown", handlePointerDown);
    return () => document.removeEventListener("pointerdown", handlePointerDown);
  }, []);

  return (
    <DropdownContext.Provider value={{ open, setOpen }}>
      <div ref={rootRef} className="relative">{children}</div>
    </DropdownContext.Provider>
  );
}

export function DropdownMenuTrigger({ asChild, children, ...props }) {
  const context = useContext(DropdownContext);
  if (asChild && React.isValidElement(children)) {
    return React.cloneElement(children, {
      ...props,
      onClick: (event) => {
        children.props.onClick?.(event);
        context?.setOpen((value) => !value);
      },
    });
  }
  return <button type="button" onClick={() => context?.setOpen((value) => !value)} {...props}>{children}</button>;
}

export function DropdownMenuContent({ className = "", align = "start", children, ...props }) {
  const context = useContext(DropdownContext);
  if (!context?.open) return null;

  return (
    <div
      className={`absolute top-full z-50 mt-2 ${align === "end" ? "right-0" : "left-0"} rounded-xl border border-slate-200 bg-white p-1 shadow-lg ${className}`}
      {...props}
    >
      {children}
    </div>
  );
}

export function DropdownMenuItem({ className = "", onSelect, children, ...props }) {
  const context = useContext(DropdownContext);
  return (
    <button
      type="button"
      className={`flex w-full cursor-pointer items-center rounded-lg px-3 py-2 text-left text-sm text-slate-700 hover:bg-slate-100 ${className}`}
      onClick={(event) => {
        onSelect?.(event);
        context?.setOpen(false);
      }}
      {...props}
    >
      {children}
    </button>
  );
}

export function DropdownMenuLabel({ className = "", ...props }) {
  return <div className={`px-3 py-2 ${className}`} {...props} />;
}

export function DropdownMenuSeparator({ className = "", ...props }) {
  return <div className={`my-1 h-px bg-slate-100 ${className}`} {...props} />;
}
