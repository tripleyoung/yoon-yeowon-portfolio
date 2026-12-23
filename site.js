(() => {
  const dialog = document.querySelector(".image-dialog");
  if (!(dialog instanceof HTMLDialogElement) || typeof dialog.showModal !== "function") return;
  const dialogImage = dialog.querySelector(".dialog-image");
  const dialogTitle = dialog.querySelector("#image-dialog-title");
  const dialogCaption = dialog.querySelector(".dialog-caption");
  let opener = null;

  document.querySelectorAll("[data-image-title]").forEach((link) => {
    link.addEventListener("click", (event) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
        return;
      const preview = link.querySelector("img");
      const caption = link.closest("figure").querySelector("figcaption");
      event.preventDefault();
      opener = link;
      dialogImage.src = link.href;
      dialogImage.alt = preview.alt;
      dialogTitle.textContent = link.dataset.imageTitle;
      dialogCaption.textContent = caption.textContent;
      dialog.showModal();
      document.body.classList.add("dialog-open");
    });
  });

  dialog.querySelector(".dialog-close").addEventListener("click", () => dialog.close());
  dialog.addEventListener("click", (event) => {
    if (event.target !== dialog) return;
    const bounds = dialog.getBoundingClientRect();
    if (
      event.clientX < bounds.left ||
      event.clientX > bounds.right ||
      event.clientY < bounds.top ||
      event.clientY > bounds.bottom
    )
      dialog.close();
  });
  dialog.addEventListener("close", () => {
    document.body.classList.remove("dialog-open");
    if (opener) opener.focus({ preventScroll: true });
  });
})();

// Career and research maps: one item is shown at a time; without scripts every item stays
// listed below the map and each point is a plain link to it.
(() => {
  const maps = new Map();
  const fromHash = () => {
    try {
      return document.getElementById(decodeURIComponent(location.hash.slice(1)));
    } catch (error) {
      return null;
    }
  };

  // A nested equation or why-step address opens its item and every enclosing fold before scrolling.
  const reveal = (target, { scroll = true } = {}) => {
    if (!target) return;
    const item = target.closest(".jm-item");
    if (item) maps.get(item.closest(".journey"))?.(item.id);
    for (let node = target; node; node = node.parentElement) {
      if (node instanceof HTMLDetailsElement) node.open = true;
    }
    if (scroll) target.scrollIntoView({ block: "start" });
  };

  document.querySelectorAll(".journey").forEach((section) => {
    const items = [...section.querySelectorAll(".jm-item")].filter((item) => item.closest(".journey") === section);
    const ids = new Set(items.map((item) => item.id));
    const triggers = [...section.querySelectorAll("[data-item]")].filter(
      (trigger) => trigger.closest(".journey") === section && ids.has(trigger.dataset.item),
    );
    const detail = section.querySelector(".jm-detail");
    const initialItem = section.dataset.initialItem ?? "case-db";
    if (!ids.has(initialItem)) return;

    const select = (id) => {
      if (!ids.has(id)) return;
      items.forEach((item) => {
        item.hidden = item.id !== id;
      });
      triggers.forEach((trigger) => {
        if (trigger.closest(".tl")) trigger.setAttribute("aria-current", String(trigger.dataset.item === id));
      });
    };
    maps.set(section, select);
    section.classList.add("jm-ready");
    select(initialItem);
    items.forEach((item) => item.querySelector("h3")?.setAttribute("tabindex", "-1"));
    triggers.forEach((trigger) => {
      trigger.addEventListener("click", (event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        event.preventDefault();
        const item = document.getElementById(trigger.dataset.item);
        history.replaceState(null, "", `#${encodeURIComponent(item.id)}`);
        reveal(item, { scroll: false });
        if (detail) {
          const top = detail.getBoundingClientRect().top;
          // Under the map (phones) it is always brought up. Asking whether it is in view would be answered wrong
          // while the page is still moving; whether it lies under the map does not depend on where the page is.
          const under = top >= (trigger.closest(".tl") ?? trigger).getBoundingClientRect().bottom;
          if (under || top < 0 || top > window.innerHeight - 140) {
            const behavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth";
            detail.scrollIntoView({ behavior, block: "start" });
          }
        }
        // Keyboard users land on the opened item, not back at the top of the map.
        if (event.detail === 0) item.querySelector("h3")?.focus?.();
      });
    });

    // Each case's step-by-step visual is a same-origin page, sized to its content.
    section.querySelectorAll(".cs-demo iframe").forEach((frame) => {
      const fit = () => {
        try {
          const doc = frame.contentDocument;
          if (!doc || !doc.body) return;
          // The document's scroll height never drops below the frame, so use the body's own box.
          frame.style.height = `${Math.ceil(doc.body.getBoundingClientRect().bottom) + 14}px`;
        } catch (error) {
          // A frame that cannot be read keeps its fallback height.
        }
      };
      frame.addEventListener("load", () => {
        fit();
        try {
          new ResizeObserver(fit).observe(frame.contentDocument.body);
        } catch (error) {
          // Older browsers: the load-time height stays.
        }
      });
    });
  });
  reveal(fromHash());
  window.addEventListener("hashchange", () => reveal(fromHash()));
})();

// Wiki-style terms: a .term link opens a card in place with that term's glossary entry (#term-<id>), cloned so the
// glossary stays the only copy. Links inside the card work too (another term, a case, a source). Without scripts the
// link is a plain jump to the glossary entry.
(() => {
  const entryOf = (id) => document.getElementById(`term-${id}`);
  let card = null;
  let opener = null;

  const close = ({ restoreFocus = true } = {}) => {
    if (!card) return;
    card.remove();
    card = null;
    if (restoreFocus && opener) opener.focus({ preventScroll: true });
    opener = null;
  };

  const place = (anchor) => {
    const box = anchor.getBoundingClientRect();
    const width = Math.min(360, window.innerWidth - 24);
    card.style.width = `${width}px`;
    const left = Math.max(12, Math.min(box.left, window.innerWidth - width - 12));
    card.style.left = `${left + window.scrollX}px`;
    const below = box.bottom + 8;
    const height = card.offsetHeight;
    const top = below + height > window.innerHeight && box.top - height - 8 > 0 ? box.top - height - 8 : below;
    card.style.top = `${top + window.scrollY}px`;
  };

  const open = (link) => {
    const id = link.dataset.term;
    const entry = entryOf(id);
    if (!entry) return false;
    // A term opened from inside the card keeps the page link that opened the first card, so Esc returns there.
    const from = card && card.contains(link) ? opener : link;
    close({ restoreFocus: false });
    opener = from;
    card = document.createElement("div");
    card.className = "term-card";
    card.setAttribute("role", "dialog");
    card.setAttribute("aria-label", `${link.textContent.trim()} 뜻`);
    const body = entry.cloneNode(true);
    body.removeAttribute("id");
    body.querySelectorAll("[id]").forEach((node) => node.removeAttribute("id"));
    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.className = "term-card-close";
    closeButton.setAttribute("aria-label", "닫기");
    closeButton.textContent = "×";
    closeButton.addEventListener("click", () => close());
    card.append(closeButton, body);
    document.body.append(card);
    place(link);
    card.tabIndex = -1;
    card.focus({ preventScroll: true });
    return true;
  };

  document.addEventListener("click", (event) => {
    const link = event.target.closest?.("a.term[data-term]");
    if (link) {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (open(link)) event.preventDefault();
      return;
    }
    if (card && !card.contains(event.target)) close({ restoreFocus: false });
    else if (card && event.target.closest?.("a[href^='#']")) close({ restoreFocus: false });
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && card) close();
  });
  window.addEventListener("resize", () => close({ restoreFocus: false }));
})();

// Modak을 사진 대신 실제 접속 화면으로 바꿔 보여 준다. 누르기 전에는 아무것도 내려받지 않는다.
(() => {
  document.querySelectorAll("figure[data-live-frame]").forEach((figure) => {
    const bar = figure.querySelector(".live-bar");
    const stage = figure.querySelector(".live-stage");
    const button = figure.querySelector(".live-enter");
    const poster = figure.querySelector(".image-link");
    const caption = figure.querySelector("figcaption");
    const article = figure.closest("article");
    if (!bar || !stage || !button || !poster || !caption || !article) return;
    const stillCaption = caption.textContent;
    const enterLabel = button.textContent;
    bar.hidden = false;

    button.addEventListener("click", () => {
      const live = button.getAttribute("aria-pressed") === "true";
      if (live) {
        stage.replaceChildren();
        stage.hidden = true;
        poster.hidden = false;
        caption.textContent = stillCaption;
        button.textContent = enterLabel;
      } else {
        const frame = document.createElement("iframe");
        frame.src = figure.dataset.liveFrame;
        frame.title = figure.dataset.liveTitle;
        frame.allow = "fullscreen; microphone; camera";
        frame.addEventListener("load", () => frame.focus());
        stage.replaceChildren(frame);
        stage.hidden = false;
        poster.hidden = true;
        caption.textContent = caption.dataset.liveCaption;
        button.textContent = "사진으로 돌아가기";
      }
      button.setAttribute("aria-pressed", String(!live));
      article.classList.toggle("is-live", !live);
      if (!live) article.scrollIntoView({ block: "start" });
    });
  });
})();

const load = (src) => new Promise((done, fail) => {
  const img = new Image();
  img.onload = () => done(img);
  img.onerror = fail;
  img.src = src;
});

// The character beside the name: it bows when the page opens, follows the pointer with its head and eyes, and its face
// answers what is pointed at. Its pictures:
// me-face        whole views, 19 across and 9 down: close enough to read as one motion
// me-face-<face> the part of the face that changes in each of those views, with soft edges: shut (the eyes), joy, oh, wink
// me-face-bow    the greeting, frame by frame: the order and rhythm of a real bow (CMU motion capture), ending in a smile
// One view is drawn whole at a time: laying views of different head angles over each other reads as a ghost.
// The desk prints this same canvas on the photo: `character.canvas` resolves to it, `character.paint` is called when it changes.
const character = { paint: null, greet: () => Promise.resolve(), feel() {} };
character.canvas = (() => {
  const me = document.querySelector(".me");
  if (!me) return Promise.resolve(null);
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const COLS = 19, W = 260, H = 312;
  // Each picture has a margin of its own surroundings in its sheet. It is never drawn.
  const CELL = { w: 272, h: 320, x: 6, y: 4 };
  // Where a face lies in its view.
  const PATCH = { w: 136, h: 176, cell: { w: 144, h: 184 }, rim: 4, left: (col) => Math.round(48 + col * 1.6), top: [56, 54, 60, 61, 64, 68, 74, 79, 85] };
  const BOW = { across: 10, frames: 67, ms: 1000 / 30 };
  const BLINK = 190, DOZE = 30000;
  // How long each face stays: a wink that is held is not a wink.
  const LASTS = { joy: 1900, oh: 1200, wink: 700 };
  // The public copy of this site comes without the me-face pictures: there the earlier character looks around instead.
  return load("assets/me-face.webp").catch(() => load("assets/me-kid.webp")).then((views) => {
    const ROWS = views.height / CELL.h, whole = ROWS === PATCH.top.length;
    // One canvas pixel is one pixel of the sheet: a face meets the view it lies on without a seam.
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    canvas.setAttribute("aria-hidden", "true");
    me.append(canvas);
    const ctx = canvas.getContext("2d");
    const aim = { x: 0, y: 0 }, at = { x: 0, y: 0 }, speed = { x: 0, y: 0 };
    let last = 0, blinkAt = performance.now() + 1800, drawn = "", running = false;
    const faces = {}, asked = {};
    const fetchFace = (face) => (asked[face] ??= !whole ? Promise.resolve() : load(`assets/me-face-${face}.webp`).then((img) => { faces[face] = img; }, () => {}));
    // mood: the face it should have (null is its usual smile). worn: the face it has now.
    let mood = null, worn = null, moodTimer = 0;
    let bow = null, stirred = performance.now(), dozing = false;

    const show = (sheet, col, row) => ctx.drawImage(sheet, col * CELL.w + CELL.x, row * CELL.h + CELL.y, W, H, 0, 0, W, H);
    const lay = (face, col, row) =>
      ctx.drawImage(faces[face], col * PATCH.cell.w + PATCH.rim, row * PATCH.cell.h + PATCH.rim, PATCH.w, PATCH.h, PATCH.left(col), PATCH.top[row], PATCH.w, PATCH.h);
    const step = (goal, dt) => {
      for (const k of ["x", "y"]) {
        speed[k] += (goal[k] - at[k]) * 70 * dt;
        speed[k] *= Math.exp(-11 * dt);
        at[k] += speed[k] * dt;
      }
    };
    const cell = (value, count) => Math.round((Math.max(-1, Math.min(1, value)) + 1) / 2 * (count - 1));
    const paint = (key, draw) => {
      if (key === drawn) return;
      drawn = key;
      draw();
      if (character.paint) character.paint();
    };
    const frame = (time) => {
      if (!running) return;
      if (!calm) requestAnimationFrame(frame);
      const dt = Math.min(0.05, (time - last) / 1000 || 0.016);
      last = time;
      if (bow && bow.start) {
        const n = Math.floor((time - bow.start) / BOW.ms);
        if (n < BOW.frames) {
          return paint(`bow ${n}`, () => show(bow.sheet, n % BOW.across, Math.floor(n / BOW.across)));
        }
        rise();
      }
      dozing ||= !bow && !mood && !!faces.shut && time - stirred > DOZE;
      // It faces the visitor before it bows, and its head sinks when it nods off.
      step(bow ? { x: 0, y: 0 } : dozing ? { x: 0.24, y: 0.9 } : aim, dt);
      const want = bow ? null : dozing ? "shut" : mood;
      // A face changes behind a blink, the way a person's does.
      if (want !== worn && (time < blinkAt || time > blinkAt + BLINK)) blinkAt = time;
      const phase = (time - blinkAt) / BLINK;
      if (phase >= 0.5) worn = want;
      const lid = phase > 0.2 && phase < 0.8 && !!faces.shut;
      if (phase > 1) blinkAt = time + 2400 + Math.random() * 3600;
      const col = cell(at.x, COLS), row = cell(at.y, ROWS);
      paint(`${col} ${row} ${worn} ${lid}`, () => {
        show(views, col, row);
        if (worn) lay(worn, col, row);
        if (lid) lay("shut", col, row);
      });
      if (bow && !worn && !lid && Math.hypot(at.x, at.y, speed.x / 8, speed.y / 8) < 0.05) bow.start = time;
    };
    const rise = () => {
      if (!bow) return;
      const { done } = bow;
      bow = null;
      at.x = at.y = speed.x = speed.y = 0;
      stirred = performance.now();
      // The bow ends in a smile, and the live face goes on with it.
      if (faces.joy) { wear("joy"); worn = mood = "joy"; }
      done();
    };
    const wake = (on) => {
      if (on === running) return;
      running = on;
      stirred = performance.now();
      if (on) { last = performance.now(); requestAnimationFrame(frame); }
      else rise();
    };
    const wear = (face, after = 0) => {
      clearTimeout(moodTimer);
      moodTimer = setTimeout(() => {
        mood = faces[face] ? face : null;
        if (mood) moodTimer = setTimeout(() => { mood = null; }, LASTS[face]);
      }, after);
    };
    const stir = () => {
      stirred = performance.now();
      if (!dozing) return;
      dozing = false;
      wear("oh");
    };
    if (!calm) {
      addEventListener("pointermove", (event) => {
        stir();
        const box = me.getBoundingClientRect();
        if (!box.width) return;
        // The turn is measured from the face, half way down the photo, and saturates smoothly with distance.
        const dx = event.clientX - (box.left + box.width / 2), dy = event.clientY - (box.top + box.height / 2);
        aim.x = Math.tanh(dx / (innerWidth * 0.3));
        aim.y = Math.tanh(dy / (innerHeight * 0.34));
      }, { passive: true });
      for (const type of ["pointerdown", "keydown", "scroll"]) addEventListener(type, stir, { passive: true });
      // The first call waits for the picture; a call during a bow joins it.
      let sheet = null, going = null;
      if (whole) character.greet = () => (going ??= (sheet ??= Promise.all([load("assets/me-face-bow.webp"), fetchFace("joy")])).then(([sheet]) => running && new Promise((done) => {
        bow = { sheet, start: 0, done };
      }), () => {}).finally(() => { going = null; }));
      // Only a pointer that rests on a thing gets an answer; one that passes over does not.
      character.feel = (face) => {
        if (face) fetchFace(face);
        wear(face, face ? 130 : 0);
      };
      me.addEventListener("click", () => character.greet());
      fetchFace("shut").then(() => matchMedia("(hover: hover)").matches && Object.keys(LASTS).forEach(fetchFace));
    }
    document.documentElement.addEventListener("pointerleave", () => { aim.x = aim.y = 0; });
    let seen = true;
    new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; wake(seen && !document.hidden); }).observe(me);
    document.addEventListener("visibilitychange", () => wake(seen && !document.hidden));
    wake(true);
    return canvas;
  }).catch(() => null);
})();

// The four stages of the Modak character: they look at the pointer together, each from where it stands. Their sheets are laid
// out as me-face is (19 views across; the older ones 5 down) and are fetched when the part is opened.
(() => {
  const strip = document.querySelector(".stages");
  if (!strip) return;
  const calm = matchMedia("(prefers-reduced-motion: reduce)").matches, touch = matchMedia("(hover: none)").matches;
  const W = 260, H = 312, CELL = { w: 272, h: 320, x: 6, y: 4 };
  const heads = [...strip.querySelectorAll("canvas")].map((canvas) => ({ canvas, ctx: canvas.getContext("2d"), sheet: null, drawn: "", at: [0, 0], speed: [0, 0] }));
  const pointer = { x: 0, y: 0, time: -1e9, here: false };
  let running = false, last = 0, asked = false;
  const draw = (head) => {
    const { width, height } = head.sheet;
    const [col, row] = [width / CELL.w, height / CELL.h].map((count, k) => Math.round((Math.max(-1, Math.min(1, head.at[k])) + 1) / 2 * (count - 1)));
    if (head.drawn === `${col} ${row}`) return;
    head.drawn = `${col} ${row}`;
    head.ctx.drawImage(head.sheet, col * CELL.w + CELL.x, row * CELL.h + CELL.y, W, H, 0, 0, W, H);
  };
  const frame = (time) => {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(0.05, (time - last) / 1000 || 0.016);
    last = time;
    // Without a pointer to follow, on a phone, they look around by themselves.
    const alone = touch && time - pointer.time > 2500;
    for (const head of heads) {
      if (!head.sheet) continue;
      let goal = [0, 0];
      if (alone) goal = [0.85 * Math.sin(time / 1300), 0.3 * Math.sin(time / 1900)];
      else if (pointer.here) {
        const box = head.canvas.getBoundingClientRect();
        goal = [Math.tanh((pointer.x - box.left - box.width / 2) / (innerWidth * 0.22)), Math.tanh((pointer.y - box.top - box.height / 2) / (innerHeight * 0.3))];
      }
      for (const k of [0, 1]) {
        head.speed[k] = (head.speed[k] + (goal[k] - head.at[k]) * 70 * dt) * Math.exp(-11 * dt);
        head.at[k] += head.speed[k] * dt;
      }
      draw(head);
    }
  };
  const fetchSheets = () => {
    if (asked) return;
    asked = true;
    for (const head of heads) load(`assets/${head.canvas.dataset.sheet}.webp`).then((sheet) => { head.sheet = sheet; draw(head); }, () => {
      head.canvas.closest(".stages").querySelector("p")?.remove(); // the credit of a greeting that is not there either
      head.canvas.parentElement.textContent = "공개본에서는 뺐습니다";
    });
  };
  let seen = false;
  const wake = () => {
    const on = seen && !document.hidden && !calm;
    if (on && !running) { last = performance.now(); requestAnimationFrame(frame); }
    running = on;
  };
  new IntersectionObserver(([entry]) => {
    seen = entry.isIntersecting;
    if (seen) fetchSheets();
    wake();
  }, { rootMargin: "200px" }).observe(strip);
  document.addEventListener("visibilitychange", wake);
  for (const type of ["pointermove", "pointerdown"]) {
    addEventListener(type, (event) => Object.assign(pointer, { x: event.clientX, y: event.clientY, time: performance.now(), here: true }), { passive: true });
  }
  document.documentElement.addEventListener("pointerleave", () => { pointer.here = false; });
})();

// The desk: in every window the whole portfolio lies on one cutting mat, and each part opens in place on a sheet of
// paper. A tall window gets the same things laid out on a tall mat. Without this script and in print the page is a plain
// document. What things look like is desk.js; where they lie is styles.css; which part is open is the address.
(() => {
  const root = document.documentElement;
  const main = document.getElementById("main");
  const hero = document.getElementById("top");
  const projects = document.getElementById("projects");
  if (!main || !hero || !projects) return;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const text = (el) => {
    if (!el) return "";
    const copy = el.cloneNode(true);
    copy.querySelectorAll("br").forEach((br) => br.replaceWith(" "));
    copy.querySelectorAll(".fold-hint").forEach((hint) => hint.remove());
    return copy.textContent.replace(/\s+/g, " ").trim();
  };

  const rooms = [...main.querySelectorAll("#camp, #projects article, #cases")];
  // One thing each work says about itself.
  const FACTS = {
    modak: "엔진부터 직접 만든 3D",
    "voice-ai": "메모리 3.9→1.1GB",
    space: "도구 여섯 개를 한 앱에",
    fortune: "Google Play 5천+",
    platform: "공통 인증과 결제",
  };
  const NAMES = { camp: "프로젝트 3칸" };
  // What the character makes of a work when it is pointed at. The rest get a smile with the mouth open.
  const FACE = { "voice-ai": "oh", fortune: "wink" };
  // What lies on the desk for each camp project, the character's face for it, and the two short lines beside it.
  const CASES = {
    "camp-lease.html": { face: "oh", things: [["lease", -5], ["app", 3], ["loupe", 135]], lines: ["전월세 계약서에서", "위험한 특약을 찾아 줍니다."] },
    "camp-napda.html": { face: "joy", things: [["strip", 7], ["reel", -4]], lines: ["릴스 광고의", "첫 3초를 만들어 줍니다."] },
  };
  const NEXT = { things: [["tape", 0]], lines: ["사주 상담 서비스를", "사용자 평가로 고칩니다."] };

  const make = (tag, className, content) => {
    const el = document.createElement(tag);
    el.className = className;
    if (content) el.textContent = content;
    return el;
  };
  // A place on the desk. The still picture shows until the 3D body stands there, or for good without WebGL.
  const thing = (kind, turn = 0, el = make("span", "thing")) => {
    el.dataset.thing = kind;
    el.dataset.turn = turn;
    if (!["loupe", "ruler"].includes(kind)) el.style.setProperty("--still", `url("assets/desk/${kind === "screen" ? "screen-modak" : kind}.webp")`);
    return el;
  };

  const hub = make("nav", "hub");
  hub.setAttribute("aria-label", "전체 보기");
  const mat = make("div", "hub-mat");
  hub.append(mat);
  const works = make("span", "hub-works");
  const nodes = new Map();
  for (const room of rooms) {
    const node = make("a", "hub-node");
    node.href = `#${room.id}`;
    node.dataset.room = room.id;
    node.draggable = false;
    nodes.set(room.id, node);
    if (FACTS[room.id]) {
      NAMES[room.id] = text(room.querySelector("h2, h3"));
      node.classList.add("hub-work");
      node.append(make("span", "hub-name hub-face", NAMES[room.id]), make("span", "hub-fact", FACTS[room.id]));
      works.append(node);
    } else if (room.id === "cases") {
      // The career lies on a ruler that counts months: the same names and dates as the timeline it opens.
      NAMES.cases = text(room.querySelector("h2"));
      node.classList.add("hub-career");
      const eras = [...room.querySelectorAll(".tl-node")].map((era) => {
        const date = text(era.querySelector(".tl-date"));
        const month = ([, year, at]) => Number(year) * 12 + Number(at) - 1;
        const dates = [...date.matchAll(/(\d{4})\.(\d{1,2})/g)].map(month);
        return { name: text(era.querySelector(".tl-name")), date, from: dates[0], to: dates[1] };
      });
      const today = new Date(), first = eras[0].from, months = today.getFullYear() * 12 + today.getMonth() + 1 - first;
      const ruler = thing("ruler");
      Object.assign(ruler.dataset, { from: first, months });
      node.append(ruler, make("span", "hub-name hub-face", NAMES.cases));
      for (const era of eras) {
        const stop = make("span", "hub-era");
        stop.style.setProperty("--from", ((era.from - first) / months).toFixed(4));
        stop.append(make("span", "hub-era-name", era.name), make("span", "sr-only", ` ${era.date} `));
        node.append(stop);
      }
    } else {
      node.classList.add("hub-text", `hub-${room.id}`);
      node.append(make("span", "hub-name hub-face", "세 칸 모아 보기 →"));
    }
  }
  // The three slots, as the section itself states them. A finished case opens with one click.
  const slots = [...document.querySelectorAll("#camp .camp-card")].map((card, index) => {
    const go = card.querySelector(".camp-go");
    const own = go ? CASES[go.getAttribute("href")] : NEXT;
    const slot = make(go ? "a" : "span", `hub-case hub-case-${index + 1}`);
    if (go) slot.href = go.getAttribute("href");
    slot.draggable = false;
    for (const [kind, turn] of own.things) slot.append(thing(kind, turn));
    const words = make("span", "hub-case-words");
    words.append(make("span", "hub-case-turn", text(card.querySelector(".live-kicker"))), make("span", "hub-case-name", text(card.querySelector("h3"))));
    for (const line of own.lines) words.append(make("span", "hub-case-line", line));
    const result = card.querySelector(".camp-result");
    if (result) {
      words.append(make("strong", "hub-case-result", text(result.querySelector("strong"))), make("span", "hub-case-note", text(result.querySelector("span"))));
    }
    slot.append(words);
    return slot;
  });
  // The display shows whichever work is pointed at, and opens it.
  const screen = thing("screen", 0, make("div", "thing hub-screen"));
  let shown = nodes.get("modak");
  mat.append(nodes.get("camp"), ...slots, screen, works, nodes.get("cases"));
  const photo = hero.querySelector(".me");
  if (photo) thing("photo", -4, photo);

  const dock = make("nav", "hub-dock");
  dock.setAttribute("aria-label", "공간 이동");
  const dockLink = (className) => {
    const link = make("a", className);
    dock.append(link);
    return link;
  };
  const prevLink = dockLink("hub-prev");
  const homeLink = dockLink("hub-home");
  homeLink.href = "#top";
  homeLink.textContent = "전체 보기";
  const nextLink = dockLink("hub-next");

  let current = null;
  let rest = 0; // how far down the desk the reader was: a short phone sees a little less than all of it

  // ---- the 3D bodies ----
  const shotOf = (room) => room.querySelector("figure img");
  let desk = null;
  let starting = false;
  const everything = () => [photo, ...hub.querySelectorAll("[data-thing]")].filter(Boolean);
  const play = () => desk && desk.play(!current && !calm.matches && !document.hidden);
  // The first thing that moves is the character, who bows, then the reading glass goes over the contract once. Someone who
  // comes back from one of this site's own pages has been greeted already.
  let opened = false;
  const open = async () => {
    if (opened || calm.matches || current) return;
    opened = true;
    if (!document.referrer.startsWith(`${location.origin}/`)) await character.greet();
    if (desk && !current) setTimeout(() => desk && !current && desk.read(), 400);
  };
  const startDesk = async () => {
    if (starting) return;
    starting = true;
    try {
      const [{ startDesk: start }, face] = await Promise.all([import("./desk.js"), character.canvas]);
      if (!face || current) return void (starting = false);
      const made = await start({
        elements: everything,
        frame: hub,
        unit: () => mat.getBoundingClientRect().width / Number(getComputedStyle(root).getPropertyValue("--mw")),
        photo: face,
        // A lost context leaves an empty canvas. The still pictures take over, the same as on a computer without WebGL.
        onLost: () => {
          desk = null;
          root.classList.remove("has-desk");
          character.paint = null;
        },
      });
      if (!made) return;
      document.body.append(made.canvas);
      await Promise.all([made.ready(), made.show(shotOf(document.getElementById(shown.dataset.room)).getAttribute("src"), true)]);
      // The graphics chip can be taken away while all this loads: then it stays with the still pictures.
      if (made.lost) return;
      made.place();
      desk = made;
      character.paint = made.repaint;
      requestAnimationFrame(() => requestAnimationFrame(() => {
        if (!desk) return void open();
        root.classList.add("has-desk");
        play();
        open();
        // The other works' pictures, so the display and the flight never wait for one.
        for (const id of Object.keys(FACTS)) new Image().src = shotOf(document.getElementById(id)).getAttribute("src");
      }));
    } catch (error) {
      desk = null; // no 3D here: the still pictures are already on the desk
    } finally {
      if (!desk && !current) open();
    }
  };
  const point = (node) => {
    if (!node.matches(".hub-work")) return;
    shown = node;
    hub.querySelectorAll(".hub-work").forEach((work) => work.classList.toggle("is-on", work === node));
    screen.style.setProperty("--still", `url("assets/desk/screen-${node.dataset.room}.webp")`);
    if (desk) desk.show(shotOf(document.getElementById(node.dataset.room)).getAttribute("src"));
  };

  // ---- which part is open is decided by the address, so every existing link keeps working ----
  const extras = (room) => {
    if (room.id === "space") return [room.nextElementSibling, projects.querySelector(".bundle-facts")];
    const grid = room.closest(".project-grid");
    return grid ? [grid, grid.previousElementSibling] : [];
  };
  const roomFor = () => {
    let target = null;
    try {
      target = document.getElementById(decodeURIComponent(location.hash.slice(1)));
    } catch (error) {
      target = null;
    }
    // "프로젝트" names the whole list, which is the desk itself; from there it opens the first project.
    if (target === projects) return { target: rooms.find((room) => projects.contains(room)), room: rooms.find((room) => projects.contains(room)) };
    const room = target ? rooms.find((candidate) => candidate.contains(target)) : null;
    return { target, room: room || null };
  };
  const show = (room, target) => {
    const previous = current;
    // A term card belongs to the part it was opened in; it must not outlive that part.
    if (room !== current) {
      document.querySelector(".term-card-close")?.click();
      root.classList.remove("is-laid");
    }
    main.querySelectorAll(".is-room, .has-room").forEach((el) => el.classList.remove("is-room", "has-room"));
    current = room;
    if (!room) {
      delete root.dataset.room;
      scrollTo({ top: rest, behavior: "instant" });
      if (previous) nodes.get(previous.id).focus({ preventScroll: true });
      return;
    }
    root.dataset.room = room.id;
    room.classList.add("is-room");
    if (projects.contains(room)) {
      projects.classList.add("has-room");
      extras(room).forEach((el) => el && el.classList.add("has-room"));
    }
    const index = rooms.indexOf(room);
    const before = rooms[(index + rooms.length - 1) % rooms.length];
    const after = rooms[(index + 1) % rooms.length];
    prevLink.href = `#${before.id}`;
    prevLink.textContent = `← ${NAMES[before.id]}`;
    nextLink.href = `#${after.id}`;
    nextLink.textContent = `${NAMES[after.id]} →`;
    // Where to scroll is measured on the flat layout: the entrance transform would bend the positions of a
    // long part, and a smooth scroll would still be running when the next one starts.
    room.style.animation = "none";
    scrollTo({ top: 0, behavior: "instant" });
    if (target && target !== room) target.scrollIntoView({ block: "start", behavior: "instant" });
    room.getBoundingClientRect();
    room.style.animation = "";
    room.setAttribute("tabindex", "-1");
    room.focus({ preventScroll: true });
  };
  const settle = () => {
    play();
    if (current) return;
    if (desk) desk.place();
    else startDesk();
  };

  // ---- opening and closing: one thing carries the eye from the first frame to the last ----
  // A work's picture leaves the display and flies, straightening, until it IS the picture on the opened sheet.
  // Anything without a picture starts as the paper it is and grows into the sheet. The rest slides off the mat.
  const FLIGHT = 520;
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  const cornersOf = (box) => [[box.left, box.top], [box.right, box.top], [box.right, box.bottom], [box.left, box.bottom]];
  // The matrix that lays a w × h box over any four corners, perspective included.
  const over = (w, h, [[x0, y0], [x1, y1], [x2, y2], [x3, y3]]) => {
    const ax = x1 - x2, ay = y1 - y2, bx = x3 - x2, by = y3 - y2, cx = x0 - x1 + x2 - x3, cy = y0 - y1 + y2 - y3;
    const all = ax * by - bx * ay, g = (cx * by - bx * cy) / all, k = (ax * cy - cx * ay) / all;
    return `matrix3d(${[(x1 - x0 + g * x1) / w, (y1 - y0 + g * y1) / w, 0, g / w, (x3 - x0 + k * x3) / h, (y3 - y0 + k * y3) / h, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1].join()})`;
  };
  const screenNow = () => (desk && desk.corners()) || { cut: 1, points: cornersOf(screen.getBoundingClientRect()) };
  let carrier = null;
  const flying = (el) => {
    if (carrier) carrier.remove();
    carrier = el;
    el.setAttribute("aria-hidden", "true");
    document.body.append(el);
  };
  const land = (el, done) => {
    if (done) done();
    el.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 120, fill: "forwards" }).finished.then(() => {
      el.remove();
      if (carrier === el) carrier = null;
    });
  };
  // `from` and `to` are asked every frame: the display keeps leaning with the pointer while its picture is in the air.
  const flyPicture = (shot, from, to, done, curve = ease) => {
    const img = make("img", "carrier");
    img.alt = "";
    img.src = shot.currentSrc || shot.src;
    const { width: w, height: h } = shot.getBoundingClientRect().width ? shot.getBoundingClientRect() : { width: shot.width, height: shot.height };
    img.style.width = `${w}px`;
    img.style.height = `${h}px`;
    const pose = (t) => {
      const a = from(), b = to(), cut = a.cut + (b.cut - a.cut) * t;
      img.style.transform = over(w, h * cut, a.points.map(([x, y], i) => [x + (b.points[i][0] - x) * t, y + (b.points[i][1] - y) * t]));
      img.style.clipPath = `inset(0 0 ${((1 - cut) * 100).toFixed(3)}% 0)`;
    };
    pose(0); // placed before it is in the document: the browser may paint it while it is still being decoded
    flying(img);
    let start = 0;
    const step = (now) => {
      const t = curve(Math.max(0, Math.min(1, (now - start) / FLIGHT)));
      pose(t);
      if (t < 1 && carrier === img) requestAnimationFrame(step);
      else if (carrier === img) land(img, done);
    };
    img.decode().catch(() => {}).then(() => {
      if (desk) desk.light(false); // the display goes dark only once its picture is really in the air
      step((start = performance.now()));
    });
  };
  const laySheet = (from, to, turn, done, back) => {
    const paper = make("div", "carrier carrier-paper");
    Object.assign(paper.style, { left: `${to.left}px`, top: `${to.top}px`, width: `${to.right - to.left}px`, height: `${to.bottom - to.top}px` });
    flying(paper);
    const w = to.right - to.left, h = to.bottom - to.top;
    const small = {
      transform: `translate(${from.left + from.width / 2 - to.left - w / 2}px, ${from.top + from.height / 2 - to.top - h / 2}px) rotate(${turn}deg) scale(${from.width / w}, ${from.height / h})`,
    };
    const frames = [small, { transform: "translate(0px, 0px) rotate(0deg) scale(1, 1)" }];
    paper.animate(back ? frames.reverse() : frames, { duration: FLIGHT - 60, easing: back ? "cubic-bezier(0.2, 0.6, 0.2, 1)" : "cubic-bezier(0.6, 0, 0.2, 1)", fill: "forwards" }).finished.then(() => land(paper, done), () => {});
    return paper;
  };
  const seen = (el) => {
    const box = el.getBoundingClientRect();
    return { left: box.left, right: box.right, top: Math.max(box.top, 0), bottom: Math.min(box.bottom, innerHeight) };
  };
  // The sheet the picture lay on leaves by the edge of the desk it came in from.
  const slideOff = (box) => {
    const paper = make("div", "carrier carrier-paper");
    Object.assign(paper.style, { left: `${box.left}px`, top: `${box.top}px`, width: `${box.right - box.left}px`, height: `${box.bottom - box.top}px`, zIndex: 4 });
    document.body.append(paper);
    paper.animate([{ transform: "none" }, { transform: `translateY(${innerHeight}px)` }], { duration: 340, easing: "cubic-bezier(0.5, 0, 0.8, 0.5)", fill: "forwards" }).finished.then(() => paper.remove());
  };
  const startOf = (node) => (node.matches(".hub-case") ? node.querySelector("[data-thing='lease'], [data-thing='strip']") : node).getBoundingClientRect();
  const turnOf = (node) => (node.matches(".hub-case") ? Number(node.querySelector("[data-thing='lease'], [data-thing='strip']").dataset.turn) : 0);
  const whole = (shot) => () => ({ cut: 1, points: cornersOf(shot.getBoundingClientRect()) });

  let diving = false;
  const route = () => {
    if (diving) return;
    const { target, room } = roomFor();
    if (room === current) return show(room, target);
    const leaving = current;
    const moving = leaving && !room && !calm.matches;
    const shot = moving && FACTS[leaving.id] && shotOf(leaving).getClientRects().length ? shotOf(leaving) : null;
    const sheet = moving && seen(leaving);
    const from = shot ? whole(shot)() : sheet;
    const picture = shot && { currentSrc: shot.currentSrc || shot.src, getBoundingClientRect: ((box) => () => box)(shot.getBoundingClientRect()) };
    if (moving && shot) point(nodes.get(leaving.id));
    show(room, target);
    if (!moving) return settle();
    // Back to the desk: the picture returns to the display, or the sheet to where it was taken from.
    root.classList.add("is-surfacing");
    if (shot) slideOff(sheet);
    if (desk) {
      desk.sweep(true, 0);
      desk.sweep(false, FLIGHT);
      desk.light(!shot);
    }
    settle();
    const done = () => {
      root.classList.remove("is-surfacing");
      if (desk) desk.light(true);
    };
    if (shot) flyPicture(picture, () => from, screenNow, done, (t) => 1 - (1 - t) ** 3);
    else laySheet(nodes.get(leaving.id).getBoundingClientRect(), from, 0, done, true);
  };
  const dive = (node) => {
    const goal = rooms.find((room) => `#${room.id}` === node.hash);
    diving = true;
    rest = scrollY;
    if (FACTS[goal.id]) point(node);
    // Where it will land is read from the opened layout and put back before anything is painted.
    const from = startOf(node);
    show(goal, goal);
    const shot = FACTS[goal.id] ? shotOf(goal) : null;
    goal.style.animation = "none"; // measured where the sheet comes to rest, not where it slides in from
    const to = shot ? whole(shot)() : seen(goal);
    const size = shot && shot.getBoundingClientRect();
    goal.style.animation = "";
    show(null, null);
    root.classList.add("is-diving");
    if (desk) {
      desk.play(false);
      desk.sweep(true, FLIGHT - 60);
    }
    const done = () => {
      if (shot) shot.style.visibility = "";
      root.classList.remove("is-diving", "is-laying");
      if (!shot) root.classList.add("is-laid");
      if (desk) desk.light(true);
    };
    if (shot) {
      const start = screenNow();
      flyPicture({ currentSrc: shot.currentSrc || shot.src, getBoundingClientRect: () => size }, () => start, () => to, done);
    } else laySheet(from, to, 0, done);
    setTimeout(() => {
      diving = false;
      if (shot) shot.style.visibility = "hidden";
      else root.classList.add("is-laying");
      if (location.hash !== node.hash) location.hash = node.hash;
      route();
    }, FLIGHT * 0.45);
  };
  const plain = (event) => !(calm.matches || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey);
  hub.addEventListener("click", (event) => {
    if (event.target === screen) return shown.click();
    const node = event.target.closest(".hub-node, a.hub-case");
    if (!node || !plain(event)) return;
    event.preventDefault();
    if (diving) return;
    if (node.matches(".hub-node")) return dive(node);
    // A case is a page of its own: its paper grows until it is that page.
    diving = true;
    root.classList.add("is-diving");
    if (desk) {
      desk.play(false);
      desk.sweep(true, FLIGHT - 60);
    }
    const side = innerWidth > 720 ? Math.max(28, (innerWidth - 1248) / 2) : 10; // where the sheet of that page lies (.camp-case)
    laySheet(startOf(node), { left: side, right: innerWidth - side, top: innerWidth > 720 ? 106 : 84, bottom: innerHeight }, turnOf(node));
    setTimeout(() => location.assign(node.href), FLIGHT - 120);
  });
  // Coming back with the browser's own button can bring this page back exactly as it was left.
  addEventListener("pageshow", (event) => {
    if (!event.persisted || !diving) return;
    diving = false;
    if (carrier) carrier.remove();
    carrier = null;
    root.classList.remove("is-diving");
    if (desk) desk.sweep(false, FLIGHT);
    play();
  });

  // Arrow keys walk the desk in reading order.
  addEventListener("keydown", (event) => {
    if (document.querySelector("dialog[open]")) return;
    if (event.key === "Escape" && current) location.hash = "#top";
    const amount = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!amount || current || event.altKey || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    const links = [...hub.querySelectorAll("a")];
    const at = links.indexOf(document.activeElement);
    links[at < 0 ? (amount > 0 ? 0 : links.length - 1) : (at + amount + links.length) % links.length].focus({ preventScroll: true });
  });
  // Pointing: a name puts its work on the display, a project's things come up off the mat.
  const raise = (slot, up) => {
    if (desk && !calm.matches) slot.querySelectorAll("[data-thing]").forEach((el) => desk.lift(el, up));
  };
  for (const node of nodes.values()) {
    node.addEventListener("pointerenter", () => {
      if (diving) return;
      point(node);
      if (node.matches(".hub-work")) character.feel(FACE[node.dataset.room] || "joy");
    });
    node.addEventListener("pointerleave", () => character.feel(null));
    node.addEventListener("focus", () => !diving && !current && point(node));
  }
  for (const slot of slots.filter((one) => one.href)) {
    slot.addEventListener("pointerenter", () => {
      raise(slot, true);
      character.feel(CASES[slot.getAttribute("href")].face);
    });
    slot.addEventListener("pointerleave", () => {
      raise(slot, false);
      character.feel(null);
    });
    slot.addEventListener("focus", () => raise(slot, true));
    slot.addEventListener("blur", () => raise(slot, false));
  }
  addEventListener("pointermove", (event) => {
    if (current || !desk || calm.matches) return;
    desk.aim((event.clientX / innerWidth) * 2 - 1, (event.clientY / innerHeight) * 2 - 1);
    // Over the contract and the phone the reading glass goes where the pointer goes.
    const on = ["lease", "app"].some((kind) => {
      const box = hub.querySelector(`[data-thing='${kind}']`).getBoundingClientRect();
      return event.clientX > box.left && event.clientX < box.right && event.clientY > box.top && event.clientY < box.bottom;
    });
    if (on) desk.peer(event.clientX, event.clientY);
    else desk.peer();
  });
  const level = () => {
    if (!desk) return;
    desk.aim(0, 0);
    desk.peer();
  };
  root.addEventListener("pointerleave", level);
  addEventListener("pointercancel", level);
  addEventListener("pointerup", (event) => event.pointerType === "touch" && level());
  // A phone held at another angle is an eye at another place over the desk. Whatever angle it is held at for a while
  // becomes the straight view again. Phones that ask for permission first are not asked: they simply hold still.
  let held = null;
  addEventListener("deviceorientation", ({ beta, gamma }) => {
    if (beta === null || current || !desk || calm.matches) return;
    held ??= { beta, gamma };
    desk.aim((gamma - held.gamma) / 16, (beta - held.beta) / 16);
    held.beta += (beta - held.beta) * 0.01;
    held.gamma += (gamma - held.gamma) * 0.01;
  });
  addEventListener("hashchange", route);
  addEventListener("resize", () => !current && desk && desk.place());
  matchMedia("print").addEventListener("change", ({ matches }) => matches || settle());
  document.addEventListener("visibilitychange", play);

  main.before(hub);
  document.body.append(dock);
  point(shown);
  route();
  // An address that names a part finds its sheet already lying there: the browser scrolls to it on its own, and would
  // measure a sheet that is still sliding in.
  if (current) root.classList.add("is-laid");
  settle();
})();

// Soft bodies: on the desk every button and piece of display type is a small spring-mass body.
// It leans and bulges toward a pointer that comes near, squashes when pressed, and wobbles back to rest.
(() => {
  const root = document.documentElement;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const PICK =
    "a, button, summary, h1, h2, h3, .note-tags span, .eyebrow, .project-kicker, .cm-verdict, .tl-node";
  // Only controls and display type: links and terms inside running text stay ordinary text.
  const SKIP = ".image-link, .hub-node, .hub-case, .skip-link, .term, .term-card *, dialog *, p a, li a, dd a, dt a, td a, figcaption a";
  const WHERE = ".header, .hub, .hub-dock, #top, .is-room, .has-room";
  const STIFF = 190;
  const DAMP = 13;
  let bodies = [];
  let stale = true;
  let frame = 0;
  let last = 0;
  let idle = 0;
  const cursor = { x: -9999, y: -9999, vx: 0, vy: 0, live: false };

  let sinceScan = 0;
  const scan = () => {
    stale = false;
    sinceScan = 0;
    const found = [...document.querySelectorAll(PICK)].filter(
      (el) => !el.matches(SKIP) && el.closest(WHERE) && el.getClientRects().length,
    );
    const inner = found.filter((el) => !found.some((other) => other !== el && el.contains(other)));
    const known = new Map(bodies.map((body) => [body.el, body]));
    bodies = [];
    for (const el of inner) {
      const old = known.get(el);
      if (getComputedStyle(el).display === "inline") {
        if (el.getClientRects().length > 1) continue;
        el.classList.add("soft-inline");
      }
      const box = el.getBoundingClientRect();
      if (box.width < 8 || box.width > 760 || box.height > 340) continue;
      const body = old || { el, x: 0, y: 0, sx: 0, sy: 0, vx: 0, vy: 0, vsx: 0, vsy: 0, moved: false };
      body.hw = box.width / 2;
      body.hh = box.height / 2;
      body.cx = box.left + box.width / 2 - body.x;
      body.cy = box.top + box.height / 2 - body.y;
      body.reach = 120 + Math.min(Math.max(box.width, box.height) * 0.5, 160);
      body.give = Math.max(0.35, Math.min(1, 150 / Math.max(box.width, 60)));
      bodies.push(body);
    }
    for (const [el, body] of known) if (!bodies.includes(body)) release(el);
  };
  const release = (el) => {
    el.classList.remove("soft-inline");
    el.style.removeProperty("translate");
    el.style.removeProperty("scale");
  };

  const step = (now) => {
    frame = 0;
    const dt = Math.min(Math.max((now - last) / 1000, 0.008), 0.033);
    last = now;
    // Positions drift (fonts arriving, panels leaning, parts floating), so they are re-read a few times a second.
    sinceScan += dt;
    if (stale || sinceScan > 0.3) scan();
    let awake = false;
    for (const body of bodies) {
      let tx = 0;
      let ty = 0;
      let tsx = 0;
      let tsy = 0;
      if (cursor.live) {
        const dx = cursor.x - body.cx;
        const dy = cursor.y - body.cy;
        const far = Math.hypot(dx, dy);
        if (far < body.reach) {
          const pull = (1 - far / body.reach) ** 2;
          const nx = far ? dx / far : 0;
          const ny = far ? dy / far : 0;
          // Under the pointer a control holds still (it is about to be read or pressed) and only swells a little;
          // beside the pointer it leans a few pixels. Text has to stay readable.
          const over = Math.abs(dx) <= body.hw && Math.abs(dy) <= body.hh;
          if (over) {
            tsx = tsy = 0.025 * body.give;
          } else {
            tx = Math.max(-5, Math.min(5, dx * 0.07 * pull)) * body.give;
            ty = Math.max(-4, Math.min(4, dy * 0.07 * pull)) * body.give;
            tsx = (0.045 * Math.abs(nx) - 0.018 * Math.abs(ny)) * pull * body.give;
            tsy = (0.045 * Math.abs(ny) - 0.018 * Math.abs(nx)) * pull * body.give;
            body.vx += cursor.vx * 0.004 * pull * body.give;
            body.vy += cursor.vy * 0.004 * pull * body.give;
          }
        }
      }
      body.vx += (STIFF * (tx - body.x) - DAMP * body.vx) * dt;
      body.vy += (STIFF * (ty - body.y) - DAMP * body.vy) * dt;
      body.vsx += (STIFF * (tsx - body.sx) - DAMP * body.vsx) * dt;
      body.vsy += (STIFF * (tsy - body.sy) - DAMP * body.vsy) * dt;
      body.x += body.vx * dt;
      body.y += body.vy * dt;
      body.sx = Math.max(-0.3, Math.min(0.45, body.sx + body.vsx * dt));
      body.sy = Math.max(-0.3, Math.min(0.45, body.sy + body.vsy * dt));
      const energy = Math.abs(body.x) + Math.abs(body.y) + Math.abs(body.vx) + Math.abs(body.vy) + (Math.abs(body.sx) + Math.abs(body.sy) + Math.abs(body.vsx) + Math.abs(body.vsy)) * 40;
      if (energy > 0.25) {
        awake = true;
        body.moved = true;
        body.el.style.translate = `${body.x.toFixed(2)}px ${body.y.toFixed(2)}px`;
        body.el.style.scale = `${(1 + body.sx).toFixed(4)} ${(1 + body.sy).toFixed(4)}`;
      } else if (body.moved) {
        body.moved = false;
        body.x = body.y = body.sx = body.sy = body.vx = body.vy = body.vsx = body.vsy = 0;
        release(body.el);
      }
    }
    cursor.vx *= 0.6;
    cursor.vy *= 0.6;
    idle = awake ? 0 : idle + dt;
    if (idle < 0.4) wake();
  };
  const wake = () => {
    if (frame || calm.matches) return;
    last = performance.now();
    frame = requestAnimationFrame(step);
  };
  const bodyOf = (target) => {
    const el = target.closest?.(PICK);
    return el ? bodies.find((body) => body.el === el || el.contains(body.el) || body.el.contains(el)) : null;
  };

  addEventListener(
    "pointermove",
    (event) => {
      if (cursor.live) {
        cursor.vx = event.clientX - cursor.x;
        cursor.vy = event.clientY - cursor.y;
      }
      cursor.x = event.clientX;
      cursor.y = event.clientY;
      cursor.live = true;
      idle = 0;
      wake();
    },
    { passive: true },
  );
  document.addEventListener("pointerleave", () => {
    cursor.live = false;
    idle = 0;
    wake();
  });
  addEventListener("pointerdown", (event) => {
    const body = bodyOf(event.target);
    if (!body) return;
    body.vsx += 2.2;
    body.vsy -= 2.8;
    idle = 0;
    wake();
  });
  addEventListener("pointerup", (event) => {
    const body = bodyOf(event.target);
    if (!body) return;
    body.vsx -= 1.4;
    body.vsy += 1.9;
    idle = 0;
    wake();
  });
  const refresh = () => {
    stale = true;
  };
  addEventListener("scroll", refresh, { passive: true, capture: true });
  addEventListener("resize", refresh);
  new MutationObserver(refresh).observe(root, { attributes: true, attributeFilter: ["class", "data-room"] });
  document.addEventListener("toggle", refresh, true);
})();

// Every letter reacts: on the desk the text of what is on screen is split into words and letters, and the
// letters near the pointer swell, lean toward it and spring back. Text content, selection and search stay the same.
(() => {
  const root = document.documentElement;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const WHERE = ".header, .hub, .hub-dock, #top, .is-room, .has-room";
  const SKIP = "script, style, svg, iframe, canvas, select, textarea, input, .sr-only, .soft-char, [aria-hidden='true']";
  const REACH = 64;
  const STIFF = 210;
  const DAMP = 16;
  let words = [];
  let stale = true;
  let frame = 0;
  let last = 0;
  const live = new Set();
  const cursor = { x: -9999, y: -9999, on: false };

  const split = (scope) => {
    const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT, {
      acceptNode: (node) =>
        node.nodeValue.trim() && !node.parentElement.closest(SKIP) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_REJECT,
    });
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    for (const node of nodes) {
      const parts = document.createDocumentFragment();
      for (const piece of node.nodeValue.split(/(\s+)/u)) {
        if (!piece) continue;
        if (!piece.trim()) {
          parts.append(piece);
          continue;
        }
        const word = document.createElement("soft-w");
        word.className = "soft-word";
        for (const char of piece) {
          const letter = document.createElement("soft-c");
          letter.className = "soft-char";
          letter.textContent = char;
          word.append(letter);
        }
        parts.append(word);
      }
      // A flex box would turn every word into an item of its own and push the words apart by its gap.
      if (/flex|grid/u.test(getComputedStyle(node.parentElement).display)) {
        const run = document.createElement("soft-r");
        run.append(parts);
        node.replaceWith(run);
      } else node.replaceWith(parts);
    }
  };
  let since = 0;
  const measure = () => {
    stale = false;
    since = performance.now();
    document.querySelectorAll(WHERE).forEach(split);
    words = [];
    for (const el of document.querySelectorAll(".soft-word")) {
      if (!el.closest(WHERE)) continue;
      const box = el.getBoundingClientRect();
      if (!box.width || box.bottom < -REACH || box.top > innerHeight + REACH) continue;
      words.push({ el, box, letters: null });
    }
  };
  const lettersOf = (word) => {
    if (word.letters) return word.letters;
    word.letters = [...word.el.children].map((el) => {
      const state = el.softState || (el.softState = { el, x: 0, y: 0, s: 0, vx: 0, vy: 0, vs: 0 });
      // Display type may move; running text and controls only swell, so a line being read keeps its shape.
      state.free = Boolean(el.closest("h1, h2, h3, .eyebrow"));
      const box = el.getBoundingClientRect();
      state.cx = box.left + box.width / 2 - state.x;
      state.cy = box.top + box.height / 2 - state.y;
      return state;
    });
    return word.letters;
  };

  const step = (now) => {
    frame = 0;
    const dt = Math.min(Math.max((now - last) / 1000, 0.008), 0.033);
    last = now;
    // Positions settle late (the font arriving, panels sliding in), so they are re-read by the wall clock: the loop
    // sleeps whenever no letter is moving, and time spent asleep must count too.
    if (stale || now - since > 350) measure();
    if (cursor.on) {
      for (const word of words) {
        const box = word.box;
        const dx = Math.max(box.left - cursor.x, 0, cursor.x - box.right);
        const dy = Math.max(box.top - cursor.y, 0, cursor.y - box.bottom);
        if (word.control === undefined) {
          const ink = getComputedStyle(word.el.firstElementChild);
          // Text drawn by clipping an ancestor's background would vanish once a letter moves on its own:
          // such a word stays whole unless its letters carry the paint themselves.
          const unpainted = /, 0\)$|^transparent$/u.test(ink.color) && ink.backgroundImage === "none";
          word.control = unpainted || Boolean(word.el.closest("a, button, summary, label") && !word.el.closest(".hub"));
        }
        // Inside a control the control itself is the soft body; its letters stay whole so its name reads as written.
        // What is printed on the desk is a link too, but it is print, not a control: its letters react.
        if (!word.control && dx * dx + dy * dy < REACH * REACH) for (const letter of lettersOf(word)) live.add(letter);
      }
    }
    for (const letter of live) {
      let tx = 0;
      let ty = 0;
      let ts = 0;
      if (cursor.on) {
        const dx = cursor.x - letter.cx;
        const dy = cursor.y - letter.cy;
        const far = Math.hypot(dx, dy);
        if (far < REACH) {
          const pull = (1 - far / REACH) ** 2;
          if (letter.free) {
            tx = dx * 0.05 * pull;
            ty = dy * 0.05 * pull - 1.6 * pull;
          }
          ts = (letter.free ? 0.14 : 0.07) * pull;
        }
      }
      letter.vx += (STIFF * (tx - letter.x) - DAMP * letter.vx) * dt;
      letter.vy += (STIFF * (ty - letter.y) - DAMP * letter.vy) * dt;
      letter.vs += (STIFF * (ts - letter.s) - DAMP * letter.vs) * dt;
      letter.x += letter.vx * dt;
      letter.y += letter.vy * dt;
      letter.s += letter.vs * dt;
      const energy = Math.abs(letter.x) + Math.abs(letter.y) + Math.abs(letter.vx) + Math.abs(letter.vy) + (Math.abs(letter.s) + Math.abs(letter.vs)) * 30;
      if (energy > 0.2 || ts) {
        letter.el.classList.add("on");
        letter.el.style.translate = `${letter.x.toFixed(2)}px ${letter.y.toFixed(2)}px`;
        letter.el.style.scale = (1 + letter.s).toFixed(3);
      } else {
        letter.x = letter.y = letter.s = letter.vx = letter.vy = letter.vs = 0;
        letter.el.style.removeProperty("translate");
        letter.el.style.removeProperty("scale");
        letter.el.classList.remove("on");
        live.delete(letter);
      }
    }
    if (live.size || stale) wake();
  };
  const wake = () => {
    if (frame || calm.matches) return;
    last = performance.now();
    frame = requestAnimationFrame(step);
  };
  const refresh = () => {
    stale = true;
    wake();
  };
  addEventListener(
    "pointermove",
    (event) => {
      cursor.x = event.clientX;
      cursor.y = event.clientY;
      cursor.on = true;
      wake();
    },
    { passive: true },
  );
  document.addEventListener("pointerleave", () => {
    cursor.on = false;
    wake();
  });
  addEventListener("scroll", refresh, { passive: true, capture: true });
  addEventListener("resize", refresh);
  document.addEventListener("toggle", refresh, true);
  new MutationObserver(refresh).observe(root, { attributes: true, attributeFilter: ["class", "data-room"] });
  refresh();
})();
