import { getStats, type StatsResult } from "@/features/analytics/server";
import { readTour } from "@/features/content/store";
import { isSignedIn } from "@/features/studio/auth";
import { LoginForm } from "@/features/studio/LoginForm";
import { StatsView, type TourNames } from "@/features/studio/StatsView";

type Props = { searchParams: Promise<{ days?: string }> };

export default async function StatsPage({ searchParams }: Props) {
  // The real lock: Next.js renders the layout and the page together,
  // and when you move between Studio pages it renders only the page.
  // Checking in the layout alone sent the page's data to signed-out
  // visitors (#5).
  if (!(await isSignedIn())) return <LoginForm />;
  const { days } = await searchParams;
  const period = [7, 30, 90].includes(Number(days)) ? Number(days) : 30;

  let stats: StatsResult = { demo: false, days: period, tours: [] };
  let error: string | null = null;
  try {
    stats = await getStats(period);
  } catch (e) {
    error = e instanceof Error ? e.message : String(e);
  }

  // Show room and detail names instead of ids.
  const names: Record<string, TourNames> = {};
  for (const t of stats.tours) {
    const found = await readTour(t.tour).catch(() => null);
    if (!found) continue;
    const { doc } = found;
    names[t.tour] = {
      title: doc.title,
      stops: Object.fromEntries(doc.spots.map((s) => [s.id, s.name])),
      details: Object.fromEntries(
        doc.spots.flatMap((s) => s.hotspots.map((h) => [`${s.id}/${h.id}`, h.label]))
      ),
    };
  }

  return <StatsView stats={stats} names={names} error={error} />;
}
