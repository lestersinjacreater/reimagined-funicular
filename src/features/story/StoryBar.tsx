"use client";

import type { Stop, Tour } from "@/features/tour/model";

type Props = {
  tour: Tour;
  current: Stop;
  onGo: (stopId: string, direction: "next" | "prev") => void;
  /** Opens one of this room's hotspots from the list. */
  onSpot: (hotspotId: string) => void;
};

/**
 * Guided mode: walks the buyer through the rooms in story order,
 * and lists what to look at in each room. On a portrait phone the
 * view is only about 30 degrees wide, so most hotspots start off
 * screen: the list is how buyers find them.
 */
export function StoryBar({ tour, current, onGo, onSpot }: Props) {
  const index = tour.story.indexOf(current.id);
  const total = tour.story.length;
  const inStory = index >= 0;

  const prevId = inStory && index > 0 ? tour.story[index - 1] : null;
  const nextId = inStory
    ? index < total - 1
      ? tour.story[index + 1]
      : null
    : tour.story[0] ?? null;

  return (
    <section className="story" aria-label="Guided tour">
      <div className="story__main">
        <div className="story__text">
          <p className="story__step">
            {inStory ? `Room ${index + 1} of ${total}` : "Exploring"}
            {current.areaM2 !== undefined && (
              <span className="story__area"> · {current.areaM2} m²</span>
            )}
          </p>
          <h1 className="story__title">{current.name}</h1>
          <p className="story__caption">{current.caption}</p>
        </div>

        <div className="story__controls">
          <button
            type="button"
            className="story__btn"
            onClick={() => prevId && onGo(prevId, "prev")}
            disabled={!prevId}
            aria-label="Previous room"
          >
            &#8249;
          </button>

          <ol className="story__dots" aria-hidden="true">
            {tour.story.map((id, i) => (
              <li key={id} className={i === index ? "is-on" : undefined} />
            ))}
          </ol>

          <button
            type="button"
            className="story__btn story__btn--next"
            onClick={() => nextId && onGo(nextId, "next")}
            disabled={!nextId}
            aria-label="Next room"
          >
            &#8250;
          </button>
        </div>
      </div>

      {current.hotspots.length > 0 && (
        <ul className="story__spots" aria-label="In this room">
          {current.hotspots.map((hotspot) => (
            <li key={hotspot.id}>
              <button
                type="button"
                className={`spot spot--${hotspot.kind}`}
                onClick={() => onSpot(hotspot.id)}
              >
                <span className="spot__dot" aria-hidden="true" />
                {hotspot.label}
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
