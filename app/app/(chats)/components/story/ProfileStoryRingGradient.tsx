export const profileStoryRingAccent = "var(--profile-story-ring-accent, var(--ui-accent-solid, #8052d9))";

export function ProfileStoryRingGradient({ id }: { id: string }) {
  return (
    <linearGradient id={id} gradientUnits="userSpaceOnUse" x1="15" y1="15" x2="85" y2="85">
      <stop offset="0%" stopColor={`color-mix(in srgb, ${profileStoryRingAccent} 42%, white)`} />
      <stop offset="52%" stopColor={profileStoryRingAccent} />
      <stop offset="100%" stopColor={`color-mix(in srgb, ${profileStoryRingAccent} 68%, black)`} />
    </linearGradient>
  );
}
