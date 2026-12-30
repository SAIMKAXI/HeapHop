"use client";

// Country-aware institution search. Pakistan uses HeapHop's HEC catalogue; other countries
// load their names from the public global directory. A missing entry can always be typed in.
import { useEffect, useId, useMemo, useState } from "react";
import { Check } from "lucide-react";
import { exactUniversity, searchUniversities, type University } from "./university-search";

export function UniversityPicker({
  universities, label, name, defaultValue = "", error, maxLength, idName,
  allowUnlisted = true, compact = false, searchHint, countryCode,
}: {
  universities: University[];
  label: string;
  name: string;
  defaultValue?: string;
  error?: string;
  maxLength?: number;
  /** Also submit the picked university's id under this name ("" when none is picked). */
  idName?: string;
  /** Offer "keep what I typed" for a university that is not listed. */
  allowUnlisted?: boolean;
  compact?: boolean;
  /** Context-specific helper when the user has not selected a country yet. */
  searchHint?: string;
  /** ISO country code; Pakistan keeps using the HEC catalogue passed by the server. */
  countryCode?: string;
}) {
  const base = useId();
  const inputId = compact ? `${base}-input` : `f-${name}`;
  const [value, setValue] = useState(defaultValue);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [directoryResult, setDirectoryResult] = useState<{
    countryCode: string;
    universities: University[];
    unavailable: boolean;
  } | null>(null);

  useEffect(() => {
    if (!countryCode || countryCode === "PK") return;

    const controller = new AbortController();
    fetch(`/api/universities?country=${encodeURIComponent(countryCode)}`, { signal: controller.signal })
      .then(async (response) => {
        const result = await response.json() as { universities?: unknown };
        if (!response.ok || !Array.isArray(result.universities)) {
          throw new Error("University directory unavailable.");
        }
        const list = result.universities.filter((item): item is University =>
          typeof item === "object" && item !== null &&
          typeof (item as University).id === "number" &&
          typeof (item as University).name === "string" &&
          Array.isArray((item as University).aliases)
        );
        setDirectoryResult({ countryCode, universities: list, unavailable: false });
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setDirectoryResult({ countryCode, universities: [], unavailable: true });
        }
      });

    return () => controller.abort();
  }, [countryCode]);

  const currentDirectory = directoryResult?.countryCode === countryCode ? directoryResult : null;
  const loadingInternational = Boolean(countryCode && countryCode !== "PK" && !currentDirectory);
  const directoryUnavailable = Boolean(currentDirectory?.unavailable);
  const internationalUniversities = currentDirectory?.universities ?? [];
  const catalogue = countryCode && countryCode !== "PK" ? internationalUniversities : universities;
  const matches = useMemo(() => searchUniversities(catalogue, value), [catalogue, value]);
  const exact = useMemo(() => exactUniversity(catalogue, value), [catalogue, value]);
  const showUnlisted = allowUnlisted && !loadingInternational && value.trim().length >= 2 && !exact;
  const options = [
    ...matches.map((u) => ({ kind: "uni" as const, u })),
    ...(showUnlisted ? [{ kind: "unlisted" as const }] : []),
  ];
  const expanded = open && options.length > 0;

  const pick = (index: number) => {
    const option = options[index];
    if (option?.kind === "uni") setValue(option.u.name);
    setOpen(false);
    setActive(-1);
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) { setOpen(true); setActive(0); return; }
      const delta = event.key === "ArrowDown" ? 1 : -1;
      setActive((current) => options.length ? (current + delta + options.length) % options.length : -1);
    } else if (event.key === "Enter" && expanded && active >= 0) {
      event.preventDefault();
      pick(active);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      setOpen(false);
    }
  };

  const hintId = `${base}-hint`;
  const hint = error ? null
    : loadingInternational ? <span>Loading universities for this country… You can still enter the name manually.</span>
    : directoryUnavailable ? <span>University suggestions are temporarily unavailable. Enter the full institution name manually.</span>
    : exact ? <span className="flex items-center gap-1 text-success"><Check size={12} aria-hidden /> {countryCode === "PK" || !countryCode ? `Saved as ${exact.name}` : "Listed in this country"}</span>
    : value.trim().length >= 2 && allowUnlisted ? <span>Not in the list yet. Keep the name as you typed it.</span>
    : allowUnlisted ? <span>{searchHint ?? "Start typing to search for your institution."}</span> : null;

  return (
    <div className={compact ? "relative" : "relative mb-4"} data-university-picker>
      <label htmlFor={inputId} className={compact ? "sr-only" : "mb-1.5 block text-sm font-semibold"}>{label}</label>
      <input
        id={inputId}
        name={name}
        value={value}
        maxLength={maxLength}
        required
        autoComplete="off"
        spellCheck={false}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={expanded}
        aria-controls={`${base}-list`}
        aria-activedescendant={expanded && active >= 0 ? `${base}-opt-${active}` : undefined}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${inputId}-err` : hint ? hintId : undefined}
        placeholder={compact ? "Search the list…" : undefined}
        onChange={(event) => { setValue(event.target.value); setOpen(true); setActive(-1); }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          // Keep the in-flow suggestion list mounted through the current pointer event.
          // Collapsing it immediately shifts the submit button and can cancel its click.
          window.setTimeout(() => setOpen(false), 0);
        }}
        onKeyDown={onKeyDown}
        className="w-full rounded-lg border-2 border-card-border bg-background px-3 py-2.5 text-base outline-none transition-colors focus:border-accent aria-invalid:border-danger sm:text-sm lg:py-2"
      />
      {idName && <input type="hidden" name={idName} value={exact ? String(exact.id) : ""} />}
      {expanded && (
        <ul
          id={`${base}-list`}
          role="listbox"
          aria-label={label}
          className={(compact ? "absolute inset-x-0 top-full z-30 mt-1 " : "relative mt-1 mb-2 ") + "max-h-72 overflow-y-auto rounded-lg border-2 border-card-border bg-card p-1 shadow-xl"}
        >
          {options.map((option, index) => (
            <li
              key={option.kind === "uni" ? option.u.id : "unlisted"}
              id={`${base}-opt-${index}`}
              role="option"
              aria-selected={index === active}
              data-university-option={option.kind === "uni" ? option.u.name : undefined}
              data-university-unlisted={option.kind === "unlisted" || undefined}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(index)}
              onMouseEnter={() => setActive(index)}
              className={`cursor-pointer rounded-md px-3 py-2.5 text-sm lg:py-2 ${index === active ? "bg-accent/15 text-foreground" : "text-muted-foreground"}`}
            >
              {option.kind === "uni" ? (
                <span className="text-foreground">{option.u.name}</span>
              ) : (
                <span>Keep &ldquo;{value.trim()}&rdquo; · my university isn&rsquo;t listed</span>
              )}
            </li>
          ))}
        </ul>
      )}
      {error
        ? <p id={`${inputId}-err`} className="mt-1 text-xs text-danger" data-field-error={name}>{error}</p>
        : hint ? <p id={hintId} className="mt-1 text-xs text-muted-foreground" data-university-hint>{hint}</p> : null}
    </div>
  );
}
