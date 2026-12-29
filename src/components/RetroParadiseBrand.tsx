import { RetroCaption } from "./RetroCaption";

interface RetroParadiseBrandProps {
  phrase: string;
}

export function RetroParadiseBrand({ phrase }: RetroParadiseBrandProps) {
  return (
    <div className="retro-paradise-brand">
      <div className="retro-paradise-lockup">
        <img
          src="/retro-paradise-lockup.webp"
          alt="EmuHub"
          width="2030"
          height="775"
          loading="eager"
          decoding="async"
        />
      </div>
      <h1 className="sr-only">Welcome to Retro Paradise</h1>
      <RetroCaption phrase={phrase} />
    </div>
  );
}
