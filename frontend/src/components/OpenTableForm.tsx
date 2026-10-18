"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";

export function OpenTableForm() {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [table, setTable] = useState("");
  const [error, setError] = useState<string | null>(null);

  function openMenu(event?: React.FormEvent) {
    event?.preventDefault();
    const number = Number(table);
    if (!Number.isInteger(number) || number < 1) {
      setError("Enter your table number to open the menu.");
      inputRef.current?.focus();
      return;
    }
    router.push(`/r/4am/t/${number}`);
  }

  return (
    <form onSubmit={openMenu} className="menu-card p-4 sm:p-5">
      <label htmlFor="table-number" className="text-sm font-medium">
        Table number
      </label>
      <input
        id="table-number"
        ref={inputRef}
        inputMode="numeric"
        value={table}
        onChange={(event) => {
          setTable(event.target.value);
          setError(null);
        }}
        placeholder="From the card on your table"
        className="menu-input mt-2"
      />
      {error && (
        <p role="alert" className="mt-2 text-sm text-[var(--danger)]">
          {error}
        </p>
      )}
      <button type="submit" className="menu-btn mt-4">
        Explore Menu <ArrowRight className="h-4 w-4" />
      </button>
    </form>
  );
}
