"use client";

// Keep arrivals independent of virtualized rows and chat changes. A settled
// receipt is remembered until reload, so duplicate deliveries cannot animate
// it again even after scrolling through a long history.
const arrivals = new Map<string, boolean>();
const changed = new EventTarget();

function arrivalKey(viewerId: string, giftId: string) {
  return JSON.stringify([viewerId, giftId]);
}

export function queueGiftArrival(viewerId: string, giftId: string) {
  const key = arrivalKey(viewerId, giftId);
  if (arrivals.has(key)) return;
  arrivals.set(key, true);
  changed.dispatchEvent(new Event(key));
}

export function isGiftArrivalPending(viewerId: string, giftId: string) {
  return arrivals.get(arrivalKey(viewerId, giftId)) === true;
}

export function watchGiftArrival(viewerId: string, giftId: string, ready: () => void) {
  const key = arrivalKey(viewerId, giftId);
  changed.addEventListener(key, ready);
  if (arrivals.get(key)) ready();
  return () => changed.removeEventListener(key, ready);
}

export function claimGiftArrival(viewerId: string, giftId: string) {
  const key = arrivalKey(viewerId, giftId);
  if (!arrivals.get(key)) return false;
  arrivals.set(key, false);
  return true;
}
