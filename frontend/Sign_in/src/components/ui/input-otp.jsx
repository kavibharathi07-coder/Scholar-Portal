import * as React from "react"
import { OTPInput, OTPInputContext, REGEXP_ONLY_DIGITS } from "input-otp"

import { cn } from "../../lib/utils"

const InputOTP = React.forwardRef(function InputOTP(
  { className, containerClassName, ...props },
  ref
) {
  return (
    <OTPInput
      ref={ref}
      containerClassName={cn(
        "flex items-center gap-2 has-disabled:opacity-50",
        containerClassName
      )}
      className={cn("disabled:cursor-not-allowed", className)}
      {...props}
    />
  )
})

const InputOTPGroup = React.forwardRef(function InputOTPGroup(
  { className, ...props },
  ref
) {
  return (
    <div
      ref={ref}
      className={cn("flex items-center", className)}
      {...props}
    />
  )
})

const InputOTPSlot = React.forwardRef(function InputOTPSlot(
  { index, className, ...props },
  ref
) {
  const inputOTPContext = React.useContext(OTPInputContext)
  const { char, hasFakeCaret, isActive } = inputOTPContext.slots[index]

  return (
    <div
      ref={ref}
      className={cn(
        "relative flex h-11 w-11 items-center justify-center border border-slate-300 bg-white text-lg font-medium transition-all first:rounded-l-md first:border-r-0 last:rounded-r-md last:border-l-0",
        isActive && "z-10 border-amber-500 ring-2 ring-amber-500",
        className
      )}
      {...props}
    >
      {char}
      {hasFakeCaret && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="h-5 w-px animate-pulse bg-slate-900" />
        </div>
      )}
    </div>
  )
})

export { InputOTP, InputOTPGroup, InputOTPSlot, REGEXP_ONLY_DIGITS }
