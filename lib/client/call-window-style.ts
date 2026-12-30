import { getChatHeaderVisualStyle, getComposerVisualStyle } from "./panel-visual";

export function callOverlayMaterial(_glass: boolean) {
  return getComposerVisualStyle(true);
}

export function callControlSurface(_glass: boolean) {
  return "call-control-surface grid shrink-0 place-items-center rounded-full border border-white/[0.08] bg-[rgba(40,40,44,0.34)] shadow-[inset_0_1px_0_rgba(255,255,255,0.08)] backdrop-blur-[10px] backdrop-saturate-[1.1]";
}
export function callControlStyle(glass: boolean) {
  return `${callControlSurface(glass)} transition-[background-color,color,transform] duration-200 hover:bg-white/20 active:scale-95 active:bg-[var(--ui-accent-solid,#d4d6da)] active:text-[color:var(--ui-accent-contrast,#18181b)] aria-pressed:border-transparent aria-pressed:bg-[var(--ui-accent-solid,#d4d6da)] aria-pressed:text-[color:var(--ui-accent-contrast,#18181b)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--ui-accent-solid,#d4d6da)] disabled:opacity-35`;
}
export function callWindowMaterial(_glass: boolean) {
  return { ...getChatHeaderVisualStyle(true), border: 0,
    backgroundColor: "var(--call-window-fill, rgba(24, 24, 28, 0.88))",
    backdropFilter: "none",
    WebkitBackdropFilter: "none" };
}
