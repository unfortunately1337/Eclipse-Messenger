export function flyFromComposer(id: string) {
  if (typeof document === "undefined" ||
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  const input = document.querySelector<HTMLElement>("[data-message-composer-footer] [contenteditable=true]");
  if (!input) return;
  const from = input.getBoundingClientRect();
  let attempts = 0;
  function show() {
    const row = document.querySelector<HTMLElement>('[data-message-preview-origin="' + CSS.escape(id) + '"]');
    if (!row?.offsetWidth) {
      if (++attempts < 6) requestAnimationFrame(show);
      return;
    }
    const target = row.querySelector<HTMLElement>(".message-bubble-target") ?? row;
    const to = target.getBoundingClientRect();
    const dy = from.top + from.height / 2 - to.bottom + Math.min(to.height / 2, 22);
    if (dy < -40 || dy > 400) return;
    const dx = Math.max(-180, Math.min(180, from.right - to.right));
    target.animate([
      { transform: "translate3d(" + dx + "px," + dy + "px,0) scale(.93)", transformOrigin: "right bottom" },
      { transform: "translate3d(0,0,0) scale(1)", transformOrigin: "right bottom" },
    ], { duration: 240, easing: "cubic-bezier(.16,1,.3,1)" });
  }
  requestAnimationFrame(show);
}
