"use client";

export function SearchBox({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  return (
    <label className="search-box">
      Search
      <input value={value} onChange={(event) => onChange(event.target.value)} />
    </label>
  );
}
