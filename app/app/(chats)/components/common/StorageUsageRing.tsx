"use client";

import { useId } from "react";
import styles from "./StorageUsageRing.module.css";

const CENTER = 70;
const RADIUS = 52;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;
const STROKE = 15;

const point = (distance: number) => ({
  x: CENTER + RADIUS * Math.cos(distance / RADIUS),
  y: CENTER + RADIUS * Math.sin(distance / RADIUS),
});

export function StorageUsageRing({ categories }: {
  categories: readonly { id: string; bytes: number; color: string }[];
}) {
  const ringId = useId();
  const maskId = `${ringId}-ring`;
  const entries = categories.filter(entry => entry.bytes > 0);
  const total = entries.reduce((sum, entry) => sum + entry.bytes, 0);
  let end = 0;
  const slices = entries.map(entry => {
    const start = end;
    end += entry.bytes / total * CIRCUMFERENCE;
    return { ...entry, start, length: end - start };
  });

  const seams = slices.length < 2 ? [] : slices.flatMap((slice, index) => {
    const previous = slices[(index + slices.length - 1) % slices.length];
    // Keep at least the middle third of each category solid, including small slices.
    const half = Math.min(7, slice.length / 3, previous.length / 3);
    if (half < .8 || slice.color === previous.color) return [];
    return [{
      id: `${ringId}-seam-${index}`,
      from: previous.color, to: slice.color,
      start: slice.start - half, length: half * 2,
      begin: point(slice.start - half), finish: point(slice.start + half),
    }];
  });
  // Apply the clean edges once to the complete ring, not to overlapping paints.
  const masked = seams.length > 0;
  const paintWidth = masked ? STROKE + 2 : STROKE;

  return (
    <svg data-storage-ring className={styles.ring} viewBox="0 0 140 140" aria-hidden="true" focusable="false">
      {masked && (
        <defs>
          <mask id={maskId} maskUnits="userSpaceOnUse" x={0} y={0} width={140} height={140}>
            <circle cx={CENTER} cy={CENTER} r={RADIUS} fill="none" stroke="white" strokeWidth={STROKE} />
          </mask>
          {seams.map(seam => (
            <linearGradient key={seam.id} id={seam.id} gradientUnits="userSpaceOnUse" colorInterpolation="sRGB"
              x1={seam.begin.x} y1={seam.begin.y} x2={seam.finish.x} y2={seam.finish.y}>
              <stop offset={0} stopColor={seam.from} />
              <stop offset={.1} stopColor={seam.from} />
              <stop offset={.9} stopColor={seam.to} />
              <stop offset={1} stopColor={seam.to} />
            </linearGradient>
          ))}
        </defs>
      )}
      {!slices.length ? (
        <circle data-storage-track className={styles.emptyTrack}
          cx={CENTER} cy={CENTER} r={RADIUS} fill="none" strokeWidth={STROKE} />
      ) : (
        <g mask={masked ? `url(#${maskId})` : undefined}>
          {slices.map(slice => (
            <circle key={slice.id} data-storage-slice={slice.id} cx={CENTER} cy={CENTER} r={RADIUS}
              pathLength={CIRCUMFERENCE} fill="none" stroke={slice.color} strokeWidth={paintWidth} strokeLinecap="butt"
              strokeDasharray={slices.length === 1 ? undefined : `${slice.length} ${CIRCUMFERENCE}`}
              strokeDashoffset={slices.length === 1 ? undefined : -slice.start} />
          ))}
          {seams.map(seam => (
            <circle key={seam.id} data-storage-join cx={CENTER} cy={CENTER} r={RADIUS}
              pathLength={CIRCUMFERENCE} fill="none" stroke={`url(#${seam.id})`} strokeWidth={paintWidth} strokeLinecap="butt"
              strokeDasharray={`${seam.length} ${CIRCUMFERENCE - seam.length}`}
              strokeDashoffset={-seam.start} />
          ))}
        </g>
      )}
    </svg>
  );
}

