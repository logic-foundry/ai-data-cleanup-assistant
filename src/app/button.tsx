import type { ButtonHTMLAttributes } from "react";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary";
};

export default function Button({ variant = "primary", className = "", type = "button", ...props }: ButtonProps) {
  const appearance = variant === "primary"
    ? "bg-indigo-600 font-semibold text-white hover:bg-indigo-700"
    : "border border-slate-300 bg-white font-medium text-slate-700 hover:bg-slate-50";

  return <button {...props} type={type} className={`inline-flex items-center justify-center rounded-md px-3 py-2 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:cursor-not-allowed disabled:opacity-50 ${appearance} ${className}`} />;
}
