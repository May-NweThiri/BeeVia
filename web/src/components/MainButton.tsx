import type { ButtonHTMLAttributes } from "react";

export function MainButton({ className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button className={`main-button ${className}`.trim()} {...props} />;
}
