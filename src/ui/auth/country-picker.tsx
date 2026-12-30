"use client";

import { COUNTRIES } from "@/shared/countries";

export function CountryPicker({ value, onChange, error, disabled = false }: {
  value: string;
  onChange: (value: string) => void;
  error?: string;
  disabled?: boolean;
}) {
  return (
    <div className="mb-4">
      <label htmlFor="f-countryCode" className="mb-1.5 block text-sm font-semibold">Country or territory</label>
      <select
        id="f-countryCode"
        name="countryCode"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required
        disabled={disabled}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "f-countryCode-err" : "f-countryCode-hint"}
        className="w-full rounded-lg border-2 border-card-border bg-background px-3 py-2.5 text-base outline-none transition-colors focus:border-accent aria-invalid:border-danger disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm lg:py-2"
        data-country-picker
      >
        <option value="">Select your country</option>
        {COUNTRIES.map((country) => <option key={country.code} value={country.code}>{country.name}</option>)}
      </select>
      {error
        ? <p id="f-countryCode-err" className="mt-1 text-xs text-danger" data-field-error="countryCode">{error}</p>
        : <p id="f-countryCode-hint" className="mt-1 text-xs text-muted-foreground">Choose where your institution is located.</p>}
    </div>
  );
}
