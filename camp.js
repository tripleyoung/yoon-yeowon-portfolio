// Case pages: the step bar says which step is being read. Without this script it is still a list of links.
(() => {
  const links = [...document.querySelectorAll(".camp-toc a")];
  const steps = links.map((link) => document.querySelector(link.hash)?.closest(".camp-step"));
  if (!links.length || steps.includes(undefined)) return;
  let queued = false;
  const mark = () => {
    queued = false;
    const line = 240;
    const atEnd = innerHeight + scrollY >= document.documentElement.scrollHeight - 2;
    let now = -1;
    steps.forEach((step, index) => {
      if (step.getBoundingClientRect().top <= line) now = index;
    });
    if (atEnd) now = links.length - 1;
    links.forEach((link, index) => {
      link.classList.toggle("is-read", index < now);
      if (index === now) link.setAttribute("aria-current", "step");
      else link.removeAttribute("aria-current");
    });
  };
  const queue = () => {
    if (!queued) requestAnimationFrame(mark);
    queued = true;
  };
  addEventListener("scroll", queue, { passive: true });
  addEventListener("resize", queue);
  mark();
})();

// The hook film runs, silent, while it is on screen. It starts by itself only for a reader who has not asked for less
// motion, and a reader who stops it is not overruled.
(() => {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const resting = new Set(document.querySelectorAll("video[data-film]"));
  const watch = new IntersectionObserver((seen) => {
    for (const { target, isIntersecting } of seen) {
      if (isIntersecting && resting.delete(target)) target.play().catch(() => {});
      else if (!isIntersecting && !target.paused) {
        resting.add(target);
        target.pause();
      }
    }
  }, { threshold: 0.3 });
  for (const film of resting) watch.observe(film);
})();
