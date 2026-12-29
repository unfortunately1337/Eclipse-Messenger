import React, { ChangeEvent, RefObject, useLayoutEffect, useRef } from "react";
import styles from "./StoryFeed.module.css";
import { cn } from "@/lib/utils";
import { MediaAvatar } from "@/components/ui/media";
import { Skeleton } from "@/components/ui/skeleton";
import { StoryAvatarRing } from "./StoryAvatarRing";
import type { StoryFeedGroup } from "../../types";

export function StoryFeed({
  storiesHidden,
  storiesLoading,
  storyFeed,
  mobileStoryRailGroups,
  storyInputRef,
  openStoryViewer,
  createStoryFromSelection,
}: {
  storiesHidden: boolean;
  storiesLoading: boolean;
  storyFeed: StoryFeedGroup[];
  mobileStoryRailGroups: StoryFeedGroup[];
  storyInputRef: RefObject<HTMLInputElement | null>;
  openStoryViewer: (groupIndex: number, storyIndex: number, source?: HTMLElement) => void;
  createStoryFromSelection: (event: ChangeEvent<HTMLInputElement>) => void;
}) {
  const duration = 206;
  const stagger = 6;
  const railRef = useRef<HTMLDivElement>(null);
  const previous = useRef(storiesHidden);
  const flights = useRef<Animation[]>([]);

  useLayoutEffect(() => {
    const rail = railRef.current;
    if (!rail || previous.current === storiesHidden) return;
    previous.current = storiesHidden;
    if (!rail.animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    // Reverse in place on rapid taps, without measuring midway through a flight.
    if (flights.current.length) {
      flights.current.forEach(animation => animation.reverse());
      return;
    }
    const origins = rail.closest("aside")?.querySelectorAll<HTMLElement>("[data-story-origin]");
    if (!origins?.length) return;
    const anchors = Array.from(origins, el => ({ id: el.dataset.storyOrigin, box: el.getBoundingClientRect() }));
    const targets = Array.from(rail.querySelectorAll<HTMLElement>("[data-story-target]"), el => ({
      el, box: el.getBoundingClientRect(),
      from: (anchors.find(a => a.id === el.dataset.storyTarget) ?? anchors[anchors.length - 1]).box,
    }));
    if (!targets.length) return;

    rail.dataset.storyFlight = "";
    const animations = targets.map(({ el, box, from }, i) => {
      const x = from.left + from.width / 2 - box.left - box.width / 2;
      const y = from.top + from.height / 2 - box.top - box.height / 2;
      const scale = from.width / (box.width || 54);
      const animation = el.animate([
        { transform: `translate(${x}px, ${y}px) scale(${scale})`, opacity: 0 },
        { opacity: 1, offset: .18 },
        { transform: `translate(${x * .45}px, ${y * .28}px) scale(.8)`, offset: .55 },
        { transform: "translate(0, 0) scale(1)", opacity: 1 },
      ], { duration, delay: i * stagger, fill: "both",
        easing: storiesHidden ? "cubic-bezier(.54,0,.79,.51)" : "cubic-bezier(.21,.49,.46,1)" });
      if (storiesHidden) {
        animation.currentTime = duration + (targets.length - 1) * stagger;
        animation.reverse();
      }
      return animation;
    });
    flights.current = animations;
    for (const animation of animations) {
      animation.onfinish = () => {
        if (animations.every(a => a.playState === "finished")) {
          delete rail.dataset.storyFlight;
          flights.current = [];
          animations.forEach(a => a.cancel());
        }
      };
    }
  }, [storiesHidden]);

  useLayoutEffect(() => () => {
    flights.current.forEach(a => a.cancel());
    flights.current = [];
  }, []);

  return (
    <div
      ref={railRef}
      id="story-feed-rail" data-story-feed
      aria-hidden={storiesHidden} inert={storiesHidden}
      className={cn(styles.rail, "relative top-1.5")}
    >
      <input
        ref={storyInputRef}
        type="file"
        accept="image/*,video/*"
        className="hidden"
        onChange={(event) => void createStoryFromSelection(event)}
      />
      <div className="flex items-start gap-4">
        <div
          className={cn(
            styles.scroller, "min-w-0 flex-1",
            mobileStoryRailGroups.length >= 4 ? "overflow-x-auto no-scrollbar" : "overflow-hidden",
          )}
        >
          <div
            className={cn(
              "flex items-start pr-1",
              mobileStoryRailGroups.length <= 1
                ? "justify-center"
                : mobileStoryRailGroups.length === 2
                  ? "justify-center gap-4"
                  : mobileStoryRailGroups.length === 3
                    ? "justify-center gap-4"
                    : mobileStoryRailGroups.length === 4
                      ? "justify-center gap-1 w-max min-w-full"
                      : "justify-start gap-4 w-max",
            )}
          >
            {storiesLoading && storyFeed.length === 0 ? (
              Array.from({ length: 4 }).map((_, idx) => (
                <div key={`story-skeleton-${idx}`} className="flex w-[72px] shrink-0 flex-col items-center gap-2">
                  <Skeleton className="h-[52px] w-[52px] rounded-full" />
                  <Skeleton className="h-3 w-12 rounded-full" />
                </div>
              ))
            ) : (
              <>
                {/* Other user stories */}
                {mobileStoryRailGroups.map((group) => {
                  const groupIndex = storyFeed.findIndex((item) => item.author.id === group.author.id);
                  if (groupIndex < 0) return null;
                  return (
                    <button
                      key={`story-group-${group.author.id}`}
                      type="button"
                      onClick={(event) => openStoryViewer(groupIndex, 0, event.currentTarget)}
                      className="group flex w-[72px] shrink-0 flex-col items-center gap-2 transition-transform duration-200 active:scale-95"
                    >
                      <div data-story-target={group.author.id}>
                        <StoryAvatarRing seen={!group.hasUnviewed} stories={group.stories} className="w-[54px] h-[54px] p-[4px]">
                          <MediaAvatar
                            src={group.author.avatarUrl ?? undefined}
                            alt={group.author.displayName}
                            className="h-full w-full transition-transform duration-300 group-hover:scale-105"
                            fallbackText={group.author.displayName.slice(0, 1)}
                            autoPlay
                          />
                        </StoryAvatarRing>
                      </div>
                      <span data-story-label className="line-clamp-2 text-center text-[11px] font-semibold leading-tight text-zinc-650 dark:text-zinc-400 group-hover:text-zinc-950 dark:group-hover:text-zinc-100 transition-colors">
                        {group.author.displayName}
                      </span>
                    </button>
                  );
                })}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
