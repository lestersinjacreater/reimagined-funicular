import Link from "next/link";
import type { StatsResult, TourStats } from "@/features/analytics/server";

export type TourNames = {
  title: string;
  stops: Record<string, string>;
  details: Record<string, string>;
};

type Props = {
  stats: StatsResult;
  names: Record<string, TourNames>;
  error: string | null;
};

/** What buyers did with each tour. Server-rendered, no client JS. */
export function StatsView({ stats, names, error }: Props) {
  return (
    <main className="studio__page">
      <div className="studio__title-row">
        <h1>Numbers</h1>
        <nav className="periods" aria-label="Period">
          {[7, 30, 90].map((d) => (
            <Link
              key={d}
              href={`/studio/stats?days=${d}`}
              className={d === stats.days ? "is-on" : undefined}
              aria-current={d === stats.days ? "page" : undefined}
            >
              {d} days
            </Link>
          ))}
        </nav>
      </div>

      {stats.demo && (
        <p className="notice">
          Demo numbers. Add <code>DATABASE_URL</code> to <code>.env.local</code>{" "}
          (the same database your live site uses) to see real ones.
        </p>
      )}
      {error && (
        <p className="notice notice--error">Couldn&apos;t read the database: {error}</p>
      )}
      {!stats.demo && !error && stats.tours.length === 0 && (
        <p className="notice">No visits in the last {stats.days} days yet.</p>
      )}

      {stats.tours.map((t) => (
        <TourBlock key={t.tour} stats={t} names={names[t.tour]} />
      ))}
    </main>
  );
}

function TourBlock({ stats, names }: { stats: TourStats; names?: TourNames }) {
  const rate = stats.visitors
    ? Math.round((stats.whatsappVisitors / stats.visitors) * 1000) / 10
    : 0;
  const stop = (id: string) => names?.stops[id] ?? id;
  return (
    <section className="stats-tour">
      <h2>{names?.title ?? stats.tour}</h2>
      <div className="tiles">
        <Tile value={stats.visitors} label="Visitors" />
        <Tile value={stats.opens} label="Tour opens" />
        <Tile value={stats.whatsapp} label="WhatsApp taps" />
        <Tile value={`${rate}%`} label="Visitors who asked" />
      </div>
      <div className="stats-grid">
        <Bars
          title="Where visitors came from"
          unit="visitors"
          rows={stats.sources.map((s) => ({ label: s.src, value: s.visitors }))}
        />
        <Bars
          title="Average time per room"
          unit="seconds"
          suffix=" s"
          rows={stats.rooms.map((r) => ({ label: stop(r.stop), value: r.avgSeconds }))}
        />
        <Bars
          title="Most opened details"
          unit="opens"
          rows={stats.details.map((d) => ({
            label: names?.details[`${d.stop}/${d.hotspot}`] ?? d.hotspot,
            value: d.opens,
          }))}
        />
      </div>
    </section>
  );
}

function Tile({ value, label }: { value: number | string; label: string }) {
  return (
    <div className="tile">
      <span className="tile__value">{value}</span>
      <span className="tile__label">{label}</span>
    </div>
  );
}

/** One series of horizontal bars, labelled, with a hover title. */
function Bars({
  title,
  unit,
  suffix = "",
  rows,
}: {
  title: string;
  unit: string;
  suffix?: string;
  rows: { label: string; value: number }[];
}) {
  const max = Math.max(1, ...rows.map((r) => r.value));
  return (
    <section className="bars">
      <h3>{title}</h3>
      {rows.length === 0 ? (
        <p className="bars__empty">No data yet.</p>
      ) : (
        <ul>
          {rows.map((r) => (
            <li key={r.label} title={`${r.label}: ${r.value} ${unit}`}>
              <span className="bars__label">{r.label}</span>
              <span className="bars__track" aria-hidden="true">
                <span
                  className="bars__fill"
                  style={{ width: `${Math.max(2, (r.value / max) * 100)}%` }}
                />
              </span>
              <span className="bars__value">
                {r.value}
                {suffix}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
