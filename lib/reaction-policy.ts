import { reactions } from "./telemoji-reactions";

export const AVAILABLE_REACTIONS = Object.keys(reactions);

export type ReactionMode = "all" | "some" | "none";
export type ReactionPolicy = { reactionMode?: string; allowedReactions?: string[] };
export const normalizeReaction = (emoji: string) => emoji.replace(/\uFE0F/g, "").trim();
const canonical = new Map(AVAILABLE_REACTIONS.map(emoji => [normalizeReaction(emoji), emoji]));
export function canonicalReaction(emoji: string) { return canonical.get(normalizeReaction(emoji)); }
export function normalizeAllowedReactions(emojis: string[]): string[] {
  return [...new Set(emojis.map(canonicalReaction).filter((emoji): emoji is string => Boolean(emoji)))];
}
export function isReactionAllowed(policy: ReactionPolicy | null | undefined, emoji: string): boolean {
  if (!canonicalReaction(emoji) || policy?.reactionMode === "none") return false;
  if (policy?.reactionMode !== "some") return true;
  return (policy.allowedReactions ?? []).some(allowed => normalizeReaction(allowed) === normalizeReaction(emoji));
}
export function availableReactions(policy?: ReactionPolicy | null): string[] {
  return AVAILABLE_REACTIONS.filter(emoji => isReactionAllowed(policy, emoji));
}
// A restricted chat must still surface reactions outside the usual quick set.
export function quickReactions(policy: ReactionPolicy | null | undefined, defaults: string[], limit = defaults.length): string[] {
  const allowed = availableReactions(policy);
  return policy?.reactionMode === "some" ? allowed.slice(0, limit) : defaults.filter(emoji => isReactionAllowed(policy, emoji));
}
