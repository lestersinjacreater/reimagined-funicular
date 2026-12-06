import { SOURCE_LABELS, type Source } from "@/features/content/schema";

/**
 * Where a fact or photo came from. Buyers trust a tour that says
 * plainly what was measured, what was photographed, what the agent
 * told us, and what is only illustrative.
 */
export function SourceTag({ source }: { source: Source }) {
  return (
    <span className={`source source--${source}`}>{SOURCE_LABELS[source]}</span>
  );
}
