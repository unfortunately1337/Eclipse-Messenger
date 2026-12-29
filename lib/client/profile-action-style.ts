/** Shared action tiles for personal, group and channel profiles. */
export const PROFILE_ACTION_TILE_CLASS = "profile-action-tile flex min-w-0 flex-col items-center gap-2 border-0 bg-transparent px-0 py-1 transition-transform duration-200 active:scale-[0.96] disabled:cursor-default disabled:opacity-35";

export const PROFILE_ACTION_MENU_GAP = 8;

/** The menu is right-aligned with the action row and starts below it. */
export function profileActionMenuOrigin(button: HTMLButtonElement, row: HTMLDivElement) {
  const right = row.clientWidth - button.offsetLeft - button.offsetWidth / 2;
  const top = button.offsetTop + button.offsetHeight / 2 - row.clientHeight - PROFILE_ACTION_MENU_GAP;
  return `calc(100% - ${right}px) ${top}px`;
}
