export const helpStyles = `.emuhub-help {
  --help-accent: var(--portal-accent-hover);
  --help-edge: var(--portal-border);
  height: 100dvh;
  overflow-y: auto;
  overscroll-behavior-y: contain;
  color: #edf5ff;
  background-color: var(--portal-bg);
  background-image: linear-gradient(180deg, rgba(3, 6, 20, .58), var(--portal-bg) 780px), url('/retro-paradise-backdrop.webp');
  background-size: cover, 100% auto;
  background-position: center top;
  background-repeat: no-repeat;
}
.emuhub-help * { box-sizing: border-box; }
.emuhub-help a, .emuhub-help button, .emuhub-help select { -webkit-tap-highlight-color: transparent; }
.emuhub-help a:focus-visible, .emuhub-help button:focus-visible, .emuhub-help select:focus-visible { outline: 2px solid var(--help-accent); outline-offset: 3px; }
.help-topbar {
  position: sticky; top: 0; z-index: 30; display: grid; grid-template-columns: 1fr auto 1fr; align-items: center;
  height: 70px; border-bottom: 1px solid var(--help-edge); background: var(--portal-header); backdrop-filter: blur(16px);
  box-shadow: 0 10px 32px rgba(0,0,0,.18);
}
.help-brand { display: inline-flex; align-items: center; padding-left: 22px; text-decoration: none; }
.help-brand img { display: block; width: 162px; height: auto; filter: drop-shadow(0 0 14px rgba(32, 152, 255, .28)); }
.help-top-title { justify-self: center; padding: 24px 25px 22px; border-bottom: 2px solid var(--help-accent); color: var(--help-accent); font: 400 11px/1 'Press Start 2P', monospace; }
.help-top-return { justify-self: end; display: inline-flex; align-items: center; gap: 8px; margin-right: 25px; color: #b6c9e3; font-size: 12px; font-weight: 600; text-decoration: none; }
.help-top-return:hover { color: white; }
.help-top-return svg { width: 16px; height: 16px; }
.help-shell { min-height: calc(100dvh - 70px); }
.help-content { width: 100%; max-width: 1280px; min-width: 0; margin: 0 auto; padding: 28px clamp(16px,3vw,40px) 28px; }
.help-topic-tabs { display: flex; flex-wrap: wrap; gap: 6px; padding: 6px; margin: 22px 0 18px; border: 1px solid var(--help-edge); border-radius: 8px; background: rgba(3,9,20,.7); }
.help-topic-tabs button { display: inline-flex; flex: 1 1 auto; align-items: center; justify-content: center; gap: 9px; min-height: 46px; padding: 10px 14px; border: 1px solid transparent; border-radius: 5px; background: transparent; color: #aebfda; font-family: inherit; font-size: 13px; font-weight: 650; line-height: 1.3; cursor: pointer; }
.help-topic-tabs button svg { width: 18px; height: 18px; flex: none; }
.help-topic-tabs button:hover { background: var(--portal-accent-soft); color: #fff; }
.help-topic-tabs button[aria-selected="true"] { border-color: var(--help-edge); background: var(--portal-accent-soft); color: var(--help-accent); box-shadow: inset 0 -2px var(--help-accent); }
.emuhub-help [hidden] { display: none !important; }
.emuhub-help [role="tabpanel"]:focus-visible { outline: 2px solid var(--help-accent); outline-offset: 4px; }
.help-intro { margin-bottom: 18px; }
.help-intro h1 { margin: 0; color: #f6fbff; font: 400 clamp(18px,2vw,27px)/1.5 'Press Start 2P', monospace; text-shadow: 0 2px 14px rgba(0,0,0,.65); }
.help-intro p { margin: 7px 0 0; color: #a8bbd7; font-size: 14px; line-height: 1.5; }
.help-panel { min-width: 0; margin-top: 12px; padding: 22px; border: 1px solid var(--help-edge); border-radius: 8px; background: var(--portal-panel); box-shadow: inset 0 1px 0 rgba(255,255,255,.04), 0 18px 48px rgba(0,0,0,.22); scroll-margin-top: 85px; }
.help-panel-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 20px; margin-bottom: 12px; }
.help-panel h2 { margin: 0; color: #f4f9ff; font-size: 20px; line-height: 1.25; font-weight: 750; letter-spacing: -.02em; }
.help-panel-heading p, .help-core-top p { margin: 4px 0 0; color: #a7bad5; font-size: 13px; line-height: 1.5; }
.help-panel-mark { padding-top: 3px; white-space: nowrap; color: var(--help-accent); font: 400 8px/1.8 'Press Start 2P', monospace; }
.help-wheel-grid { display: grid; grid-template-columns: minmax(0,.85fr) minmax(0,1.15fr); gap: 18px; }
.help-input-panel { min-width: 0; padding: 14px 15px 8px; border: 1px solid var(--help-edge); border-radius: 6px; background: rgba(2,11,25,.58); }
.help-input-panel h3 { display: flex; align-items: center; gap: 8px; margin: 0 0 7px; color: var(--help-accent); font-size: 14px; font-weight: 800; }
.help-input-panel h3 svg { width: 17px; height: 17px; }
.help-control-line { display: grid; grid-template-columns: minmax(80px,35%) minmax(0,1fr); align-items: center; min-height: 53px; gap: 9px; border-bottom: 1px solid rgba(133,169,214,.16); }
.help-control-line:last-child { border-bottom: 0; }
.help-line-keys { display: flex; flex-wrap: wrap; align-items: center; gap: 4px; min-width: 0; }
.help-key { display: inline-flex; align-items: center; justify-content: center; min-width: 31px; min-height: 29px; padding: 3px 7px; border: 1px solid rgba(148,179,224,.42); border-bottom-color: rgba(148,179,224,.65); border-radius: 5px; background: linear-gradient(#1b2d49,#101d33); color: #eef6ff; font: 700 12px/1.1 ui-monospace,SFMono-Regular,Menlo,monospace; box-shadow: inset 0 1px 0 rgba(255,255,255,.13), 0 2px 0 rgba(0,0,0,.32); }
.help-line-copy { display: grid; gap: 1px; min-width: 0; }
.help-line-copy strong { color: #f3f8ff; font-size: 13px; font-weight: 750; }
.help-line-copy span { color: #96aac8; font-size: 11px; line-height: 1.3; }
.help-pad-heading { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 6px; }
.help-family-switch { display: flex; align-items: center; gap: 2px; padding: 2px; border: 1px solid var(--help-edge); border-radius: 5px; background: rgba(0,0,0,.19); }
.help-family-switch button, .help-view-tabs button { cursor: pointer; border: 0; font-family: inherit; }
.help-family-switch button { min-height: 32px; padding: 6px 9px; border-radius: 3px; background: transparent; color: #a5bbd6; font-size: 11px; font-weight: 700; }
.help-family-switch button:hover, .help-family-switch button[aria-pressed="true"] { background: var(--portal-accent-soft); color: var(--help-accent); }
.help-pad-layout { display: flex; flex-direction: column; gap: 4px; }
.help-controller-art { width: 100%; max-width: 360px; margin: 0 auto; }
.help-controller-diagram { display: block; width: 100%; height: auto; overflow: visible; }
.help-menu-shortcut { display: grid; grid-template-columns: minmax(105px,.8fr) minmax(0,1.2fr); align-items: center; gap: 4px 9px; width: 100%; padding: 9px 10px; border: 1px solid var(--help-edge); border-left: 3px solid var(--help-accent); border-radius: 5px; background: linear-gradient(110deg,var(--portal-accent-soft),rgba(6,17,35,.6)); }
.help-menu-shortcut-title { display: grid; gap: 1px; color: var(--help-accent); font: 800 10px/1.2 ui-monospace,SFMono-Regular,Menlo,monospace; letter-spacing: .04em; }
.help-menu-shortcut-title span { color: #a8bcd7; font: 600 9px/1.2 "Avenir Next","Helvetica Neue",sans-serif; letter-spacing: 0; }
.help-menu-shortcut-keys { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 4px; }
.help-menu-shortcut-keys .help-key { min-height: 25px; padding: 3px 5px; font-size: 10px; white-space: nowrap; }
.help-menu-shortcut-keys > span { color: #a8bcd7; font-size: 10px; }
.help-menu-shortcut p { grid-column: 1 / -1; margin: 1px 0 0; color: #b4c6dc; font-size: 10px; line-height: 1.3; }
.help-pad-lines > .help-fineprint { grid-column: 1 / -1; }
.help-pad-lines { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 0 12px; width: 100%; }
.help-gamepad-panel .help-control-line { grid-template-columns: minmax(55px,30%) minmax(0,1fr); min-height: 55px; }
.help-core-top { display: flex; align-items: flex-end; justify-content: space-between; gap: 16px; }
.help-selectors { display: flex; justify-content: flex-end; gap: 10px; min-width: 42%; }
.help-selectors > label, .help-system-field { display: grid; gap: 5px; flex: 1 1 0; min-width: 0; color: #aac0dc; font-size: 11px; font-weight: 700; }
.help-selectors select, .help-system-trigger { width: 100%; min-width: 0; height: 37px; padding: 0 11px; border: 1px solid rgba(140,176,226,.48); border-radius: 5px; background: #0c1e37; color: #f2f7ff; color-scheme: dark; font: 600 12px/1.2 "Avenir Next","Helvetica Neue",sans-serif; }
.help-system-trigger { display: grid; grid-template-columns: auto minmax(0,1fr) auto; text-align: left; gap: 9px; padding-left: 8px; }
.help-system-trigger > span:nth-child(2) { display: block; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.help-system-menu { max-height: min(360px, var(--radix-select-content-available-height)); max-width: calc(100vw - 20px); background: #0b172a; color: #edf5ff; border-color: #364e6b; }
.help-system-menu [role=option] { padding: 6px 28px 6px 6px; cursor: pointer; }
.help-system-menu [role=option] > .absolute { left: auto; right: 8px; }
.help-system-menu [data-state=checked] { color: #8de6ff; }
.help-system-menu [data-highlighted] { background: #183b56; color: white; }
.help-system-option { display: flex; align-items: center; gap: 10px; font-size: 13px; font-weight: 600; }
.help-selectors option { background: #10233e; color: white; }
.help-core-body { display: grid; grid-template-columns: minmax(0,1.16fr) minmax(230px,.84fr); gap: 16px; margin-top: 13px; }
.help-core-list { min-width: 0; }
.help-view-tabs { display: inline-flex; gap: 2px; padding: 2px; border: 1px solid var(--help-edge); border-radius: 5px; background: rgba(2,11,25,.65); }
.help-view-tabs button { display: inline-flex; align-items: center; justify-content: center; gap: 7px; min-width: 114px; min-height: 32px; padding: 5px 12px; border-radius: 4px; background: transparent; color: #c0d0e6; font-size: 12px; font-weight: 700; }
.help-view-tabs button svg { width: 15px; height: 15px; }
.help-view-tabs button[aria-pressed="true"] { background: var(--portal-accent); color: #fff; box-shadow: 0 0 15px var(--portal-accent-soft); }
.help-core-table { margin-top: 10px; border-top: 1px solid rgba(140,176,226,.26); }
.help-core-row { display: grid; grid-template-columns: minmax(110px,35%) minmax(0,1fr); align-items: center; gap: 12px; min-height: 40px; padding: 6px 8px; border-bottom: 1px solid rgba(140,176,226,.17); color: #dceafb; font-size: 12px; }
.help-core-row:last-child { border-bottom: 0; }
.help-core-binding { display: inline-flex; width: fit-content; max-width: 100%; padding: 4px 8px; border: 1px solid rgba(140,176,226,.34); border-radius: 4px; background: rgba(107,145,198,.11); color: #edf5ff; font: 700 11px/1.25 ui-monospace,SFMono-Regular,Menlo,monospace; overflow-wrap: anywhere; }
.help-core-action { font-weight: 700; }
.help-core-reference { min-width: 0; }
.help-system-picture {
  display: grid; grid-template-columns: 42% 58%; place-items: center; height: 132px; margin-bottom: 14px;
  overflow: hidden; border: 1px solid var(--help-edge); border-radius: 6px;
  background: radial-gradient(ellipse at 72% 90%,var(--portal-accent-soft),transparent 70%),rgba(2,11,25,.64);
}
.help-system-picture strong { padding-left: 12px; text-align: center; }
.help-system-logo, .help-system-corner { width: 100%; height: 130px; padding: 12px; object-fit: contain; filter: drop-shadow(0 5px 7px #0008); }
.help-system-logo { padding: 16px 4px 16px 16px; }
.help-system-pixel img { width: 100%; height: 100%; image-rendering: pixelated; filter: drop-shadow(0 5px 7px #0008); }
.help-core-controller { padding: 14px; margin-bottom: 14px; border: 1px solid var(--help-edge); border-radius: 6px; background: rgba(2,11,25,.58); }
.help-core-controller h3 { margin: 0; font-size: 13px; color: var(--help-accent); }
.help-core-table-head { color: #9bb0ce; font-size: 10px; text-transform: uppercase; letter-spacing: .12em; min-height: 30px; }
.help-core-note { display: flex; align-self: start; gap: 12px; min-width: 0; padding: 16px; border: 1px solid var(--help-edge); border-radius: 7px; background: linear-gradient(140deg,var(--portal-accent-soft),rgba(6,18,38,.85) 75%); }
.help-note-icon { display: grid; flex: none; place-items: center; width: 27px; height: 27px; border: 1px solid var(--help-edge); border-radius: 50%; color: var(--help-accent); }
.help-note-icon svg { width: 15px; height: 15px; }
.help-core-note h3 { margin: 2px 0 0; color: var(--help-accent); font-size: 14px; font-weight: 800; }
.help-core-note p { margin: 8px 0 0; color: #c1d1e6; font-size: 12px; line-height: 1.5; }
.help-core-note .help-note-subtitle { margin-top: 2px; color: #8ea6c6; font-size: 11px; }
.help-during h2, .help-secondary h2 { display: flex; align-items: center; gap: 9px; }
.help-during h2 svg, .help-secondary h2 svg { width: 19px; height: 19px; color: var(--help-accent); }
.help-during-layout { display: grid; grid-template-columns: minmax(0,1.25fr) minmax(260px,.75fr); gap: 18px; margin-top: 18px; }
.help-during-menu { min-width: 0; overflow: hidden; border: 1px solid var(--help-edge); border-radius: 6px; background: linear-gradient(145deg,rgba(5,24,42,.95),rgba(2,10,23,.94)); box-shadow: 0 18px 40px rgba(0,0,0,.24); }
.help-during-menu-head { display: grid; gap: 5px; padding: 18px 20px 15px; border-bottom: 1px solid var(--help-edge); background: linear-gradient(90deg,var(--portal-accent-soft),transparent 80%); }
.help-during-menu-head span, .help-side-label { color: var(--help-accent); font: 400 9px/1.5 'Press Start 2P', monospace; }
.help-during-menu-head strong { color: #f5fbff; font-size: 22px; letter-spacing: -.025em; }
.help-during-menu ol { margin: 0; padding: 6px 20px 10px; list-style: none; }
.help-during-menu li { display: flex; align-items: center; gap: 16px; padding: 12px 2px; border-bottom: 1px solid rgba(141,176,220,.15); }
.help-during-menu li:last-child { border-bottom: 0; }
.help-during-menu li > span { flex: none; color: var(--help-accent); font: 400 10px/1 'Press Start 2P', monospace; }
.help-during-menu li > div { display: grid; gap: 3px; }
.help-during-menu li strong { color: #f0f7ff; font-size: 13px; }
.help-during-menu li small { color: #9db2ce; font-size: 11px; line-height: 1.45; }
.help-during-side { min-width: 0; padding: 19px; border: 1px solid var(--help-edge); border-radius: 6px; background: radial-gradient(circle at 95% 0,var(--portal-accent-soft),transparent 58%),rgba(3,13,29,.68); }
.help-during-shortcuts { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-top: 18px; }
.help-during-shortcuts > span { color: #809ab7; font-size: 11px; }
.help-during-side > p { margin: 16px 0 0; color: #b6c9e0; font-size: 12px; line-height: 1.65; }
.help-during-save-note { display: grid; gap: 7px; margin-top: 21px; padding-top: 18px; border-top: 1px solid var(--help-edge); }
.help-during-save-note strong { color: #ecf6ff; font-size: 13px; }
.help-during-save-note span, .help-fineprint { color: #9fb3cf; font-size: 11px; line-height: 1.5; }
.help-fineprint { margin: 12px 0 0; }
.help-secondary { min-height: 174px; }
.help-secondary p { max-width: 76ch; margin: 10px 0 0; color: #adbfda; font-size: 12px; line-height: 1.55; }
.help-secondary a { display: inline-flex; align-items: center; gap: 4px; margin-top: 12px; color: var(--help-accent); font-size: 12px; font-weight: 750; text-decoration: none; }
.help-secondary a:hover { color: white; }
.help-secondary a svg { width: 13px; height: 13px; }
.help-about-hero { display: grid; grid-template-columns: minmax(0,1.1fr) minmax(270px,.9fr); gap: 22px; min-height: 260px; overflow: hidden; border: 1px solid var(--help-edge); border-radius: 6px; background: radial-gradient(circle at 78% 40%,var(--portal-accent-soft),transparent 38%),linear-gradient(120deg,rgba(3,14,30,.95),rgba(9,34,54,.76)); }
.help-about-copy { align-self: center; min-width: 0; padding: 26px 0 26px 28px; }
.help-about-kicker { color: var(--help-accent); font: 400 9px/1.5 'Press Start 2P', monospace; }
.help-about-copy h2 { margin-top: 15px; font-size: clamp(21px,2.8vw,34px); line-height: 1.1; }
.help-about-copy > p { max-width: 58ch; margin-top: 12px; color: #b9cde3; font-size: 13px; line-height: 1.65; }
.help-about-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 18px; }
.help-secondary .help-about-actions a { display: inline-flex; align-items: center; gap: 7px; min-height: 36px; margin: 0; padding: 8px 11px; border: 1px solid var(--help-edge); border-radius: 4px; background: rgba(4,23,40,.7); color: #e6f4ff; font-size: 11px; }
.help-secondary .help-about-actions a:first-child { border-color: var(--help-accent); background: var(--portal-accent-soft); color: var(--help-accent); }
.help-secondary .help-about-actions a:hover { background: var(--portal-accent-soft); color: white; }
.help-link-note { display: block; margin-top: 10px; color: #8da7c2; font-size: 10px; line-height: 1.5; }
.help-about-art { display: grid; align-items: center; min-width: 0; padding: 20px 26px 20px 0; }
.help-about-art img { display: block; width: 100%; max-width: 420px; height: auto; margin: auto; filter: drop-shadow(0 0 26px var(--portal-accent-soft)); }
.help-about-credits { margin-top: 22px; }
.help-credits-heading { display: flex; align-items: end; justify-content: space-between; gap: 18px; padding: 0 2px 15px; border-bottom: 1px solid var(--help-edge); }
.help-credits-heading h3 { margin: 8px 0 0; color: #eff8ff; font-size: 18px; letter-spacing: -.02em; }
.help-credits-heading p { max-width: 46ch; margin: 0; font-size: 11px; }
.help-credit-list { display: grid; grid-template-columns: repeat(4,minmax(0,1fr)); gap: 1px; overflow: hidden; margin-top: 12px; border: 1px solid var(--help-edge); border-radius: 5px; background: var(--help-edge); }
.help-secondary .help-credit-list a { display: grid; grid-template-columns: minmax(0,1fr) auto; align-content: center; gap: 4px 8px; min-height: 76px; min-width: 0; margin: 0; padding: 13px 14px; background: rgba(2,12,26,.93); text-decoration: none; }
.help-credit-list strong { min-width: 0; color: #eef7ff; font-size: 12px; overflow-wrap: anywhere; }
.help-credit-list span { grid-row: 2; color: #93abc8; font-size: 10px; line-height: 1.35; }
.help-credit-list svg { grid-column: 2; grid-row: 1; color: var(--help-accent); }
.help-secondary .help-credit-list a:hover { background: var(--portal-accent-soft); }
.help-secondary .help-more-credits { max-width: none; margin-top: 16px; font-size: 11px; line-height: 1.65; }
.help-more-credits a { display: inline !important; margin: 0 !important; font-size: inherit !important; }
.help-about-disclaimer { display: flex; align-items: flex-start; gap: 12px; margin-top: 19px; padding: 14px 16px; border: 1px solid var(--help-edge); border-radius: 5px; background: rgba(0,0,0,.2); }
.help-about-disclaimer > svg { flex: none; width: 18px; height: 18px; color: var(--help-accent); }
.help-secondary .help-about-disclaimer p { max-width: none; margin: 0; color: #c8d5e8; font-size: 11px; line-height: 1.6; }
.help-footer { padding: 17px 2px 7px; color: #8199b8; font-size: 11px; line-height: 1.5; }
@media (max-width: 1000px) {
  .help-core-top { align-items: stretch; flex-direction: column; }
  .help-selectors { justify-content: start; min-width: 0; }
}
@media (max-width: 760px) {
  .help-topbar { grid-template-columns: 1fr auto; height: 60px; }
  .help-brand { padding-left: 14px; }
  .help-brand img { width: 120px; }
  .help-top-title { display: none; }
  .help-top-return { margin-right: 16px; }
  .help-topic-tabs { gap: 4px; margin-top: 18px; }
  .help-topic-tabs button { flex: 1 1 30%; gap: 6px; padding: 9px 6px; font-size: 11px; }
  .help-topic-tabs button svg { width: 16px; height: 16px; }
  .help-wheel-grid { grid-template-columns: 1fr; }
  .help-gamepad-panel { order: -1; }
  .help-content { padding: 22px 15px 24px; }
  .help-panel { scroll-margin-top: 110px; }
  .help-intro h1 { font-size: clamp(16px,3.6vw,22px); }
  .help-about-hero { grid-template-columns: 1fr; }
  .help-about-copy { padding: 24px 22px 0; }
  .help-about-art { padding: 0 22px 20px; }
  .help-about-art img { max-width: 300px; }
  .help-credit-list { grid-template-columns: repeat(2,minmax(0,1fr)); }
  .help-credits-heading { align-items: start; flex-direction: column; }
  .help-core-body { grid-template-columns: minmax(0, 1fr); }
  .help-core-reference { display: contents; }
  .help-system-picture { order: -1; margin-bottom: 0; }
  .help-core-controller { margin-bottom: 0; }
  .help-during-layout { grid-template-columns: 1fr; }
}
@media (max-width: 560px) {
  .help-top-return { font-size: 11px; gap: 5px; }
  .help-top-return svg { width: 20px; height: 20px; }
  .help-intro p { font-size: 13px; }
  .help-panel { padding: 15px 14px; }
  .help-panel-mark { display: none; }
  .help-input-panel:not(.help-gamepad-panel) .help-control-line { grid-template-columns: minmax(0,44%) minmax(0,1fr); }
  .help-input-panel:not(.help-gamepad-panel) .help-key { min-width: 29px; padding-inline: 5px; }
  .help-pad-heading { align-items: start; }
  .help-controller-art { width: min(100%,340px); }
  .help-pad-lines { grid-template-columns: 1fr; }
  .help-gamepad-panel .help-control-line { grid-template-columns: minmax(90px,34%) minmax(0,1fr); }
  .help-selectors { flex-direction: column; }
  .help-selectors label { width: 100%; }
  .help-credit-list { grid-template-columns: 1fr; }
}
@media (prefers-reduced-motion: reduce) {
  .emuhub-help { scroll-behavior: auto; }
}`;
