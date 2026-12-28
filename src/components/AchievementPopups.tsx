const styles = ["detailed", "compact", "off"] as const;
export type PopupStyle = typeof styles[number];
export type PlayerPopupStyle = PopupStyle | "inherit";

export function playerPopupStyle(value: unknown): PlayerPopupStyle {
  return styles.find(style => style === value) ?? "inherit";
}

type Props = { disabled?: boolean } & (
  | { player?: false; value: PopupStyle; onChange: (style: PopupStyle) => void }
  | { player: true; value: PlayerPopupStyle; onChange: (style: PlayerPopupStyle) => void }
);

export function AchievementPopups(props: Props) {
  const option = (style: PlayerPopupStyle, label: string) => (
    <button key={style} type="button" disabled={props.disabled}
      aria-pressed={props.value === style}
      onClick={() => {
        if (style !== "inherit") props.onChange(style);
        else if (props.player) props.onChange(style);
      }}
      className={`rounded px-2.5 py-1.5 text-xs font-medium disabled:opacity-50 ${
        props.value === style ? "bg-amber-400 text-slate-950" : "hover:bg-white/10"
      }`}>
      {label}
    </button>
  );
  return (
    <div role="group" aria-label="Achievement popups"
      className="inline-flex flex-wrap gap-0.5 rounded-md border border-current/15 bg-black/10 p-0.5">
      {props.player && option("inherit", "Server default")}
      {styles.map(style => option(style, style[0].toUpperCase() + style.slice(1)))}
    </div>
  );
}
