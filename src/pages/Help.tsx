import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { SYSTEMS } from '@/config/systems';
import { assetUrl, fetchSystemConfig, type SystemConfig } from '@/config/api';
import PlatformIcon from '@/components/PlatformIcon';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { getHelpControlGuide } from '@/lib/helpControlGuide';
import { resolvePlayerControlProfile } from '@/lib/playerControlProfiles';
import { readStoredPortalTheme } from '@/lib/portalTheme';
import { helpStyles } from './helpStyles';
import { ControllerDiagram } from '@/components/help/ControllerDiagram';
import { HelpGlyph } from '@/components/help/HelpGlyph';

const systems = Object.values(SYSTEMS).sort((a, b) => a.name.localeCompare(b.name));

function SystemPicker({ id, onChange }: { id: string; onChange: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const search = useRef({ prefix: '', time: 0 });
  // Radix defers typeahead focus until after a fast Enter can unmount the options.
  const focusMatch = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.key.length !== 1) return;
    const prefix = event.timeStamp - search.current.time < 1000 ? search.current.prefix : '';
    if (!prefix && event.key === ' ') return;
    event.preventDefault();
    event.stopPropagation();
    const next = prefix + event.key.toLowerCase();
    search.current = { prefix: next, time: event.timeStamp };
    const options = event.currentTarget.querySelectorAll<HTMLElement>('[role="option"]');
    Array.from(options).find(row => row.textContent?.toLowerCase().startsWith(next))?.focus();
  };
  return <div className="help-system-field">
    <label htmlFor="help-system">System</label>
    <Select value={id} onValueChange={onChange} open={open} onOpenChange={value => {
      search.current.prefix = '';
      setOpen(value);
    }}>
      <SelectTrigger id="help-system" aria-label="System" className="help-system-trigger">
        <span aria-hidden="true"><PlatformIcon systemId={id} className="size-6" /></span>
        <SelectValue>{SYSTEMS[id].name}</SelectValue>
      </SelectTrigger>
      <SelectContent className="help-system-menu" collisionPadding={10} onKeyDownCapture={focusMatch}>
        {systems.map(system => <SelectItem key={system.id} value={system.id} textValue={system.name}>
          <span className="help-system-option">
            {open && <span aria-hidden="true"><PlatformIcon systemId={system.id} className="size-6" loading="lazy" /></span>}
            {system.name}
          </span>
        </SelectItem>)}
      </SelectContent>
    </Select>
  </div>;
}

// Some wheel themes draw handhelds inside the wallpaper, or use game boxes
// instead of hardware. Help always needs a standalone picture beside the logo.
const helpPhotos = new Set([
  'fds', 'gb', 'gbc', 'gba', 'nds', '3ds', 'vb', 'pokemini', 'lynx', 'segaGG', 'ngp', 'ws',
  'dreamcast', 'neogeoaes', 'supergrafx', 'vita', 'wiiu', 'switch', 'switch2', 'xbox', 'xbox360',
]);
const pcSoftware = new Set(['doom', 'wolf3d', 'quake', 'quake2', 'scummvm', 'lowresnx', 'retro8', 'tic80']);

function SystemPicture({ id }: { id: string }) {
  const hardware = pcSoftware.has(id) ? 'dos' : id;
  const bundled = helpPhotos.has(hardware);
  const [wheel, setWheel] = useState<SystemConfig | null>();
  useEffect(() => {
    if (bundled || wheel !== undefined) return;
    let active = true;
    fetchSystemConfig('main').catch(() => null).then(config => {
      if (active) setWheel(config);
    });
    return () => { active = false; };
  }, [bundled, wheel]);

  const corner = wheel?.items?.[hardware]?.has_corner ?? wheel?.defaults?.has_corner;
  const photo = bundled ? '/help-systems/' + hardware + '.png'
    : corner ? assetUrl('main', 'corner', hardware + '.png') : null;
  return <div className="help-system-picture">
    {(photo || wheel !== undefined) && <SystemArtwork key={id} id={id} photo={photo} hardware={hardware} />}
  </div>;
}

function SystemArtwork({ id, photo, hardware }: { id: string; photo: string | null; hardware: string }) {
  const [showLogo, setShowLogo] = useState(true);
  const [failedPhoto, setFailedPhoto] = useState<string>();
  const name = SYSTEMS[id].name;
  const logo = assetUrl('main', 'logo', id + '.png');
  const src = photo && photo !== '/placeholder.svg' && !failedPhoto
    ? photo : '/default-theme/main/corners/' + hardware + '.png';
  const showPhoto = failedPhoto !== src;
  return <>
    {showLogo && logo !== '/placeholder.svg'
      ? <img className="help-system-logo" src={logo} alt={showPhoto ? '' : name} onError={() => setShowLogo(false)} />
      : <strong>{name}</strong>}
    {showPhoto && <img className="help-system-corner" alt={hardware === id ? name : 'PC'} src={src} onError={() => setFailedPhoto(src)} />}
  </>;
}

type ControllerFamily = '8bitdo' | 'xbox' | 'playstation';
type InputView = 'keyboard' | 'gamepad';
const families: Record<ControllerFamily, { label: string; open: string; back: string; menu: string }> = {
  '8bitdo': { label: '8BitDo / SN30 Pro', open: 'B', back: 'A', menu: 'Home' },
  xbox: { label: 'Xbox', open: 'B', back: 'A', menu: 'Xbox button' },
  playstation: { label: 'PlayStation', open: '○', back: '×', menu: 'PS button' },
};
const familyPrefix: Record<ControllerFamily, string> = {
  '8bitdo': '8BitDo ',
  xbox: 'Xbox ',
  playstation: 'PS ',
};
const sectionLinks = [
  { id: 'wheel', label: 'Menu controls', icon: 'pad' },
  { id: 'core-controls', label: 'System controls', icon: 'keyboard' },
  { id: 'during-game', label: 'During a game', icon: 'game' },
  { id: 'account', label: 'Account & app', icon: 'player' },
  { id: 'about', label: 'About', icon: 'about' },
] as const;

function Key({ children }: { children: string }) {
  return <kbd className="help-key">{children}</kbd>;
}

function ControlLine({ keys, label, detail }: { keys: string[]; label: string; detail: string }) {
  return <div className="help-control-line">
    <div className="help-line-keys">{keys.map((key) => <Key key={key}>{key}</Key>)}</div>
    <div className="help-line-copy"><strong>{label}</strong><span>{detail}</span></div>
  </div>;
}

function buttonName(value: string, family: ControllerFamily) {
  if (!value.includes(' · ')) return value;
  return value.split(' · ').find((part) => part.startsWith(familyPrefix[family]))?.slice(familyPrefix[family].length) || value;
}

export default function Help() {
  const [params, setParams] = useSearchParams();
  const [theme, setTheme] = useState(readStoredPortalTheme);
  const [family, setFamily] = useState<ControllerFamily>('8bitdo');
  const [inputView, setInputView] = useState<InputView>('keyboard');
  // Query topics support browser history; existing hash links remain valid.
  const requestedSection = params.get('topic') || window.location.hash.slice(1) || (params.has('system') ? 'core-controls' : 'wheel');
  const activeSection = sectionLinks.some(({ id }) => id === requestedSection) ? requestedSection : 'wheel';
  const requestedSystem = params.get('system') || '';
  const systemId = Object.prototype.hasOwnProperty.call(SYSTEMS, requestedSystem) ? requestedSystem : 'gb';
  const profile = resolvePlayerControlProfile(systemId);
  const requestedCore = params.get('core') || '';
  const coreId = profile.cores.includes(requestedCore) ? requestedCore : profile.primaryCore;
  const guide = useMemo(() => getHelpControlGuide(systemId, coreId), [systemId, coreId]);
  const pad = families[family];

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === 'emuhub.portal.theme') setTheme(readStoredPortalTheme());
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const openSection = (sectionId: string) => {
    const next = new URLSearchParams(params);
    next.set('topic', sectionId);
    setParams(next, { preventScrollReset: true });
  };
  const moveTopic = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const offsets: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? sectionLinks.length - 1
      : event.key in offsets ? (index + offsets[event.key] + sectionLinks.length) % sectionLinks.length : -1;
    if (next < 0) return;
    event.preventDefault();
    document.getElementById('help-tab-' + sectionLinks[next].id)?.focus();
    openSection(sectionLinks[next].id);
  };
  const selectSystem = (value: string) => {
    const next = new URLSearchParams(params);
    next.set('topic', 'core-controls');
    next.set('system', value);
    next.delete('core');
    setParams(next, { preventScrollReset: true });
  };
  const selectCore = (value: string) => {
    const next = new URLSearchParams(params);
    next.set('topic', 'core-controls');
    next.set('system', systemId);
    next.set('core', value);
    setParams(next, { preventScrollReset: true });
  };
  const familySwitch = <div className="help-family-switch" role="group" aria-label="Controller type">
    {(Object.entries(families) as [ControllerFamily, typeof pad][]).map(([id, item]) =>
      <button key={id} type="button" aria-pressed={family === id} onClick={() => setFamily(id)}>{id === '8bitdo' ? '8BitDo' : item.label}</button>)}
  </div>;

  return <main className="portal-theme emuhub-help" data-portal-theme={theme}>
    <style>{helpStyles}</style>
    <header className="help-topbar">
      <Link to="/" className="help-brand" aria-label="EmuHub home"><img src="/retro-paradise-lockup.webp" alt="" width="2030" height="775" /></Link>
      <span className="help-top-title">Help</span>
      <Link to="/" className="help-top-return"><HelpGlyph kind="back" /> Back to EmuHub</Link>
    </header>
    <div className="help-shell">
      <div className="help-content">
        <div className="help-intro">
          <h1>Controls &amp; Help</h1>
          <p>Know your controls. Find your next step. Get back to playing.</p>
        </div>
        <div className="help-topic-tabs" role="tablist" aria-label="Help topics">
          {sectionLinks.map(({ id, label, icon }, index) => <button key={id} type="button" role="tab"
            id={'help-tab-' + id} aria-controls={'help-panel-' + id} aria-selected={activeSection === id}
            tabIndex={activeSection === id ? 0 : -1} onClick={() => openSection(id)} onKeyDown={(event) => moveTopic(event, index)}>
            <HelpGlyph kind={icon} /><span>{label}</span>
          </button>)}
        </div>

        <section id="help-panel-wheel" role="tabpanel" aria-labelledby="help-tab-wheel" tabIndex={0} hidden={activeSection !== 'wheel'} className="help-panel help-wheel">
          <div className="help-panel-heading">
            <div><h2>Menu controls</h2><p>Use these controls to navigate systems, games, and menus.</p></div>
            <span className="help-panel-mark">BROWSE & PLAY</span>
          </div>
          <div className="help-wheel-grid">
            <div className="help-input-panel">
              <h3><HelpGlyph kind="keyboard" /> Keyboard</h3>
              <ControlLine keys={['↑', '↓', '←', '→']} label="Move" detail="Browse systems and games" />
              <ControlLine keys={['Enter']} label="Open" detail="Launch a game or open a menu" />
              <ControlLine keys={['Esc']} label="Back" detail="Return to the previous screen" />
              <ControlLine keys={['/']} label="Search" detail="Find a game on the wheel" />
              <ControlLine keys={['Z', 'X']} label="Game actions" detail="The first two keyboard buttons in many cores" />
            </div>
            <div className="help-input-panel help-gamepad-panel">
              <div className="help-pad-heading"><h3><HelpGlyph kind="pad" /> Gamepad</h3>{familySwitch}</div>
              <div className="help-pad-layout">
                <div className="help-menu-shortcut" role="note" aria-label="In-game menu shortcut">
                  <div className="help-menu-shortcut-title">IN-GAME MENU <span>Browser games</span></div>
                  <div className="help-menu-shortcut-keys"><Key>{pad.menu}</Key><span>or</span><Key>Select + Start</Key></div>
                  <p>Opens EmuHub’s game menu. Change this per controller in Controls &amp; settings; native emulator menus vary.</p>
                </div>
                <div className="help-controller-art"><ControllerDiagram family={family} /></div>
                <div className="help-pad-lines">
                  <ControlLine keys={['D-pad', 'Left stick']} label="Move" detail="Browse systems and games" />
                  <ControlLine keys={[pad.open]} label="Open" detail="Launch a game or open a menu" />
                  <ControlLine keys={[pad.back]} label="Back" detail="Return to the previous screen" />
                  <ControlLine keys={['Select']} label="Search" detail="Find a game on the wheel" />
                  <p className="help-fineprint">In EmuHub menus, B chooses and A goes back on labeled controllers. Inside a game, face buttons follow the layout in System controls.</p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="help-panel-core-controls" role="tabpanel" aria-labelledby="help-tab-core-controls" tabIndex={0} hidden={activeSection !== 'core-controls'} className="help-panel help-core">
          <div className="help-core-top">
            <div><h2>System controls</h2><p>Choose a system and core to see its starting keyboard and gamepad layout.</p></div>
            <div className="help-selectors">
              {activeSection === 'core-controls' && <SystemPicker id={systemId} onChange={selectSystem} />}
              <label>Core / emulator
                <select aria-label="Core" value={coreId} onChange={(event) => selectCore(event.target.value)}>
                  {profile.cores.map((core) => <option key={core} value={core}>{core}{core === profile.primaryCore ? ' · default' : ''}</option>)}
                </select>
              </label>
            </div>
          </div>
          <div className="help-core-body">
            <div className="help-core-list">
              <div className="help-view-tabs" role="group" aria-label="Control input type">
                <button type="button" aria-pressed={inputView === 'keyboard'} onClick={() => setInputView('keyboard')}><HelpGlyph kind="keyboard" /> Keyboard</button>
                <button type="button" aria-pressed={inputView === 'gamepad'} onClick={() => setInputView('gamepad')}><HelpGlyph kind="pad" /> Gamepad</button>
              </div>
              <div className="help-core-table" role="table" aria-label={guide.systemName + ' ' + inputView + ' controls'}>
                <div className="help-core-row help-core-table-head" role="row"><span role="columnheader">{inputView === 'keyboard' ? 'Key' : 'Button'}</span><span role="columnheader">Action</span></div>
                {guide.rows.map((row) => <div className="help-core-row" role="row" key={row.action}>
                  <span className="help-core-binding" role="cell">{inputView === 'keyboard' ? row.keyboard : buttonName(row.gamepad, family)}</span>
                  <span className="help-core-action" role="cell">{row.action}</span>
                </div>)}
              </div>
            </div>
            <div className="help-core-reference">
              {activeSection === 'core-controls' && <SystemPicture id={systemId} />}
              {inputView === 'gamepad' && <div className="help-core-controller">
                <div className="help-pad-heading"><h3>Your controller</h3>{familySwitch}</div>
                <div className="help-controller-art"><ControllerDiagram family={family} /></div>
                <p className="help-fineprint">Button labels follow your selected controller.</p>
              </div>}
            <aside className="help-core-note">
              <span className="help-note-icon"><HelpGlyph kind="manual" /></span>
              <div><h3>{guide.systemName} controls</h3><p className="help-note-subtitle">{guide.coreId} · {guide.context}</p>
                {guide.notes.map((note) => <p key={note}>{note}</p>)}
                {inputView === 'gamepad' && family !== '8bitdo' && guide.context.startsWith('Windows desktop') && <p>Windows native profiles shown here were checked with the SN30 Pro. Other controllers may need their emulator input profile.</p>}
              </div>
            </aside>
            </div>
          </div>
        </section>

        <section id="help-panel-during-game" role="tabpanel" aria-labelledby="help-tab-during-game" tabIndex={0} hidden={activeSection !== 'during-game'} className="help-panel help-during">
          <div className="help-panel-heading"><div><h2><HelpGlyph kind="game" /> During a game</h2><p>Here is the browser player's menu, before you need to hunt for it.</p></div><span className="help-panel-mark">PLAYER 01</span></div>
          <div className="help-during-layout">
            <div className="help-during-menu" aria-label="Browser game menu options">
              <div className="help-during-menu-head"><span>EMUHUB / PLAYER 01</span><strong>Game menu</strong></div>
              <ol>
                <li><span>01</span><div><strong>Resume game</strong><small>Pick up where you paused.</small></div></li>
                <li><span>02</span><div><strong>Controls &amp; settings</strong><small>Check buttons, mappings, and supported player options.</small></div></li>
                <li><span>03</span><div><strong>Toggle fullscreen</strong><small>Switch between the game window and the full display.</small></div></li>
                <li><span>04</span><div><strong>Exit to wheel</strong><small>Return to your library after confirming the exit.</small></div></li>
              </ol>
            </div>
            <aside className="help-during-side">
              <span className="help-side-label">OPEN THE MENU</span>
              <div className="help-during-shortcuts"><Key>Home / Guide</Key><span>or</span><Key>Select + Start</Key></div>
              <p>Use your controller's menu shortcut during a browser game. You can change it under Controls &amp; settings. Native emulator menus may differ.</p>
              <div className="help-during-save-note"><strong>Before you leave</strong><span>In-game saves and memory-card saves are separate from save states. Save-state and cheat options depend on the system and core.</span></div>
            </aside>
          </div>
        </section>


          <section id="help-panel-account" role="tabpanel" aria-labelledby="help-tab-account" tabIndex={0} hidden={activeSection !== 'account'} className="help-panel help-secondary">
            <h2><HelpGlyph kind="player" /> Account &amp; app</h2>
            <p>Your profile holds favorites, supported saves, play preferences, and optional RetroAchievements connections.</p>
            <p>Play in your browser or use a native client where available. Client features and supported systems vary by device and emulator.</p>
            <p>On Windows, use the wheel’s fullscreen button or <strong>Ctrl + Alt + F</strong>. Administrators manage server, storage, and emulator provider settings in the EmuHub admin panel.</p>
            <Link to="/profile">Open your profile <HelpGlyph kind="external" /></Link>
            <span className="help-link-note">To report a beta issue, contact your EmuHub administrator. Never attach game files, BIOS, or account secrets.</span>
          </section>
          <section id="help-panel-about" role="tabpanel" aria-labelledby="help-tab-about" tabIndex={0} hidden={activeSection !== 'about'} className="help-panel help-secondary">
            <div className="help-about-hero">
              <div className="help-about-copy">
                <span className="help-about-kicker">ABOUT / RETRO PARADISE</span>
                <h2>Play Anywhere. Play Forever.</h2>
                <p>EmuHub gives your own games a place to browse, launch, and return to. The web player and native clients share that idea, but features and playable systems depend on the device and emulator.</p>
                <div className="help-about-actions">
                  <a href="https://emuhub.tv/" target="_blank" rel="noopener noreferrer">EmuHub.tv <HelpGlyph kind="external" /></a>
                  <a href="https://github.com/gr33k/emuhub" target="_blank" rel="noopener noreferrer">Project on GitHub <HelpGlyph kind="external" /></a>
                  <a href="https://github.com/gr33k/emuhub/blob/main/docs/public-wiki/Home.md" target="_blank" rel="noopener noreferrer">Guides &amp; docs <HelpGlyph kind="external" /></a>
                </div>
                <span className="help-link-note">GitHub links require repository access while the project is private.</span>
              </div>
              <div className="help-about-art"><img src="/retro-paradise-lockup.webp" alt="EmuHub Retro Paradise" width="2030" height="775" loading="lazy" /></div>
            </div>
            <div className="help-about-credits">
              <div className="help-credits-heading"><div><span className="help-about-kicker">CREDITS / THE PEOPLE BEHIND THE PLAY</span><h3>Good tools are built together.</h3></div><p>EmuHub is its own project. The emulators, core ecosystem, metadata, and achievement services it connects with are the work of independent teams.</p></div>
              <div className="help-credit-list">
                <a href="https://emulatorjs.org/" target="_blank" rel="noopener noreferrer"><strong>EmulatorJS</strong><span>Browser emulation</span><HelpGlyph kind="external" /></a>
                <a href="https://www.retroarch.com/" target="_blank" rel="noopener noreferrer"><strong>libretro / RetroArch</strong><span>Core ecosystem</span><HelpGlyph kind="external" /></a>
                <a href="https://www.screenscraper.fr/" target="_blank" rel="noopener noreferrer"><strong>ScreenScraper.fr</strong><span>Optional game metadata and media</span><HelpGlyph kind="external" /></a>
                <a href="https://retroachievements.org/" target="_blank" rel="noopener noreferrer"><strong>RetroAchievements</strong><span>Optional achievements</span><HelpGlyph kind="external" /></a>
              </div>
              <p className="help-more-credits">Thanks also to the developers of individual cores and emulators, including <a href="https://dolphin-emu.org/" target="_blank" rel="noopener noreferrer">Dolphin</a>, <a href="https://www.ppsspp.org/" target="_blank" rel="noopener noreferrer">PPSSPP</a>, <a href="https://www.scummvm.org/" target="_blank" rel="noopener noreferrer">ScummVM</a>, and <a href="https://vita3k.org/" target="_blank" rel="noopener noreferrer">Vita3K</a>. Availability varies by client; each project keeps its own license and credits.</p>
            </div>
            <div className="help-about-disclaimer"><HelpGlyph kind="rights" /><p>EmuHub is independent of console manufacturers and publishers. No games, ROMs, disc images, BIOS, firmware, or third-party copyrighted game content are included with the project. Add only material you are authorized to use. Game names, artwork, and trademarks remain their owners' property.</p></div>
          </section>
        <footer className="help-footer">Controls shown here are starting layouts. Your game, connected controller, and saved mapping may change them.</footer>
      </div>
    </div>
  </main>;
}
