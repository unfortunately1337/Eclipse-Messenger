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
    const to = row.getBoundingClientRect();
    const dy = from.top + from.height / 2 - to.bottom + Math.min(to.height / 2, 22);
    if (dy < -40 || dy > 400) return;
    const dx = Math.max(-320, Math.min(0, from.left - to.left));
    row.animate([
      { transform: "translate(" + dx + "px," + dy + "px) scale(.8)", opacity: .35 },
      { opacity: 1, offset: .48 },
      { transform: "translate(0,0) scale(1)", opacity: 1 },
    ], { duration: 290, easing: "cubic-bezier(.2,.8,.24,1)" });
  }
  requestAnimationFrame(show);
}
