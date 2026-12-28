"use client";

import { useState } from "react";
import { ChoiceButton } from "@/components/ChoiceButton";

const OPTIONS = ["Room 1", "Room 2", "Room 3"];

export function ChoiceDemo() {
  const [selected, setSelected] = useState("Room 1");

  return (
    <div className="choice-row">
      {OPTIONS.map((option) => (
        <ChoiceButton
          key={option}
          selected={selected === option}
          onClick={() => setSelected(option)}
        >
          {option}
        </ChoiceButton>
      ))}
    </div>
  );
}
