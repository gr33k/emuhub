// Kept with the player chunk so a hot-patched hosted player does not depend on
// a separately cached Tailwind stylesheet for its menu's critical contrast.
export const playerMenuStyles = `
.emuhub-player-menu {
  position: fixed; inset: 0; z-index: 100; display: grid; place-items: center;
  padding: 20px; background: rgba(2, 6, 16, .86);
  -webkit-backdrop-filter: blur(7px); backdrop-filter: blur(7px);
}
.emuhub-player-menu-panel {
  position: relative; width: min(100%, 440px); overflow: hidden;
  color: #f6f9ff; border: 2px solid var(--menu-accent);
  border-radius: 12px;
  background: radial-gradient(circle at 88% 0%, color-mix(in srgb, var(--menu-accent) 19%, transparent), transparent 50%), var(--menu-base);
  box-shadow: 0 0 0 5px rgba(1, 5, 14, .94), 0 0 36px color-mix(in srgb, var(--menu-accent) 22%, transparent), 0 24px 90px #000;
}
.emuhub-player-menu-panel:before {
  content: ''; pointer-events: none; position: absolute; inset: 0; z-index: 0;
  background: repeating-linear-gradient(0deg, transparent 0 5px, rgba(255,255,255,.025) 6px);
}
.emuhub-player-menu-panel > * { position: relative; z-index: 1; }
.emuhub-player-menu-header { padding: 24px 27px 19px; border-bottom: 1px solid color-mix(in srgb, var(--menu-accent) 45%, transparent); }
.emuhub-player-menu-brand { margin: 0 0 7px; color: var(--menu-accent); font: 800 10px/1.3 Consolas, Monaco, monospace; letter-spacing: .32em; text-transform: uppercase; }
.emuhub-player-menu-title { margin: 0; font: 900 clamp(26px, 5vw, 32px)/1.1 'Arial Black', 'Trebuchet MS', sans-serif; letter-spacing: .055em; text-transform: uppercase; text-shadow: 2px 3px 0 rgba(0,0,0,.72); }
.emuhub-player-menu-bars { display: flex; gap: 5px; margin-top: 15px; }
.emuhub-player-menu-bars i { display: block; height: 3px; background: var(--menu-accent); box-shadow: 0 0 8px var(--menu-accent); }
.emuhub-player-menu-bars i:nth-child(1) { width: 34px; }
.emuhub-player-menu-bars i:nth-child(2) { width: 13px; opacity: .58; }
.emuhub-player-menu-bars i:nth-child(3) { width: 6px; opacity: .32; }
.emuhub-player-menu-options { display: grid; gap: 7px; padding: 19px 20px 18px; }
.emuhub-player-menu-choice {
  appearance: none; display: flex; align-items: center; gap: 13px; width: 100%; min-height: 51px;
  padding: 10px 15px; cursor: pointer; text-align: left;
  border: 1px solid color-mix(in srgb, var(--menu-accent) 24%, #2b3854);
  border-left: 3px solid color-mix(in srgb, var(--menu-accent) 32%, #273552);
  border-radius: 6px; background: rgba(0, 6, 19, .65); color: #dbe6f9;
  font: 800 13px/1.2 Consolas, Monaco, monospace; letter-spacing: .055em;
  transition: transform .12s ease, background .12s ease, color .12s ease;
}
.emuhub-player-menu-choice:hover:not([data-selected='true']) {
  border-color: var(--menu-accent); background: color-mix(in srgb, var(--menu-accent) 13%, #061023);
}
.emuhub-player-menu-choice[data-selected='true'] {
  background: var(--menu-accent); color: #07111b; border-color: var(--menu-accent);
  box-shadow: 0 0 0 2px color-mix(in srgb, var(--menu-accent) 22%, transparent), inset 0 -3px rgba(0,0,0,.12);
  transform: translateX(3px);
}
.emuhub-player-menu-choice:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.emuhub-player-menu-number { min-width: 25px; opacity: .7; font-size: 11px; }
.emuhub-player-menu-arrow { margin-left: auto; opacity: 0; font-size: 18px; }
.emuhub-player-menu-choice[data-selected='true'] .emuhub-player-menu-arrow { opacity: 1; }
.emuhub-player-menu-description { margin: 0; padding: 18px 25px 0; color: #c7d5ec; font: 12px/1.5 'Trebuchet MS', sans-serif; }
.emuhub-player-menu-footer {
  padding: 12px 20px; border-top: 1px solid color-mix(in srgb, var(--menu-accent) 23%, transparent);
  color: #aebfd8; background: rgba(0,0,0,.24);
  font: 10px/1.5 Consolas, Monaco, monospace; letter-spacing: .02em;
}
.emuhub-player-menu-footer b { color: var(--menu-accent); font-weight: 800; }
@media (prefers-reduced-motion: reduce) { .emuhub-player-menu-choice { transition: none; } }
`;
