// The four charts on the admin Overview.
import type { AdminStats } from "@/server/queries/admin";
import { card } from "@/ui/styles";

type SignupDay = { day: string; count: number };
type RoleCount = { role: string; count: number };

export const numberLabel = (value: number) => new Intl.NumberFormat("en", { maximumFractionDigits: 0 }).format(value);
const chartCard = `${card} min-w-0`;

function SignupTrendChart({ data, asOfDate }: { data: SignupDay[]; asOfDate: string }) {
  const counts = new Map(data.map((entry) => [entry.day.slice(0, 10), entry.count]));
  const end = new Date(asOfDate + "T00:00:00.000Z");
  const days = Array.from({ length: 30 }, (_, index) => {
    const date = new Date(end);
    date.setUTCDate(date.getUTCDate() - 29 + index);
    const day = date.toISOString().slice(0, 10);
    return { day, count: counts.get(day) ?? 0 };
  });
  const total = days.reduce((sum, item) => sum + item.count, 0);
  const average = total / 30;
  const peak = Math.max(1, ...days.map((item) => item.count));
  const plotted = days.map((item, index) => ({
    ...item,
    x: 34 + (index / 29) * 646,
    y: 130 - (item.count / peak) * 102,
  }));
  const line = plotted.map((point, index) =>
    (index === 0 ? "M " : "L ") + point.x.toFixed(1) + " " + point.y.toFixed(1)
  ).join(" ");
  const area = line + " L " + plotted[plotted.length - 1].x.toFixed(1) + " 132 L " + plotted[0].x.toFixed(1) + " 132 Z";
  const labels = [0, 7, 14, 21, 29].map((index) => days[index]);

  return (
    <section className={chartCard} data-insight-chart="signups">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="font-bold">Sign-up trend</h2>
        </div>
        <span className="rounded-full border border-card-border px-3 py-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">30 days</span>
      </div>
      <div className="mt-4 flex flex-wrap items-end gap-x-6 gap-y-2">
        <div>
          <p className="text-2xl font-bold tabular-nums">{numberLabel(total)}</p>
          <p className="text-[11px] text-muted-foreground">New accounts</p>
        </div>
        <div>
          <p className="text-sm font-semibold tabular-nums">{average.toFixed(1)}</p>
          <p className="text-[11px] text-muted-foreground">Daily average</p>
        </div>
      </div>
      {total === 0 ? (
        <div className="mt-4 flex h-40 items-center justify-center rounded-xl border border-dashed border-card-border text-sm text-muted-foreground">
          No sign-ups in this period.
        </div>
      ) : (
        <div className="mt-3">
          <svg viewBox="0 0 700 150" role="img" aria-label="Daily new account trend for the last 30 days" className="h-40 w-full overflow-visible">
            {[28, 79, 132].map((y) => (
              <line key={y} x1="34" x2="686" y1={y} y2={y} stroke="currentColor" opacity="0.12" strokeDasharray="3 5" />
            ))}
            <path d={area} fill="currentColor" opacity="0.08" className="text-accent" />
            <path d={line} fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="text-accent" />
            {plotted.filter((_, index) => index % 5 === 0 || index === plotted.length - 1).map((point) => (
              <circle key={point.day} cx={point.x} cy={point.y} r="3.5" fill="currentColor" className="text-accent">
                <title>{point.day + ": " + point.count + " sign-ups"}</title>
              </circle>
            ))}
            <text x="27" y="31" textAnchor="end" className="fill-muted-foreground" fontSize="10">{peak}</text>
            <text x="27" y="82" textAnchor="end" className="fill-muted-foreground" fontSize="10">{Math.round(peak / 2)}</text>
            <text x="27" y="135" textAnchor="end" className="fill-muted-foreground" fontSize="10">0</text>
          </svg>
          <div className="ml-8 grid grid-cols-5 text-[10px] text-muted-foreground">
            {labels.map((item) => (
              <span key={item.day} className="tabular-nums">
                {new Date(item.day + "T00:00:00.000Z").toLocaleDateString("en", { month: "short", day: "numeric", timeZone: "UTC" })}
              </span>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}

function AccountHealthChart({ total, disabled }: { total: number; disabled: number }) {
  const safeTotal = Math.max(0, total);
  const safeDisabled = Math.min(safeTotal, Math.max(0, disabled));
  const active = Math.max(0, safeTotal - safeDisabled);
  const activePercent = safeTotal > 0 ? Math.round((active / safeTotal) * 100) : 0;

  return (
    <section className={chartCard} data-insight-chart="account-health">
      <div className="flex items-start justify-between gap-3">
        <h2 className="font-bold">Account health</h2>
        <span className="rounded-full border border-card-border px-3 py-1 text-[11px] font-semibold tabular-nums text-muted-foreground">{activePercent}% active</span>
      </div>
      <div className="mt-7" role="img" aria-label={numberLabel(active) + " active, " + numberLabel(safeDisabled) + " disabled"}>
        <div className="flex h-3 overflow-hidden rounded-full bg-background">
          <span className="h-full rounded-l-full bg-accent" style={{ width: (safeTotal ? (active / safeTotal) * 100 : 0) + "%" }} />
          <span className="h-full bg-muted-foreground/50" style={{ width: (safeTotal ? (safeDisabled / safeTotal) * 100 : 0) + "%" }} />
        </div>
      </div>
      <div className="mt-5 grid grid-cols-2 gap-4">
        <div>
          <p className="flex items-center gap-2 text-xs text-muted-foreground"><span className="h-2 w-2 rounded-full bg-accent" />Active</p>
          <p className="mt-1 text-xl font-semibold tabular-nums">{numberLabel(active)}</p>
        </div>
        <div>
          <p className="flex items-center gap-2 text-xs text-muted-foreground"><span className="h-2 w-2 rounded-full bg-muted-foreground/60" />Disabled</p>
          <p className="mt-1 text-xl font-semibold tabular-nums">{numberLabel(safeDisabled)}</p>
        </div>
      </div>
      <p className="mt-4 border-t border-card-border pt-3 text-xs tabular-nums text-muted-foreground">{numberLabel(safeTotal)} total</p>
    </section>
  );
}

const ROLE_DISPLAY = [
  { role: "student", label: "Students", color: "bg-accent" },
  { role: "teacher", label: "Teachers", color: "bg-accent/65" },
  { role: "admin", label: "Admins", color: "bg-accent/30" },
];

function AccountMixChart({ roles }: { roles: RoleCount[] }) {
  const counts = new Map(roles.map((item) => [item.role, item.count]));
  const items = ROLE_DISPLAY.map((item) => ({ ...item, count: counts.get(item.role) ?? 0 }));
  const total = items.reduce((sum, item) => sum + item.count, 0);

  return (
    <section className={chartCard} data-insight-chart="account-mix">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-bold">Account mix</h2>
        </div>
        <span className="text-sm font-semibold tabular-nums">{numberLabel(total)} <span className="text-xs font-normal text-muted-foreground">accounts</span></span>
      </div>
      {total === 0 ? (
        <div className="mt-5 flex h-32 items-center justify-center rounded-xl border border-dashed border-card-border text-sm text-muted-foreground">No account-role data yet.</div>
      ) : (
        <>
          <div className="mt-6 flex h-3 w-full overflow-hidden rounded-full bg-background" role="img" aria-label={items.map((item) => item.label + ": " + item.count).join(", ")}>
            {items.map((item) => item.count > 0 && (
              <span key={item.role} className={item.color + " h-full"} style={{ width: (item.count / total * 100) + "%" }} />
            ))}
          </div>
          <div className="mt-5 space-y-4">
            {items.map((item) => (
              <div key={item.role} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3" data-account-role={item.role}>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-sm">
                    <span className={"h-2.5 w-2.5 shrink-0 rounded-full " + item.color} />
                    <span>{item.label}</span>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-background">
                    <div className={item.color + " h-full rounded-full"} style={{ width: (item.count / total * 100) + "%" }} />
                  </div>
                </div>
                <span className="text-sm font-semibold tabular-nums">{numberLabel(item.count)}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}

function UniversityChart({ universities }: { universities: AdminStats["by_university"] }) {
  const top = universities.slice(0, 6);
  const maximum = Math.max(1, ...top.map((item) => item.count));

  return (
    <section className={chartCard} data-insight-chart="universities">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-bold">Top universities</h2>
        </div>
        <span className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">Top {top.length}</span>
      </div>
      {top.length === 0 ? (
        <div className="mt-5 flex h-32 items-center justify-center rounded-xl border border-dashed border-card-border text-sm text-muted-foreground">No university data yet.</div>
      ) : (
        <div className="mt-5 space-y-4">
          {top.map((item, index) => (
            <div key={item.university} className="grid grid-cols-[minmax(0,8rem)_minmax(0,1fr)_2.25rem] items-center gap-3" data-university-chart-row={item.university} data-university-count={item.university}>
              <span className="truncate text-xs text-muted-foreground" title={item.university}>
                {item.university}
                {item.listed === false && <span className="sr-only"> not listed</span>}
              </span>
              <div className="h-2.5 overflow-hidden rounded-full bg-background">
                <div className={"h-full rounded-full " + (index === 0 ? "bg-accent" : "bg-accent/65")} style={{ width: (item.count / maximum * 100) + "%" }} />
              </div>
              <span className="text-right text-xs font-semibold tabular-nums">{numberLabel(item.count)}</span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

export function Insights({ stats, asOfDate }: { stats: AdminStats; asOfDate: string }) {
  return (
    <div className="mt-4 grid gap-4 xl:grid-cols-2" data-platform-insights>
      <SignupTrendChart data={stats.signups_by_day} asOfDate={asOfDate} />
      <AccountHealthChart total={stats.users} disabled={stats.disabled} />
      <AccountMixChart roles={stats.by_role} />
      <UniversityChart universities={stats.by_university} />
    </div>
  );
}
