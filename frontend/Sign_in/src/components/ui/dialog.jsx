import React, { createContext, useContext } from "react";

const DialogContext = createContext(null);

export function Dialog({ open, onOpenChange, children }) {
  return (
    <DialogContext.Provider value={{ open, onOpenChange }}>
      {open ? children : null}
    </DialogContext.Provider>
  );
}

export function DialogContent({ className = "", children, ...props }) {
  const context = useContext(DialogContext);
  if (!context?.open) return null;

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-sm" onMouseDown={(event) => {
      if (event.target === event.currentTarget) context.onOpenChange?.(false);
    }}>
      <div className={`w-full rounded-2xl border border-slate-200 bg-white p-6 shadow-2xl ${className}`} {...props}>{children}</div>
    </div>
  );
}

export function DialogHeader({ className = "", ...props }) {
  return <div className={`flex flex-col space-y-2 text-left ${className}`} {...props} />;
}

export function DialogFooter({ className = "", ...props }) {
  return <div className={`flex items-center justify-end gap-2 ${className}`} {...props} />;
}

export function DialogTitle({ className = "", ...props }) {
  return <h2 className={`text-lg font-semibold text-slate-900 ${className}`} {...props} />;
}

export function DialogDescription({ className = "", ...props }) {
  return <p className={`text-sm text-slate-500 ${className}`} {...props} />;
}
