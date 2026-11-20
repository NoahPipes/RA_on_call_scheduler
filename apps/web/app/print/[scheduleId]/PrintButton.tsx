'use client';

export function PrintButton() {
  return (
    <button type="button" onClick={() => window.print()} className="min-h-11 rounded-xl bg-brand px-4 font-semibold text-white">
      Print
    </button>
  );
}
