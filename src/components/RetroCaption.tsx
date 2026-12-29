import { useEffect, useState } from "react";

const pixelFont = '400 14px "Press Start 2P"';

export function RetroCaption({ phrase }: { phrase: string }) {
  const [ready, setReady] = useState(() => !document.fonts);

  useEffect(() => {
    if (!document.fonts) return;
    let active = true;
    // Only the decorative line waits. A failed font must not hold up sign-in or play.
    document.fonts.load(pixelFont, phrase).then(faces => {
      if (active && faces.length) setReady(true);
    }).catch(() => {
      if (active) setReady(false);
    });
    return () => { active = false; };
  }, [phrase]);

  return <p className="retro-paradise-caption" style={{ visibility: ready ? "visible" : "hidden" }}>{phrase}</p>;
}
