import type { ReactNode } from "react";

type ExerciseBookRowProps = {
  time: string;
  children: ReactNode;
};

export function ExerciseBookRow({ time, children }: ExerciseBookRowProps) {
  return (
    <div className="exercise-row">
      <div className="exercise-time">{time}</div>
      <div className="exercise-body">{children}</div>
    </div>
  );
}
