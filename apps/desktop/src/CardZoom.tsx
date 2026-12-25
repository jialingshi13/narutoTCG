import { useEffect } from "react";

export type ZoomCard = {
  src: string;
  alt: string;
};

/** Full-card overlay shown while a card is long-pressed. */
export function CardZoom({ card, onClose }: { card: ZoomCard | null; onClose: () => void }) {
  useEffect(() => {
    if (!card) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [card, onClose]);

  if (!card) return null;

  return (
    <div className="cardZoom" role="dialog" aria-modal="true" aria-label={card.alt} onPointerUp={onClose}>
      <img src={card.src} alt={card.alt} draggable={false} />
    </div>
  );
}
