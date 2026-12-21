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
          if (top < 0 || top > window.innerHeight - 140) {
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

// Space view: on a wide screen every part of the page floats in one 3D scene and opens in place.
// The document itself is untouched: without this script, on phones, with ?view=doc and in print
// it stays the scrolling page.
(() => {
  const root = document.documentElement;
  const main = document.getElementById("main");
  const hero = document.getElementById("top");
  const projects = document.getElementById("projects");
  if (!main || !hero || !projects) return;
  // Height never switches the view on a computer: a short window gets the same scene, scaled (see `shrink`).
  // A phone turned sideways keeps the document, where touch targets stay full size.
  const wide = matchMedia(
    "(min-width: 720px) and (min-height: 620px), (min-width: 720px) and (hover: hover) and (pointer: fine)",
  );
  // The scene has one layout, drawn for a window at least this big; a smaller window shows that same layout scaled down.
  const FULL_WIDTH = 1100;
  const FULL_HEIGHT = 620;
  const HEADER = 72;
  // The intro panel is centred 34px below the window's centre (under the header); this much of the height is not its.
  const INTRO_CLEARANCE = 122;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const forcedDoc = new URLSearchParams(location.search).get("view") === "doc";
  const text = (el) => {
    if (!el) return "";
    const copy = el.cloneNode(true);
    copy.querySelectorAll("br").forEach((br) => br.replaceWith(" "));
    copy.querySelectorAll(".fold-hint").forEach((hint) => hint.remove());
    return copy.textContent.replace(/\s+/g, " ").trim();
  };

  const rooms = [...main.querySelectorAll("#live, #camp, #projects article, #cases, #closing")];
  const layout = {
    live: [45, 6, -120], camp: [72, 68, -40], modak: [23, 33, 70], "voice-ai": [71, 22, -70], space: [88, 52, 10],
    fortune: [56, 58, 90], platform: [21, 76, -30], cases: [45, 88, -150], closing: [72, 90, -160],
  };

  const switcher = document.createElement("a");
  switcher.className = "view-switch";
  const hub = document.createElement("nav");
  hub.className = "hub";
  hub.setAttribute("aria-label", "전체 보기");
  const space = document.createElement("div");
  space.className = "hub-space";
  for (const size of ["a", "b"]) {
    const orbit = document.createElement("span");
    orbit.className = `hub-orbit hub-orbit-${size}`;
    orbit.setAttribute("aria-hidden", "true");
    space.append(orbit);
  }
  const nodes = new Map();
  for (const room of rooms) {
    const node = document.createElement("a");
    const picture = room.matches("article") ? room.querySelector("figure img") : null;
    const [x, y, z] = layout[room.id] || [50, 50, 0];
    node.href = `#${room.id}`;
    node.className = `hub-node ${picture ? "hub-screen" : "hub-orb"}`;
    node.style.setProperty("--x", x);
    node.style.setProperty("--y", y);
    node.style.setProperty("--z", z);
    node.dataset.room = room.id;
    const body = document.createElement("span");
    body.className = "hub-body";
    const face = document.createElement("span");
    face.className = picture ? "hub-thumb" : "hub-disc";
    if (picture) {
      const img = document.createElement("img");
      img.src = picture.getAttribute("src");
      img.alt = "";
      img.width = picture.width;
      img.height = picture.height;
      face.append(img);
    }
    const kicker = document.createElement("span");
    kicker.className = "hub-kicker";
    kicker.textContent = text(room.querySelector(".project-kicker, .eyebrow"));
    const name = document.createElement("span");
    name.className = "hub-name";
    name.textContent = text(room.querySelector("h2, h3"));
    const label = document.createElement("span");
    label.className = "hub-label";
    label.append(kicker, name);
    body.append(face, label);
    node.append(body);
    space.append(node);
    nodes.set(room.id, node);
  }
  hub.append(space);

  const dock = document.createElement("nav");
  dock.className = "hub-dock";
  dock.setAttribute("aria-label", "공간 이동");
  const dockLink = (className) => {
    const link = document.createElement("a");
    link.className = className;
    dock.append(link);
    return link;
  };
  const prevLink = dockLink("hub-prev");
  const homeLink = dockLink("hub-home");
  homeLink.href = "#top";
  homeLink.textContent = "전체 보기";
  const nextLink = dockLink("hub-next");

  // ---- background: stars, nebula and the portal, drawn by one fragment shader ----
  const canvas = document.createElement("canvas");
  canvas.className = "space-bg";
  canvas.setAttribute("aria-hidden", "true");
  // Each part has its own sky: the two nebula colours. Going through the portal is how the sky changes.
  const MOODS = {
    "": [0.03, 0.13, 0.15, 0.13, 0.06, 0.2],
    live: [0.03, 0.16, 0.09, 0.04, 0.1, 0.18],
    camp: [0.05, 0.14, 0.12, 0.06, 0.09, 0.2],
    modak: [0.22, 0.11, 0.04, 0.05, 0.1, 0.22],
    "voice-ai": [0.17, 0.14, 0.03, 0.03, 0.14, 0.09],
    space: [0.03, 0.08, 0.22, 0.11, 0.05, 0.24],
    fortune: [0.17, 0.04, 0.17, 0.21, 0.08, 0.1],
    platform: [0.02, 0.15, 0.17, 0.03, 0.07, 0.22],
    cases: [0.19, 0.07, 0.04, 0.1, 0.04, 0.16],
    closing: [0.1, 0.1, 0.12, 0.08, 0.06, 0.16],
  };
  const moodOf = (room) => MOODS[(room && room.id) || ""] || MOODS[""];
  const sky = { time: 0, mouse: [0, 0], aim: [0, 0], focus: [0, 0], hover: 0, hoverAim: 0, portal: 0, dim: 0, dimAim: 0, mood: [...MOODS[""]], moodAim: MOODS[""] };
  let gl = null;
  let uniforms = null;
  const startSky = () => {
    try {
      gl = canvas.getContext("webgl", { antialias: false, alpha: false, powerPreference: "low-power" });
    } catch (error) {
      gl = null;
    }
    if (!gl) return;
    // A lost context leaves a blank, bright canvas over the page and nothing redraws it when motion is reduced.
    // Treat it as no WebGL at all: the still background takes over, the same as on a machine without it.
    canvas.addEventListener("webglcontextlost", () => {
      gl = null;
      canvas.hidden = true;
      root.classList.remove("has-sky");
    });
    const compile = (type, source) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      return gl.getShaderParameter(shader, gl.COMPILE_STATUS) ? shader : null;
    };
    const vertex = compile(gl.VERTEX_SHADER, "attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}");
    const fragment = compile(
      gl.FRAGMENT_SHADER,
      `precision highp float;
uniform vec2 uRes;uniform float uTime;uniform vec2 uMouse;uniform vec2 uFocus;
uniform float uHover;uniform float uPortal;uniform float uDim;uniform vec3 uDrop[12];uniform vec3 uA;uniform vec3 uB;
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*noise(p);p=p*2.03+vec2(17.1,9.2);a*=.5;}return s;}
float stars(vec2 uv,float scale,float seed){vec2 g=uv*scale;vec2 id=floor(g);vec2 f=fract(g)-.5;
  float h=hash(id+seed);if(h<.9)return 0.;
  vec2 o=(vec2(hash(id+seed+1.3),hash(id+seed+2.7))-.5)*.7;
  float tw=.65+.35*sin(uTime*(.6+h*2.4)+h*40.);
  return (1.-smoothstep(0.,.09*(h-.86)*7.,length(f-o)))*tw;}
vec2 toUv(vec2 px){return (vec2(px.x,uRes.y-px.y)-.5*uRes)/uRes.y;}
// Glass drops: circles joined by a smooth minimum, so two that come close stretch a neck and merge.
float field(vec2 uv){float d=9.;
  for(int i=0;i<12;i++){vec3 q=uDrop[i];if(q.z>0.){float s=length(uv-toUv(q.xy))-q.z/uRes.y;
    float h=clamp(.5+.5*(s-d)/.075,0.,1.);d=mix(s,d,h)-.075*h*(1.-h);}}
  return d;}
vec3 sky(vec2 uv){
  vec2 f=toUv(uFocus);
  vec2 d=uv-f;float r=length(d);float a=atan(d.y,d.x);
  float pw=uPortal;
  // A black hole at the picked spot: it opens, drags the sky round and inward, then its horizon takes the screen.
  float open=smoothstep(0.,.26,pw);
  float pull=smoothstep(.04,.72,pw);
  float grow=smoothstep(.6,1.,pw);
  float Rh=open*.11+grow*grow*2.6;
  float twist=uHover*.5*exp(-r*5.)+pull*(5.*exp(-r*1.5)+1.4/(1.+r*5.));
  float ca=cos(twist),sa=sin(twist);
  float bend=min(Rh*Rh*1.8/(r*r+.003),.94);
  vec2 w=f+mat2(ca,-sa,sa,ca)*d*(1.+pull*1.7*exp(-r*1.2))*(1.-bend);
  vec2 drift=uMouse*.03;
  float n1=fbm(w*1.5+drift+vec2(uTime*.008,0.));
  float n2=fbm(w*2.6-drift*2.+vec2(4.2,uTime*.011));
  vec3 col=vec3(.016,.022,.042);
  col+=uA*pow(n1,2.4)*1.7;
  col+=uB*pow(n2,3.2)*1.9;
  float st=stars(w+drift*.6,34.,1.)*.55+stars(w+drift*1.4,19.,7.)*.8+stars(w+drift*2.6,9.,13.)*1.1;
  col+=vec3(.82,.92,1.)*st;
  col*=1.-.45*uDim;
  float halo=exp(-pow((r-.19)/.035,2.))*(.55+.45*sin(a*3.+r*26.-uTime*2.2));
  col+=vec3(.25,.85,.72)*halo*uHover*.34+vec3(.5,.35,1.)*exp(-r*9.)*uHover*.16;
  vec3 hot=uA/max(max(uA.r,max(uA.g,uA.b)),.001);vec3 deep=uB/max(max(uB.r,max(uB.g,uB.b)),.001);
  float lr=log(r+.02);float flow=uTime*1.5+pw*8.;
  float infall=stars(vec2(a*2.4+lr*1.6,lr*1.7+flow),7.,21.)+stars(vec2(a*3.7+lr*2.3,lr*2.5+flow*1.5),5.,33.);
  col+=(hot*.75+.25)*infall*pull*exp(-max(r-Rh,0.)*2.4)*1.5*(1.-grow);
  float disk=exp(-pow((r-Rh*1.6)/(Rh*.42+.004),2.))*(.55+.45*sin(a*2.+lr*9.+uTime*6.));
  float doppler=.5+.5*cos(a-.6-uTime*.5);
  col+=mix(deep,hot+.25,doppler)*disk*open*1.7*(1.-grow);
  float photon=exp(-abs(r-Rh*1.05)*mix(170.,26.,grow));
  col+=vec3(1.,.95,.86)*photon*open*.95*(1.-smoothstep(.92,1.,pw));
  col*=mix(1.,smoothstep(Rh*.9,Rh,r),step(.0005,open));
  return col;}
void main(){
  vec2 uv=(gl_FragCoord.xy-.5*uRes)/uRes.y;
  float fade=1.-smoothstep(.05,.45,uPortal);
  float d=field(uv);
  vec2 g=vec2(field(uv+vec2(.0025,0.))-d,field(uv+vec2(0.,.0025))-d);
  vec2 n=g/max(length(g),1e-5);
  float inside=(1.-smoothstep(-.003,.003,d))*fade;
  float t=clamp(-d/.075,0.,1.);
  float edge=(1.-t)*(1.-t);
  vec3 col=sky(uv-n*edge*.095*inside);
  vec3 irid=.5+.5*cos(atan(n.y,n.x)+vec3(0.,2.09,4.19)+uTime*.35);
  col=mix(col,col*1.14+vec3(.012,.03,.042),inside);
  col+=pow(1.-t,4.)*inside*(vec3(.45,.9,.84)*.24+irid*.2);
  col+=vec3(1.)*pow(max(dot(n,normalize(vec2(-.55,.8))),0.),5.)*edge*inside*.6;
  col+=vec3(.6,.7,1.)*pow(max(dot(n,normalize(vec2(.6,-.75))),0.),9.)*edge*inside*.32;
  col*=1.-(1.-smoothstep(0.,.045,d))*(1.-inside)*.26*fade;
  gl_FragColor=vec4(col,1.);}`,
    );
    const program = gl.createProgram();
    if (!vertex || !fragment || !program) return void (gl = null);
    gl.attachShader(program, vertex);
    gl.attachShader(program, fragment);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return void (gl = null);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const at = gl.getAttribLocation(program, "p");
    gl.enableVertexAttribArray(at);
    gl.vertexAttribPointer(at, 2, gl.FLOAT, false, 0, 0);
    uniforms = {};
    for (const name of ["uRes", "uTime", "uMouse", "uFocus", "uHover", "uPortal", "uDim", "uDrop", "uA", "uB"])
      uniforms[name] = gl.getUniformLocation(program, name);
  };
  // Drop slots: one per glass orb in the scene, one that trails the pointer, the rest drift on their own.
  const drops = new Float32Array(36);
  const orbs = [...nodes.values()].filter((node) => node.classList.contains("hub-orb"));
  const pointer = { x: -999, y: -999, lagX: -999, lagY: -999, seen: false };
  const placeDrops = (step) => {
    drops.fill(0);
    let slot = 0;
    const put = (x, y, r) => {
      if (slot < 12 && r > 0) drops.set([x * scale, y * scale, r * scale], slot * 3);
      slot += 1;
    };
    const swell = 1 - Math.min(sky.portal * 3, 1);
    for (const orb of orbs) {
      const box = current ? null : orb.querySelector(".hub-disc").getBoundingClientRect();
      const hot = orb.matches(":hover, :focus-visible") ? 1.16 : 1;
      put(box ? box.left + box.width / 2 : 0, box ? box.top + box.height / 2 : 0, box ? Math.min(box.width / 2, 90) * hot * swell : 0);
    }
    slot = Math.max(slot, 6);
    const ease = Math.min(step * 5, 1);
    pointer.lagX += (pointer.x - pointer.lagX) * ease;
    pointer.lagY += (pointer.y - pointer.lagY) * ease;
    put(pointer.lagX, pointer.lagY, pointer.seen && !current && !calm.matches ? 30 * swell : 0);
    for (let i = 0; i < 4; i += 1)
      put(
        innerWidth * (0.5 + 0.44 * Math.sin(sky.time * 0.06 + i * 2.1)),
        innerHeight * (0.56 + 0.36 * Math.cos(sky.time * 0.075 + i * 1.7)),
        (22 + i * 11) * swell,
      );
  };
  let scale = 1;
  const fit = () => {
    scale = Math.min(devicePixelRatio || 1, 1.5);
    canvas.width = Math.round(innerWidth * scale);
    canvas.height = Math.round(innerHeight * scale);
    if (gl) gl.viewport(0, 0, canvas.width, canvas.height);
  };
  const paint = () => {
    if (!gl) return;
    gl.uniform2f(uniforms.uRes, canvas.width, canvas.height);
    gl.uniform1f(uniforms.uTime, sky.time);
    gl.uniform2f(uniforms.uMouse, sky.mouse[0], sky.mouse[1]);
    gl.uniform2f(uniforms.uFocus, sky.focus[0] * scale, sky.focus[1] * scale);
    gl.uniform1f(uniforms.uHover, sky.hover);
    gl.uniform1f(uniforms.uPortal, sky.portal);
    gl.uniform1f(uniforms.uDim, sky.dim);
    gl.uniform3f(uniforms.uA, sky.mood[0], sky.mood[1], sky.mood[2]);
    gl.uniform3f(uniforms.uB, sky.mood[3], sky.mood[4], sky.mood[5]);
    gl.uniform3fv(uniforms.uDrop, drops);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  let active = false;
  let current = null;
  let tween = null;
  let frame = 0;
  let last = 0;
  const liveOpen = () => Boolean(document.querySelector(".live-stage iframe"));
  const tick = (now) => {
    frame = 0;
    const step = Math.min((now - last) / 1000, 0.05);
    last = now;
    sky.time += step;
    if (tween) {
      const t = Math.min((now - tween.start) / tween.ms, 1);
      sky.portal = tween.from + (tween.to - tween.from) * t;
      if (t === 1) {
        const done = tween.done;
        tween = null;
        if (done) done();
      }
    }
    const ease = Math.min(step * 6, 1);
    sky.mouse[0] += (sky.aim[0] - sky.mouse[0]) * ease;
    sky.mouse[1] += (sky.aim[1] - sky.mouse[1]) * ease;
    sky.hover += (sky.hoverAim - sky.hover) * ease;
    sky.dim += (sky.dimAim - sky.dim) * ease;
    let moodGap = 0;
    for (let i = 0; i < 6; i += 1) {
      sky.mood[i] += (sky.moodAim[i] - sky.mood[i]) * Math.min(ease * 1.6, 1);
      moodGap = Math.max(moodGap, Math.abs(sky.moodAim[i] - sky.mood[i]));
    }
    space.style.setProperty("--ry", `${(-9 + sky.mouse[0] * 7).toFixed(2)}deg`);
    space.style.setProperty("--rx", `${(3 - sky.mouse[1] * 5).toFixed(2)}deg`);
    placeDrops(step);
    paint();
    const settling = Math.abs(sky.dim - sky.dimAim) > 0.01 || Math.abs(sky.hover - sky.hoverAim) > 0.01 || moodGap > 0.004;
    if (active && !document.hidden && (tween || settling || (!current && !calm.matches && !liveOpen()))) kick();
  };
  const kick = () => {
    if (frame || !active) return;
    last = performance.now();
    frame = requestAnimationFrame(tick);
  };
  const run = (to, ms, done) => {
    if (calm.matches) {
      sky.portal = 0;
      if (done) done();
      return kick();
    }
    tween = { from: sky.portal, to, ms, start: performance.now(), done };
    kick();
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
    // "프로젝트" names the whole list, which is the overview itself; from there it opens the first project.
    if (target === projects) return { target: rooms.find((room) => projects.contains(room)), room: rooms.find((room) => projects.contains(room)) };
    const room = target ? rooms.find((candidate) => candidate.contains(target)) : null;
    return { target, room: room || null };
  };
  const show = (room, target) => {
    const previous = current;
    // A term card belongs to the part it was opened in; it must not outlive that part.
    if (room !== current) document.querySelector(".term-card-close")?.click();
    main.querySelectorAll(".is-room, .has-room").forEach((el) => el.classList.remove("is-room", "has-room"));
    current = room;
    sky.dimAim = room ? 1 : 0;
    sky.moodAim = moodOf(room);
    if (calm.matches) sky.mood = [...sky.moodAim];
    if (!room) {
      delete root.dataset.room;
      scrollTo({ top: 0, behavior: "instant" });
      if (previous) nodes.get(previous.id).focus({ preventScroll: true });
      shrink();
      return kick();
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
    prevLink.textContent = `← ${nodes.get(before.id).querySelector(".hub-name").textContent}`;
    nextLink.href = `#${after.id}`;
    nextLink.textContent = `${nodes.get(after.id).querySelector(".hub-name").textContent} →`;
    // Where to scroll is measured on the flat layout: the entrance transform would bend the positions of a
    // long part, and a smooth scroll would still be running when the next one starts.
    room.style.animation = "none";
    scrollTo({ top: 0, behavior: "instant" });
    if (target && target !== room) target.scrollIntoView({ block: "start", behavior: "instant" });
    room.getBoundingClientRect();
    room.style.animation = "";
    room.setAttribute("tabindex", "-1");
    room.focus({ preventScroll: true });
    kick();
  };
  // One moving thing carries the eye from the first frame to the last: the picked card's own picture grows and
  // travels until it IS the picture of the opened part (and goes back the same way). Everything else only fades,
  // and the sky drifts to the part's colours. No flash, no cut.
  const MORPH = 640;
  const EASE = "cubic-bezier(0.4, 0, 0.2, 1)";
  const faceOf = (node) => node.querySelector(".hub-thumb, .hub-disc");
  const shotOf = (room) => {
    const shot = room.querySelector("figure img");
    return shot && shot.getClientRects().length ? shot : null;
  };
  const boxOf = (el, clip) => {
    const at = el.getBoundingClientRect();
    const top = clip ? Math.max(at.top, 84) : at.top;
    const bottom = clip ? Math.min(at.bottom, innerHeight - 20) : at.bottom;
    return { left: at.left, top, width: at.width, height: Math.max(bottom - top, 40), radius: getComputedStyle(el).borderRadius };
  };
  const frameOf = (box, opacity) => ({
    left: `${box.left}px`, top: `${box.top}px`, width: `${box.width}px`, height: `${box.height}px`,
    borderRadius: box.radius, opacity,
  });
  let carrier = null;
  const carry = (shot, from, to, cover, done) => {
    if (carrier) carrier.remove();
    carrier = document.createElement(shot ? "img" : "div");
    carrier.className = shot ? "carrier" : "carrier carrier-glass";
    carrier.setAttribute("aria-hidden", "true");
    if (shot) {
      carrier.alt = "";
      carrier.src = shot.currentSrc || shot.src;
    }
    document.body.append(carrier);
    const mine = carrier;
    // A picture lands on the same picture and stays solid; a glass body dissolves into the panel it becomes.
    const end = shot ? 1 : 0;
    const motion = mine.animate([frameOf(from, 1), { ...frameOf(to, end), offset: 1 }], { duration: MORPH, easing: EASE, fill: "forwards" });
    cover.style.visibility = "hidden";
    motion.finished.then(() => {
      cover.style.visibility = "";
      mine.animate([{ opacity: end }, { opacity: 0 }], { duration: 140, fill: "forwards" }).finished.then(() => {
        mine.remove();
        if (carrier === mine) carrier = null;
      });
      if (done) done();
    }, () => {});
    return mine;
  };
  let diving = false;
  const route = () => {
    if (!active || diving) return;
    const { target, room } = roomFor();
    if (room === current) return show(room, target);
    const leaving = current;
    const shot = leaving && !room && !calm.matches ? shotOf(leaving) : null;
    const from = leaving && !room && !calm.matches ? boxOf(shot || leaving, !shot) : null;
    show(room, target);
    if (!from) return;
    // Back to the overview: the picture returns to its card while the rest fades back in.
    const face = faceOf(nodes.get(leaving.id));
    root.classList.add("is-surfacing");
    carry(shot, from, boxOf(face), face, () => root.classList.remove("is-surfacing"));
  };
  const dive = (node) => {
    const goal = rooms.find((room) => `#${room.id}` === node.hash);
    const face = faceOf(node);
    const from = boxOf(face);
    // Where it will land is read from the opened layout and put back before anything is painted.
    show(goal, goal);
    const shot = shotOf(goal);
    const landing = shot || goal;
    const to = boxOf(landing, !shot);
    show(null, null);
    diving = true;
    root.classList.add("is-diving");
    sky.moodAim = moodOf(goal);
    kick();
    carry(shot ? face.querySelector("img") || shot : null, from, to, face, () => {
      landing.style.visibility = "";
      root.classList.remove("is-diving", "is-arriving");
    });
    setTimeout(() => {
      diving = false;
      root.classList.add("is-arriving");
      if (shot) landing.style.visibility = "hidden";
      if (location.hash !== node.hash) location.hash = node.hash;
      route();
    }, MORPH * 0.42);
  };
  hub.addEventListener("click", (event) => {
    const node = event.target.closest(".hub-node");
    if (!node || calm.matches || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (!diving) dive(node);
  });
  const aimAt = (node) => {
    if (diving || current) return;
    const box = node.querySelector(".hub-thumb, .hub-disc").getBoundingClientRect();
    sky.focus = [box.left + box.width / 2, box.top + box.height / 2];
    sky.hoverAim = 1;
    kick();
  };
  const rest = () => {
    sky.hoverAim = 0;
    kick();
  };
  for (const node of nodes.values()) {
    node.addEventListener("pointerenter", () => aimAt(node));
    node.addEventListener("pointerleave", rest);
    node.addEventListener("focus", () => aimAt(node));
    node.addEventListener("blur", rest);
  }
  // The pointer lights the glass it is over, leans the title, and tips the picture it is on.
  let tipped = null;
  addEventListener("pointermove", (event) => {
    if (!active) return;
    root.style.setProperty("--mx", `${event.clientX}px`);
    root.style.setProperty("--my", `${event.clientY}px`);
    if (calm.matches) return;
    const px = (event.clientX / innerWidth) * 2 - 1;
    const py = (event.clientY / innerHeight) * 2 - 1;
    root.style.setProperty("--px", px.toFixed(3));
    root.style.setProperty("--py", py.toFixed(3));
    const picture = current && !liveOpen() ? event.target.closest?.(".is-room .image-link, .has-room .image-link") : null;
    if (tipped && tipped !== picture) {
      tipped.style.removeProperty("--tx");
      tipped.style.removeProperty("--ty");
    }
    tipped = picture;
    if (picture) {
      const box = picture.getBoundingClientRect();
      picture.style.setProperty("--tx", (((event.clientX - box.left) / box.width) * 2 - 1).toFixed(3));
      picture.style.setProperty("--ty", (((event.clientY - box.top) / box.height) * 2 - 1).toFixed(3));
    }
    if (current) return;
    pointer.x = event.clientX;
    pointer.y = event.clientY;
    if (!pointer.seen) {
      pointer.seen = true;
      pointer.lagX = pointer.x;
      pointer.lagY = pointer.y;
    }
    sky.aim = [px, py];
  });
  addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !active || !current || document.querySelector("dialog[open]")) return;
    location.hash = "#top";
  });
  addEventListener("hashchange", route);
  const shrink = () => {
    const scale = Math.max(0.3, Math.min(1, innerWidth / FULL_WIDTH, (innerHeight - HEADER) / (FULL_HEIGHT - HEADER)));
    root.classList.toggle("is-scaled", active && scale < 1);
    root.style.setProperty("--fit", scale.toFixed(4));
    // The intro panel has to fit between the header and the bottom edge, whatever its text wraps to. It is
    // measured, not guessed from the window size: the note goes first, and only then the panel itself shrinks.
    root.classList.remove("no-note");
    root.style.setProperty("--intro-fit", "1");
    if (!active || current) return;
    const room = (innerHeight - INTRO_CLEARANCE) / scale;
    if (hero.offsetHeight > room) root.classList.add("no-note");
    if (hero.offsetHeight > room) root.style.setProperty("--intro-fit", (room / hero.offsetHeight).toFixed(4));
  };
  document.fonts?.ready.then(shrink);
  addEventListener("resize", () => {
    shrink();
    if (!active) return;
    fit();
    kick();
  });
  document.addEventListener("visibilitychange", kick);
  // Entering or leaving Modak changes whether the sky may keep animating next to it.
  new MutationObserver(kick).observe(main, { childList: true, subtree: true });

  const apply = () => {
    const want = wide.matches && !forcedDoc;
    switcher.hidden = !wide.matches;
    switcher.href = forcedDoc ? "./" : "?view=doc";
    switcher.textContent = forcedDoc ? "공간으로 보기" : "문서로 보기";
    if (want === active) return;
    active = want;
    root.classList.toggle("in-space", active);
    shrink();
    if (active) {
      main.before(hub);
      document.body.append(dock, canvas);
      if (!gl) startSky();
      canvas.hidden = !gl;
      root.classList.toggle("has-sky", Boolean(gl));
      fit();
      route();
      kick();
    } else {
      show(null);
      root.classList.remove("has-sky");
      hub.remove();
      dock.remove();
      canvas.remove();
    }
  };
  document.body.append(switcher);
  wide.addEventListener("change", apply);
  apply();
})();

// Soft bodies: in the space view every button and piece of display type is a small spring-mass body.
// It leans and bulges toward a pointer that comes near, squashes when pressed, and wobbles back to rest.
(() => {
  const root = document.documentElement;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const PICK =
    "a, button, summary, h1, h2, h3, .hub-label, .hub-thumb, .note-tags span, .eyebrow, .project-kicker, .cm-verdict, .tl-node";
  // Only controls and display type: links and terms inside running text stay ordinary text.
  const SKIP = ".image-link, .hub-node, .skip-link, .term, .term-card *, dialog *, p a, li a, dd a, dt a, td a, figcaption a";
  const WHERE = ".header, .hub, .hub-dock, .view-switch, #top, .is-room, .has-room, .footer";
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
      if (box.width < 8 || box.width > 760 || box.height > 220) continue;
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
    if (root.classList.contains("in-space") && !calm.matches && idle < 0.4) wake();
  };
  const wake = () => {
    if (frame || calm.matches || !root.classList.contains("in-space")) return;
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
  new MutationObserver(() => {
    if (!root.classList.contains("in-space")) bodies.forEach((body) => release(body.el));
    refresh();
  }).observe(root, { attributes: true, attributeFilter: ["class", "data-room"] });
  document.addEventListener("toggle", refresh, true);
})();

// Every letter reacts: in the space view the text of what is on screen is split into words and letters, and the
// letters near the pointer swell, lean toward it and spring back. Text content, selection and search stay the same.
(() => {
  const root = document.documentElement;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const WHERE = ".header, .hub, .hub-dock, .view-switch, #top, .is-room, .has-room";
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
      node.replaceWith(parts);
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
          word.control = unpainted || Boolean(word.el.closest("a, button, summary, label"));
        }
        // Inside a control the control itself is the soft body; its letters stay whole so its name reads as written.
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
    if (frame || calm.matches || !root.classList.contains("in-space")) return;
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

// The character beside the name follows the pointer with its head and eyes. One picture holds 95 views (19 across, 5 down)
// taken in a Modak character studio; a second holds the eye band of each view with the eyes closed.
// The character is the Modak family-wardrobe chibi. A spring drives the direction and the nearest view is drawn whole, so the face stays sharp;
// the views are 3.6 degrees apart, close enough to read as one motion. The eyes blink from the closed-eye band.
(() => {
  const me = document.querySelector(".me");
  if (!me || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const COLS = 19, ROWS = 5, W = 260, H = 312;
  // top/band: where the closed-eye strip sits in a view. face: how far down the box the face is.
  const skin = { top: 114, band: 141, face: 0.5 };
  const load = (src) => new Promise((done, fail) => {
    const img = new Image();
    img.onload = () => done(img);
    img.onerror = fail;
    img.src = src;
  });
  Promise.all([load("assets/me-kid.webp"), load("assets/me-kid-blink.webp")]).then(([views, closed]) => {
    const canvas = document.createElement("canvas");
    canvas.setAttribute("aria-hidden", "true");
    me.append(canvas);
    const ctx = canvas.getContext("2d");
    const aim = { x: 0, y: 0 }, at = { x: 0, y: 0 }, speed = { x: 0, y: 0 };
    let last = 0, blinkAt = performance.now() + 1800, drawn = "", running = false;

    const fit = () => {
      const box = me.getBoundingClientRect();
      const scale = Math.min(devicePixelRatio || 1, 2);
      const w = Math.max(1, Math.round(box.width * scale)), h = Math.max(1, Math.round(box.height * scale));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; drawn = ""; }
    };
    // Draw one whole view. Views of different head angles are never laid over each other: that reads as a ghost.
    const show = (sheet, cell, top, col, row) => {
      ctx.drawImage(sheet, col * W, row * cell, W, cell, 0, top / H * canvas.height, canvas.width, cell / H * canvas.height);
    };
    const frame = (time) => {
      if (!running) return;
      requestAnimationFrame(frame);
      const dt = Math.min(0.05, (time - last) / 1000 || 0.016);
      last = time;
      const goalX = aim.x, goalY = aim.y;
      for (const k of ["x", "y"]) {
        const goal = k === "x" ? goalX : goalY;
        speed[k] += (goal - at[k]) * 70 * dt;
        speed[k] *= Math.exp(-11 * dt);
        at[k] += speed[k] * dt;
      }
      if (time > blinkAt + 190) blinkAt = time + 2400 + Math.random() * 3600;
      const phase = (time - blinkAt) / 190;
      const lid = phase > 0 && phase < 1 ? Math.sin(Math.PI * phase) ** 0.6 : 0;
      const col = Math.round((Math.max(-1, Math.min(1, at.x)) + 1) / 2 * (COLS - 1));
      const row = Math.round((Math.max(-1, Math.min(1, at.y)) + 1) / 2 * (ROWS - 1));
      const shut = lid > 0.5;
      const key = `${col} ${row} ${shut}`;
      if (key === drawn) return;
      drawn = key;
      show(views, H, 0, col, row);
      if (shut) show(closed, skin.band, skin.top, col, row);
    };
    const wake = (on) => {
      if (on === running) return;
      running = on;
      if (on) { last = performance.now(); fit(); requestAnimationFrame(frame); }
    };
    addEventListener("pointermove", (event) => {
      const box = me.getBoundingClientRect();
      if (!box.width) return;
      // The turn is measured from the face and saturates smoothly with distance.
      const dx = event.clientX - (box.left + box.width / 2), dy = event.clientY - (box.top + box.height * skin.face);
      aim.x = Math.tanh(dx / (innerWidth * 0.3));
      aim.y = Math.tanh(dy / (innerHeight * 0.34));
    }, { passive: true });
    document.documentElement.addEventListener("pointerleave", () => { aim.x = aim.y = 0; });
    new ResizeObserver(fit).observe(me);
    let seen = true;
    new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; wake(seen && !document.hidden); }).observe(me);
    document.addEventListener("visibilitychange", () => wake(seen && !document.hidden));
    wake(true);
  }).catch(() => {});
})();
