/** Reply rules always follow the active theme, independently of bubble fill. */
export function getReplyLineColor(_surface: string, _preferred?: string): string {
  return "var(--ui-accent-solid, #8052d9)";
}
