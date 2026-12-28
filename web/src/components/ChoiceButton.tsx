"use client";

import type { ButtonHTMLAttributes } from "react";

type ChoiceButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  selected?: boolean;
};

export function ChoiceButton({ selected = false, className = "", ...props }: ChoiceButtonProps) {
  return (
    <button
      type="button"
      className={`choice-button ${selected ? "choice-button-selected" : ""} ${className}`.trim()}
      aria-pressed={selected}
      {...props}
    />
  );
}
