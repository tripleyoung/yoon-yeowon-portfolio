// The workbench on the first screen.
// The desk is the screen itself: the eye moves, the plane z = 0 never does, so text printed on the mat stays put
// while everything lying on it shows its sides. World units are CSS pixels, z points at the reader.
// Where things lie is decided by the page (elements with data-thing); this file only gives them a body.
// The mat is the page's own background, so without WebGL the same desk is still there, with still pictures on it
// (assets/desk, made by tools/portfolio/print-desk.mjs from this very file).
import * as T from "./assets/three/three.module.min.js";

const EYE = 3800; // distance from the desk to the eye
const LEAN = 0.6; // how far below the middle the eye sits (tangent): this is what shows the front of standing things
const SUN = new T.Vector3(-0.52, 0.4, 0.75).normalize();
const SOFT = 0.12; // tangent of half the sun's width: shadows start sharp and open with height

// ---- one sun, with a shadow that softens with distance (percentage-closer soft shadows) ----
const RANGE = 2600;
{
  const chunk = T.ShaderChunk.shadowmap_pars_fragment, last = "return mix( 1.0, shadow, shadowIntensity );";
  const from = chunk.lastIndexOf("float getShadow( sampler2D shadowMap,"), to = chunk.indexOf("}", chunk.indexOf(last, from)) + 1;
  if (from < 0 || !chunk.includes(last)) throw new Error("three.js changed its shadow code");
  T.ShaderChunk.shadowmap_pars_fragment = `${chunk.slice(0, from)}
  #define SUN_LOOK 24
  #define SUN_RAYS 48
  float sunNoise(vec2 p){return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}
  vec2 sunDisk(int i,int n,float phi){float r=sqrt((float(i)+.5)/float(n));float a=float(i)*2.399963+phi;return vec2(cos(a),sin(a))*r;}
  float getShadow(sampler2D shadowMap,vec2 shadowMapSize,float shadowIntensity,float shadowBias,float shadowRadius,vec4 shadowCoord){
    vec3 c=shadowCoord.xyz/shadowCoord.w;c.z+=shadowBias;
    if(c.x<0.||c.x>1.||c.y<0.||c.y>1.||c.z>1.)return 1.;
    float phi=sunNoise(gl_FragCoord.xy)*6.2831853;
    // shadowRadius carries the uv width of the penumbra for one unit of depth.
    float reach=shadowRadius*.2;float sum=0.,hits=0.;
    for(int i=0;i<SUN_LOOK;i++){float d=texture2D(shadowMap,c.xy+sunDisk(i,SUN_LOOK,phi)*reach).r;if(d<c.z){sum+=d;hits+=1.;}}
    if(hits<1.)return 1.;
    float wide=max((c.z-sum/hits)*shadowRadius,1.1/shadowMapSize.x);
    float lit=0.;
    for(int i=0;i<SUN_RAYS;i++)lit+=step(c.z,texture2D(shadowMap,c.xy+sunDisk(i,SUN_RAYS,phi)*wide).r);
    return mix(1.,lit/float(SUN_RAYS),shadowIntensity);
  }
  ${chunk.slice(to)}`;
}

const rounded = (w, h, r) => {
  const s = new T.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.absarc(x + w - r, y + r, r, -Math.PI / 2, 0);
  s.lineTo(x + w, y + h - r);
  s.absarc(x + w - r, y + h - r, r, 0, Math.PI / 2);
  s.lineTo(x + r, y + h);
  s.absarc(x + r, y + h - r, r, Math.PI / 2, Math.PI);
  s.lineTo(x, y + r);
  s.absarc(x + r, y + r, r, Math.PI, Math.PI * 1.5);
  return s;
};
// A slab with rounded corners and a real bevel, lying on z = 0.
const slab = (w, h, d, r, bevel = Math.min(d * 0.35, 3)) => {
  const g = new T.ExtrudeGeometry(rounded(w - bevel * 2, h - bevel * 2, Math.max(r - bevel, 0.5)), {
    depth: d - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 5, curveSegments: 14,
  });
  g.translate(0, 0, bevel);
  return g;
};
const face = (w, h, r) => {
  const g = new T.ShapeGeometry(rounded(w, h, r), 14);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i += 1) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
  return g;
};
// Paper never lies quite flat: `lift(x, y)` says how high it stands, x and y running from -0.5 to 0.5.
const sheet = (w, h, lift, nx = 24, ny = 32) => {
  const g = new T.PlaneGeometry(w, h, nx, ny), p = g.attributes.position;
  for (let i = 0; i < p.count; i += 1) p.setZ(i, lift(p.getX(i) / w, p.getY(i) / h));
  g.computeVertexNormals();
  return g;
};

// ---- paper ----
// Printed at an exact power of two of the screen's pixels: the smaller copies the GPU picks are then clean halves.
const sheetOf = (w, h, more = 1) => {
  const k = 2 * more * Math.min(devicePixelRatio || 1, 2);
  const c = document.createElement("canvas");
  c.width = Math.round(w * k);
  c.height = Math.round(h * k);
  const g = c.getContext("2d");
  g.scale(k, k);
  return { c, g };
};
const textureOf = (canvas) => {
  const t = new T.CanvasTexture(canvas);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
};
const print = (w, h, draw) => {
  const { c, g } = sheetOf(w, h);
  draw(g, w, h);
  return textureOf(c);
};
// A printed sheet with pen marks on top.
const marked = (w, h, draw) => {
  const { c, g } = sheetOf(w, h, 1.5), marks = []; // read through a magnifier, so printed finer
  draw(g, w, h, marks);
  g.fillStyle = "#cf1d14";
  for (const points of marks) {
    const curve = new T.CatmullRomCurve3(points.map(([x, y]) => new T.Vector3(x, y, 0)), false, "centripetal");
    const n = Math.ceil(curve.getLength() / 1.1), seed = points.length + points[0][0];
    for (let i = 0; i <= n; i += 1) {
      const at = i / n, p = curve.getPoint(at);
      const press = Math.min(1, 0.5 + 5 * at) * Math.min(1, 0.35 + 5 * (1 - at)) * (0.86 + 0.14 * Math.sin(at * 17 + seed));
      g.beginPath();
      g.arc(p.x, p.y, 1.05 * press, 0, 7);
      g.fill();
    }
  }
  return textureOf(c);
};
const FONT = '"Pretendard Variable", Pretendard, sans-serif';
const wrap = (g, words, width) => {
  const lines = [];
  let line = "";
  for (const word of words.split(" ")) {
    const next = line ? `${line} ${word}` : word;
    if (line && g.measureText(next).width > width) {
      lines.push(line);
      line = word;
    } else line = next;
  }
  lines.push(line);
  return lines;
};
// The four clauses typed into the running service on 2026-12-19. It called all four risky.
const CLAUSES = [
  ["임대인은 잔금일에 이 주택을 담보로 은행 대출을 실행할 수 있다.", "은행 대출을 실행할 수 있다."],
  ["임차인은 계약기간 동안 전입신고를 하지 않는다.", "전입신고를 하지 않는다."],
  ["보증금은 다음 임차인이 들어오면 반환한다.", "다음 임차인이 들어오면"],
  ["퇴실 시 원상복구는 일체 임차인이 부담한다.", "일체 임차인이 부담한다."],
];
// The housing lease form: parties and terms in tables, the special clauses in their box, two seals at the foot.
const lease = (g, w, h, marks) => {
  const s = w / 216, left = 12 * s, right = w - left, wide = right - left;
  const type = (weight, size) => (g.font = `${weight} ${size * s}px ${FONT}`);
  const line = (x0, y0, x1, y1, t = 0.8) => {
    g.lineWidth = t * s;
    g.beginPath();
    g.moveTo(x0, y0);
    g.lineTo(x1, y1);
    g.stroke();
  };
  g.fillStyle = "#fbfaf6";
  g.fillRect(0, 0, w, h);
  g.fillStyle = "#16181b";
  g.strokeStyle = "#1d2024";
  g.textBaseline = "alphabetic";
  type(800, 17.5);
  g.textAlign = "center";
  g.letterSpacing = `${1.2 * s}px`;
  g.fillText("주택임대차계약서", w / 2, 29 * s);
  g.letterSpacing = "0px";
  line(left, 36 * s, right, 36 * s, 1.4);
  line(left, 38.4 * s, right, 38.4 * s, 0.5);
  // Tables: a grey name cell, then what was written in.
  const seal = (x, y, r = 5.6) => {
    g.strokeStyle = g.fillStyle = "#c3261b";
    g.lineWidth = 1.1 * s;
    g.beginPath();
    g.arc(x, y, r * s, 0, 7);
    g.stroke();
    type(800, r * 1.05);
    g.textAlign = "center";
    g.fillText("인", x, y + r * 0.38 * s);
    g.strokeStyle = "#1d2024";
  };
  const table = (y, rowHeight, rows, name) => {
    rows.forEach((cells, i) => {
      const top = y + i * rowHeight;
      let x = left;
      cells.forEach(([label, value, share], k) => {
        const cell = wide * share;
        g.fillStyle = "#dedcd3";
        g.fillRect(x, top, name, rowHeight);
        g.fillStyle = "#0c0d0f";
        type(800, 7.2);
        g.textAlign = "center";
        g.fillText(label, x + name / 2, top + rowHeight / 2 + 2.4 * s);
        g.textAlign = "left";
        type(700, 7.4);
        g.fillText(value, x + name + 4 * s, top + rowHeight / 2 + 2.4 * s);
        line(x + name, top, x + name, top + rowHeight);
        if (k) line(x, top, x, top + rowHeight);
        x += cell;
      });
      line(left, top, right, top);
    });
    const end = y + rows.length * rowHeight;
    line(left, end, right, end);
    line(left, y, left, end);
    line(right, y, right, end);
    return end;
  };
  let y = table(45 * s, 12.6 * s, [
    [["소재지", "○○시 ○○구 ○○로 12, 402호", 1]],
    [["구 조", "철근콘크리트조", 0.52], ["면 적", "45.2㎡", 0.48]],
    [["보증금", "금 오천만 원정", 0.52], ["월 세", "650,000원", 0.48]],
    [["기 간", "2026. 3. 15. 부터 24개월", 1]],
  ], 27 * s);
  y += 12.5 * s;
  g.fillStyle = "#16181b";
  type(800, 10);
  g.textAlign = "left";
  g.fillText("특약사항", left, y);
  type(700, 6.8);
  g.fillStyle = "#565a5f";
  g.textAlign = "right";
  g.fillText("시험용 문구", right, y);
  g.textAlign = "left";
  const box = y + 4.5 * s, size = 9 * s, step = 13.2 * s, indent = left + 15 * s, width = right - indent - 4 * s;
  y = box + 11.6 * s;
  CLAUSES.forEach(([lead, risk], n) => {
    g.fillStyle = "#16181b";
    type(700, 9);
    g.fillText(`${n + 1}.`, left + 5 * s, y);
    type(700, 9);
    const words = lead ? [...lead.split(" ").map((t) => [t, false]), ...risk.split(" ").map((t) => [t, true])] : risk.split(" ").map((t) => [t, true]);
    let x = 0;
    const risks = [];
    for (const [word, risky] of words) {
      const long = g.measureText(word).width, gap = x ? g.measureText(" ").width : 0;
      if (x && x + gap + long > width) {
        x = 0;
        y += step;
      } else x += gap;
      g.fillText(word, indent + x, y);
      if (risky) {
        const same = risks.length && risks[risks.length - 1][2] === y;
        if (same) risks[risks.length - 1][1] = x + long;
        else risks.push([x, x + long, y]);
      }
      x += long;
    }
    risks.forEach(([a, b, base]) => {
      const m = [];
      for (let t = 0; t <= 8; t += 1) m.push([indent + a - 1 + ((b - a + 3) * t) / 8, base + size * 0.3 + Math.sin(t * 1.7 + n) * 0.5]);
      marks.push(m);
    });
    y += step + 1.4 * s;
  });
  const foot = y - 5.6 * s;
  g.strokeStyle = "#16181b";
  g.lineWidth = 1.2 * s;
  g.strokeRect(left, box, wide, foot - box);
  g.strokeStyle = "#1d2024";
  const parties = foot + 6 * s, tall = 15 * s;
  table(parties, tall, [[["임대인", "홍 길 동", 1]], [["임차인", "김 영 희", 1]]], 34 * s);
  seal(right - 16 * s, parties + tall * 0.5);
  seal(right - 16 * s, parties + tall * 1.5);
  return { box, foot };
};

// The typeface arrives in slices, so every letter that gets printed is asked for by name.
const letters = () => {
  const text = `${CLAUSES.flat().join("")}주택임대차계약서소재지구조면적보증금월세기간특약사항시험용문구임대인차홍길동김영희○로호철근콘크리트조㎡금오천만원정부터개월0123456789.,`;
  return Promise.all([600, 700, 800].map((weight) => document.fonts.load(`${weight} 20px "Pretendard Variable"`, text)));
};

// The picture on the display: one image fades into the next, each filling the glass from its top edge.
const display = () => new T.ShaderMaterial({
  uniforms: { a: { value: null }, b: { value: null }, fa: { value: new T.Vector2(1, 1) }, fb: { value: new T.Vector2(1, 1) }, t: { value: 1 } },
  vertexShader: "varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
  fragmentShader: `uniform sampler2D a;uniform sampler2D b;uniform vec2 fa;uniform vec2 fb;uniform float t;varying vec2 u;
    vec2 fit(vec2 f){return vec2(.5+(u.x-.5)*f.x,1.-(1.-u.y)*f.y);}
    void main(){gl_FragColor=mix(texture2D(a,fit(fa)),texture2D(b,fit(fb)),t);
    #include <colorspace_fragment>
    }`,
});

// How far each thing stands off the mat: that decides how wide its contact shade spreads.
const THICK = { photo: 3, lease: 5, app: 15, screen: 16, reel: 15, strip: 3 };
// How far it comes up when its project is pointed at. Paper stays lower, or its corner comes through the phone on top of it.
const RISE = { lease: 16, strip: 16 };
const rise = (kind) => RISE[kind] ?? 34;
// The four findings on the clause checker's screen, as shares of its width and height from the top left.
const FOUND = [[0.36, 0.3], [0.36, 0.43], [0.36, 0.545], [0.36, 0.65]];
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

// Everything here is measured in desk units (--u in styles.css): 1440 × 900 of them on a wide mat, 780 across on a tall
// one. A window only decides how many pixels a unit is. `frame` is the part of the page the desk covers.
export const startDesk = async ({ elements, frame: area, unit, photo, still = false, onLost }) => {
  await letters();
  const canvas = document.createElement("canvas");
  canvas.className = "desk-gl";
  canvas.setAttribute("aria-hidden", "true");
  // A computer that would draw this without a graphics chip is better served by the still pictures.
  const context = canvas.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true, powerPreference: "high-performance", failIfMajorPerformanceCaveat: !still });
  if (!context) return null;
  const renderer = new T.WebGLRenderer({ canvas, context, alpha: true, antialias: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.BasicShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.toneMapping = T.NeutralToneMapping;
  canvas.addEventListener("webglcontextlost", (event) => {
    event.preventDefault();
    lost = true;
    cancelAnimationFrame(running);
    canvas.remove(); // a canvas without its context is painted white, over everything
    if (onLost) onLost();
  });
  let lost = false;

  const scene = new T.Scene();
  const eye = new T.PerspectiveCamera();

  // A room to reflect: a bright window up and to the left, pale walls, the green of the mat from below.
  const room = new T.Scene();
  room.add(new T.Mesh(new T.SphereGeometry(10, 32, 16), new T.ShaderMaterial({
    side: T.BackSide,
    vertexShader: "varying vec3 d;void main(){d=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: `varying vec3 d;void main(){vec3 n=normalize(d);
      vec3 c=mix(vec3(.10,.26,.20),vec3(.74,.80,.86),smoothstep(-.25,.5,n.z));
      vec2 w=vec2(dot(n,normalize(vec3(.6,.75,0.))),dot(n,normalize(vec3(-.55,.44,.0))));
      float win=smoothstep(.44,.40,abs(w.x))*smoothstep(.12,.2,w.y)*smoothstep(.98,.9,w.y)*step(.05,n.z);
      win*=.35+.65*step(.018,abs(w.x));
      c+=vec3(1.,.96,.88)*win*5.;gl_FragColor=vec4(c,1.);}`,
  })));
  const baker = new T.PMREMGenerator(renderer);
  scene.environment = baker.fromScene(room, 0.01).texture;
  scene.environmentIntensity = 0.7;
  baker.dispose();

  const sun = new T.DirectionalLight("#fff3e0", 2.7);
  sun.castShadow = true;
  sun.shadow.bias = -0.0009;
  sun.shadow.mapSize.setScalar(Math.min(innerWidth < 900 ? 2048 : 4096, renderer.capabilities.maxTextureSize));
  scene.add(sun, sun.target);

  // The mat itself is the page. Only the shade that falls on it is drawn, over the printed text too. The eye moves but
  // the mat does not, so that shade is worked out once and kept until something on the desk moves.
  const shade = { uBox: { value: Array.from({ length: 12 }, () => new T.Vector4()) }, uLie: { value: Array.from({ length: 12 }, () => new T.Vector4()) } };
  const ground = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShadowMaterial({ color: "#04231a", opacity: 0.56 }));
  ground.receiveShadow = true;
  ground.material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shade);
    shader.vertexShader = shader.vertexShader.replace("void main() {", "varying vec2 vDesk;\nvoid main() {\n  vDesk = (modelMatrix * vec4(position, 1.)).xy;");
    shader.fragmentShader = shader.fragmentShader
      .replace("void main() {", `varying vec2 vDesk;uniform vec4 uBox[12];uniform vec4 uLie[12];
        void main() {
          float open = 1.;
          for (int i = 0; i < 12; i++) {
            if (uLie[i].w <= 0.) continue;
            vec2 q = vDesk - uBox[i].xy;
            q = abs(vec2(q.x * uLie[i].x + q.y * uLie[i].y, q.y * uLie[i].x - q.x * uLie[i].y)) - uBox[i].zw;
            float r = 5. + uLie[i].z * .9;
            open *= 1. - uLie[i].w * exp(-length(max(q, 0.)) / r) * (1. - .7 * smoothstep(0., 90., uLie[i].z));
          }`)
      .replace("gl_FragColor = vec4( color, opacity * ( 1.0 - getShadowMask() ) );", "gl_FragColor = vec4( color, 1. - ( 1. - opacity * ( 1. - getShadowMask() ) ) * open );");
  };
  const kept = new T.WebGLRenderTarget(1, 1, { depthBuffer: false });
  const mat = new T.Mesh(new T.PlaneGeometry(1, 1), new T.ShaderMaterial({
    uniforms: { map: { value: kept.texture } },
    transparent: true,
    depthWrite: false,
    vertexShader: "varying vec2 u;void main(){u=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
    fragmentShader: "uniform sampler2D map;varying vec2 u;void main(){gl_FragColor=vec4(.0157,.1373,.102,texture2D(map,u).a);}",
  }));
  mat.renderOrder = -1;
  mat.visible = false;
  const above = new T.OrthographicCamera();
  above.layers.set(2);
  ground.layers.enable(2);
  sun.layers.enable(2);
  scene.add(ground, mat);

  const loader = new T.TextureLoader();
  const pictures = new Map();
  const picture = (src) => {
    if (!pictures.has(src)) {
      pictures.set(src, loader.loadAsync(src).then((t) => {
        t.colorSpace = T.SRGBColorSpace;
        t.anisotropy = 8;
        renderer.initTexture(t);
        return t;
      }));
    }
    return pictures.get(src);
  };
  const mesh = (geometry, material, cast = true, take = true) => {
    const m = new T.Mesh(geometry, material);
    m.castShadow = cast;
    m.receiveShadow = take;
    return m;
  };
  const paperOf = (map) => new T.MeshStandardMaterial({ map, roughness: 0.94, side: T.DoubleSide, envMapIntensity: 1.1 });
  const plain = (color, roughness = 0.9, metalness = 0) => new T.MeshStandardMaterial({ color, roughness, metalness });
  const glass = () => new T.MeshPhysicalMaterial({ color: "#000", roughness: 0.06, transparent: true, opacity: 0.05, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.1 });

  // A phone lying on the desk; `cover` fills its glass with a picture or a film.
  const phone = (w, h) => {
    const g = new T.Group(), d = 15, b = 5;
    const rim = new T.Mesh(face(w - 3, h - 3, 19), plain("#060708", 0.25));
    rim.position.z = d + 0.1;
    const iw = w - b * 2, ih = h - b * 2;
    const lit = new T.Mesh(face(iw, ih, 16), new T.MeshBasicMaterial({ color: "#111", toneMapped: false }));
    lit.position.z = d + 0.3;
    const cover = (t) => {
      const { image: i } = t, wide = iw / ih / ((i.videoWidth || i.width) / (i.videoHeight || i.height));
      t.repeat.set(Math.min(1, wide), Math.min(1, 1 / wide));
      t.offset.set((1 - t.repeat.x) / 2, (1 - t.repeat.y) / 2);
      lit.material.map = t;
      lit.material.color.set("#fff");
      lit.material.needsUpdate = true;
      g.userData.film.shown = t;
      ask();
    };
    const pane = new T.Mesh(face(w - 3, h - 3, 19), glass());
    pane.position.z = d + 0.6;
    g.add(mesh(slab(w, h, d, 21, 4), plain("#23262a", 0.3, 0.85)), rim, lit, pane);
    g.userData.film = { cover, inset: [iw, ih] };
    return g;
  };
  const make = {
    photo(w, h) {
      const g = new T.Group(), b = w * 0.05;
      const bend = (lift) => (x, y) => lift + (x + 0.5) ** 2 * 5 + (0.5 - y) ** 3 * 5;
      const map = textureOf(photo);
      map.generateMipmaps = false;
      map.minFilter = T.LinearFilter;
      g.add(mesh(sheet(w, h, bend(1.2)), plain("#fdfdfb", 0.5)));
      g.add(mesh(sheet(w - b * 2, h - b * 2, bend(1.7)), new T.MeshStandardMaterial({ map, roughness: 0.9, envMapIntensity: 0 }), false)); // no sheen: it would grey the face
      g.userData.photo = map;
      return g;
    },
    lease(w, h) {
      const g = new T.Group(), under = plain("#f1efe8");
      for (const [turn, x, y, z] of [[-0.022, 5, -4, 0.8], [0.03, -4, 2, 1.8]]) {
        const s = mesh(sheet(w, h, (a, b) => z + Math.max(0, a * 0.7 - b - 0.62) * 26, 20, 28), under);
        s.rotation.z = turn;
        s.position.set(x, y, 0);
        g.add(s);
      }
      const page = marked(w, h, lease);
      g.add(mesh(sheet(w, h, (x, y) => 3.4 + Math.max(0, x * 0.9 - y - 0.52) ** 1.7 * 26 + Math.sin(x * 5 + y * 3) * 0.7), paperOf(page)));
      const staple = mesh(slab(w * 0.075, 1.8, 1.8, 0.9, 0.6), plain("#8f949a", 0.6, 0.2));
      staple.position.set(-w * 0.41, h * 0.455, 3.8);
      staple.rotation.z = 0.7;
      g.add(staple);
      g.userData.page = page;
      return g;
    },
    // A reading glass, its lens centred on the group. What it shows is worked out in the shader from the sheet below.
    loupe(w) {
      const g = new T.Group(), r = w / 2, rim = r * 0.075;
      const chrome = plain("#e6e9ec", 0.16, 1), red = new T.MeshPhysicalMaterial({ color: "#d3271b", roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 });
      const ring = mesh(new T.TorusGeometry(r + rim * 0.4, rim, 24, 96), chrome);
      ring.scale.z = 1.5;
      const lens = new T.Mesh(new T.CircleGeometry(r, 96), new T.ShaderMaterial({
        uniforms: {
          r: { value: r },
          page: { value: null }, at: { value: new T.Vector2() }, turn: { value: 0 }, size: { value: new T.Vector2(1, 1) },
          app: { value: null }, appAt: { value: new T.Vector2(1e4, 0) }, appTurn: { value: 0 }, appSize: { value: new T.Vector2(1, 1) }, appGlass: { value: new T.Vector2(1, 1) },
        },
        vertexShader: "varying vec2 q;void main(){q=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
        // Thick glass: nearly even in the middle, bending hard toward the rim, blue more than red.
        fragmentShader: `uniform sampler2D page;uniform vec2 at;uniform vec2 size;uniform float turn;
          uniform sampler2D app;uniform vec2 appAt;uniform vec2 appSize;uniform vec2 appGlass;uniform float appTurn;uniform float r;varying vec2 q;
          vec2 on(vec2 p,float a){return vec2(p.x*cos(a)+p.y*sin(a),p.y*cos(a)-p.x*sin(a));}
          float within(vec2 v){vec2 e=smoothstep(vec2(0.),fwidth(v)*1.5,v)*smoothstep(vec2(0.),fwidth(v)*1.5,1.-v);return e.x*e.y;}
          vec3 look(float bend){float d=dot(q,q);vec2 p=q*r*(.5+bend*d*d*d);
            vec2 v=on(at+p,turn)/size+.5,f=on(appAt+p,appTurn),s=f/appGlass+.5;
            vec3 c=mix(vec3(.012,.108,.072),texture2D(page,v).rgb,within(v));
            c=mix(c,vec3(.012,.013,.015),within(f/appSize+.5));
            return mix(c,texture2D(app,s).rgb,within(s));}
          void main(){float d=length(q);vec3 c=vec3(look(.3).r,look(.34).g,look(.38).b);
            c*=1.-.34*smoothstep(.8,1.,d);
            c+=vec3(1.,.97,.9)*.5*pow(smoothstep(.72,1.,d),2.)*pow(max(dot(q/max(d,.001),vec2(-.79,.61)),0.),6.);
            c+=vec3(1.,.98,.94)*.2*smoothstep(.86,.98,d)*pow(max(dot(q/max(d,.001),vec2(.79,-.61)),0.),9.);
            gl_FragColor=vec4(c,1.);
            #include <colorspace_fragment>
          }`,
      }));
      lens.position.z = 1;
      const dome = new T.Mesh(new T.SphereGeometry(r * 2.4, 64, 24, 0, Math.PI * 2, 0, Math.asin(1 / 2.4)), glass());
      dome.rotation.x = Math.PI / 2;
      dome.position.z = 2 - r * 2.4 * Math.cos(Math.asin(1 / 2.4));
      g.add(ring, lens, dome);
      const long = w * 0.74, wide = r * 0.17;
      const handle = new T.Group();
      const turned = (points, material) => {
        const m = mesh(new T.LatheGeometry(points.map(([x, y]) => new T.Vector2(x * wide, y * long)), 40), material);
        m.rotation.z = -Math.PI / 2;
        handle.add(m);
      };
      turned([[0.62, -0.02], [0.62, 0.1], [0.8, 0.12], [0.8, 0.17]], chrome);
      turned([[0.8, 0.17], [0.94, 0.19], [1, 0.3], [0.94, 0.55], [1.02, 0.86], [0.9, 0.97], [0.5, 1], [0, 1.003]], red);
      handle.position.x = r + rim;
      g.add(handle);
      g.userData.rest = 23; // on top of the phone
      g.userData.lens = lens;
      return g;
    },
    // A portable display on its stand, leaning back just enough that its picture keeps its true proportions.
    screen(w, h) {
      const g = new T.Group(), b = 13, d = 11;
      const front = (material, inset, r, z) => {
        const m = new T.Mesh(face(w + inset, h + inset, r), material);
        m.position.z = d + z;
        return m;
      };
      const lit = front(display(), 0, 5, 0.25);
      const body = new T.Group();
      body.add(mesh(slab(w + b * 2, h + b * 2, d, 15, 2.6), plain("#4a4f55", 0.34, 0.8)), front(plain("#08090a", 0.3), b * 2 - 6, 12, 0.1), lit, front(glass(), b * 2 - 6, 12, 0.6));
      // It lies on the desk with its far edge a little up, so its picture faces the reader and its sides stay straight.
      body.position.y = h / 2 + b;
      const tilt = new T.Group();
      tilt.add(body);
      tilt.rotation.x = 0.12;
      tilt.position.set(0, -h / 2 - b, 1);
      g.add(tilt);
      g.userData.lit = { mesh: lit, w, h };
      return g;
    },
    // The clause checker on a phone, as the running service shows it: four clauses put in, four found risky.
    app(w, h) {
      const g = phone(w, h);
      picture("assets/desk/app-screen.webp").then(g.userData.film.cover);
      return g;
    },
    // The phone plays the hook film itself. The captions the service wrote for it are part of the film.
    reel(w, h) {
      const g = phone(w, h), { film: shows } = g.userData;
      picture("assets/desk/hook.webp").then((t) => {
        if (!shows.shown) shows.cover(t);
      });
      return g;
    },
    // Four cuts taken out of that film, printed on one strip.
    strip(w, h) {
      const g = new T.Group(), b = w * 0.075;
      const paper = mesh(sheet(w, h, (x, y) => 0.8 + (0.5 - y) ** 3 * 9 + (x + 0.5) ** 2 * 2), new T.MeshStandardMaterial({ color: "#fdfdfb", roughness: 0.4, envMapIntensity: 0.8 }));
      g.add(paper);
      picture("assets/desk/cuts.webp").then((t) => {
        paper.material.map = print(w, h, (c) => {
          const each = (h - b * 5) / 4;
          c.fillStyle = "#fdfdfb";
          c.fillRect(0, 0, w, h);
          for (let i = 0; i < 4; i += 1) {
            const from = t.image.height / 4, tall = Math.min(from, (t.image.width * each) / (w - b * 2));
            c.drawImage(t.image, 0, i * from + (from - tall) / 2, t.image.width, tall, b, b + i * (each + b), w - b * 2, each);
          }
        });
        paper.material.needsUpdate = true;
        moved();
      });
      return g;
    },
    // Four corners of masking tape: a place kept free.
    tape(w, h) {
      const g = new T.Group(), t = 21, long = Math.min(w, h) * 0.26 + t;
      const paper = new T.MeshStandardMaterial({ color: "#f0dfae", roughness: 0.9, transparent: true, opacity: 0.94 });
      const strip = (x, y, turn, z) => {
        const s = new T.Shape(), n = 7;
        const torn = (i, k) => (i % 2 ? 1.8 : -0.8) * Math.sin(i * 2.3 + k);
        s.moveTo(-long / 2, -t / 2);
        s.lineTo(long / 2, -t / 2);
        for (let i = 1; i <= n; i += 1) s.lineTo(long / 2 + torn(i, x), -t / 2 + (t * i) / n);
        s.lineTo(-long / 2, t / 2);
        for (let i = 1; i <= n; i += 1) s.lineTo(-long / 2 + torn(i, y), t / 2 - (t * i) / n);
        const m = mesh(new T.ExtrudeGeometry(s, { depth: 0.7, bevelEnabled: false }), paper);
        m.position.set(x, y, z);
        m.rotation.z = turn;
        g.add(m);
      };
      for (const sx of [-1, 1])
        for (const sy of [-1, 1]) {
          strip(sx * (w / 2 - long / 2 + t / 2), (sy * h) / 2, 0.012 * sx * sy, 0.2);
          strip((sx * w) / 2, sy * (h / 2 - long / 2 + t / 2), Math.PI / 2 - 0.014 * sx, 1);
        }
      return g;
    },
    // A clear ruler: one tick a month, taller in January. Which months it covers comes from the page.
    ruler(w, h, el) {
      const g = new T.Group();
      const from = Number(el.dataset.from), months = Number(el.dataset.months), pad = Number(getComputedStyle(el).getPropertyValue("--inset")), step = (w - pad - 10) / months;
      const marks = print(w, h, (c) => {
        c.fillStyle = "#fffef4";
        c.font = `700 ${h * 0.19}px ${FONT}`;
        c.textBaseline = "top";
        for (let m = 0; m <= months; m += 1) {
          const x = pad + m * step, january = (from + m) % 12 === 0;
          c.fillRect(x - (january ? 0.9 : 0.5), 0, january ? 1.8 : 1, h * (january ? 0.32 : (from + m) % 6 === 0 ? 0.2 : 0.12));
          if (january && m < months - 2) c.fillText(String((from + m) / 12), x + h * 0.07, h * 0.13);
        }
      });
      const scale = new T.Mesh(face(w, h, 6), new T.MeshBasicMaterial({ map: marks, transparent: true, toneMapped: false }));
      scale.position.z = 9.4;
      scale.renderOrder = 3;
      const body = mesh(slab(w, h, 9, 7, 2), new T.MeshPhysicalMaterial({ color: "#e9fbff", roughness: 0.08, transparent: true, opacity: 0.12, clearcoat: 1, clearcoatRoughness: 0.04, envMapIntensity: 1.2 }), false);
      g.add(scale, body);
      // Light caught along the two edges that face the sun.
      const shine = new T.MeshBasicMaterial({ color: "#ffffff", transparent: true, opacity: 0.5, toneMapped: false });
      for (const [ew, eh, x, y] of [[w - 12, 1.4, 0, h / 2 - 1.4], [1.4, h - 12, -w / 2 + 1.4, 0]]) {
        const e = new T.Mesh(new T.PlaneGeometry(ew, eh), shine);
        e.position.set(x, y, 9.3);
        g.add(e);
      }
      // Clear plastic barely darkens the desk, but its edges do.
      const edge = plain("#ffffff");
      edge.colorWrite = false;
      edge.depthWrite = false;
      for (const [ew, eh, x, y] of [[w, 2.4, 0, h / 2 - 1.2], [w, 2.4, 0, -h / 2 + 1.2], [2.4, h, w / 2 - 1.2, 0], [2.4, h, -w / 2 + 1.2, 0]]) {
        const e = mesh(new T.BoxGeometry(ew, eh, 9), edge, true, false);
        e.position.set(x, y, 4.5);
        g.add(e);
      }
      return g;
    },
  };

  // ---- where things are, and where they are going ----
  const things = new Map(); // element -> { kind, body, home, turn, lift, goal, ... }
  const at = { x: 0, y: 0 }, aim = { x: 0, y: 0 }, speed = { x: 0, y: 0 };
  let picked = ""; // the picture the display was asked for, also while there is no display yet
  let W = 1, H = 1, U = 1, ratio = 1, coarse = 1, sized = "";
  let away = 0; // 0: everything in its place, 1: everything slid off the mat
  let slide = null;
  let reading = null; // the glass going over the clauses, marking them as it passes
  let film = null; // the hook film, once it has been started
  let fade = null;
  let running = 0, last = 0, stale = true, baked = false;
  const slow = [];
  const find = (kind) => [...things.values()].find((thing) => thing.kind === kind);
  const ask = () => {
    if (!running && !lost) running = requestAnimationFrame(frame);
  };
  const moved = () => {
    stale = true;
    ask();
  };

  const look = () => {
    const ex = at.x * 280, ey = -LEAN * EYE + at.y * -300, n = EYE * 0.3, k = n / EYE;
    eye.position.set(ex, ey, EYE);
    eye.projectionMatrix.makePerspective((-W / 2 - ex) * k, (W / 2 - ex) * k, (H / 2 - ey) * k, (-H / 2 - ey) * k, n, EYE + 60, eye.coordinateSystem);
    eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
  };
  const size = () => {
    const { width, height } = area.getBoundingClientRect();
    if (!width) return false;
    U = unit();
    W = width / U;
    H = height / U;
    // At most about four million pixels, fewer on a computer that turned out slow.
    const fine = Math.min(devicePixelRatio || 1, 2, Math.sqrt(4.4e6 / (width * height))) * coarse;
    const want = [width, height, fine].join();
    if (want !== sized) {
      sized = want;
      ratio = fine;
      renderer.setPixelRatio(ratio);
      renderer.setSize(width, height, false);
      kept.setSize(Math.round(width * ratio), Math.round(height * ratio));
    }
    ground.scale.set(W, H, 1);
    mat.scale.set(W, H, 1);
    Object.assign(above, { left: -W / 2, right: W / 2, top: H / 2, bottom: -H / 2, near: 1, far: 200 });
    above.position.z = 100;
    above.updateProjectionMatrix();
    const reach = Math.hypot(W, H) * 0.56, cam = sun.shadow.camera;
    Object.assign(cam, { left: -reach, bottom: -reach, right: reach, top: reach, near: 1, far: RANGE });
    cam.updateProjectionMatrix();
    sun.position.copy(SUN).multiplyScalar(RANGE * 0.5);
    sun.shadow.radius = (RANGE * SOFT) / (reach * 2);
    return true;
  };
  const place = () => {
    // Nothing is laid out while the page is being printed; what stands on the desk stays as it was.
    if (!size()) return;
    const seen = new Set(), from = area.getBoundingClientRect();
    for (const el of elements()) {
      // How big a thing is comes from the stylesheet and never from the window, so a resize moves things and rebuilds none.
      const box = el.getBoundingClientRect(), [w, h] = ["--w", "--h"].map((name) => Number(getComputedStyle(el).getPropertyValue(name)));
      if (!box.width) continue;
      seen.add(el);
      const kind = el.dataset.thing;
      let thing = things.get(el);
      if (!thing || thing.w !== w || thing.h !== h) {
        const old = thing;
        if (old) drop(old);
        thing = { kind, w, h, body: make[kind](w, h, el), lift: 0, goal: 0, off: { x: 0, y: 0 }, over: { x: 0, y: 0 }, pace: { x: 0, y: 0 } };
        thing.turn = (-(Number(el.dataset.turn) || 0) * Math.PI) / 180;
        scene.add(thing.body);
        things.set(el, thing);
        if (kind === "screen" && picked) show(picked, true);
      }
      thing.home = new T.Vector3((box.left - from.left + box.width / 2) / U - W / 2, H / 2 - (box.top - from.top + box.height / 2) / U, thing.body.userData.rest || 0);
    }
    for (const [el, thing] of things)
      if (!seen.has(el)) {
        drop(thing);
        things.delete(el);
      }
    moved();
  };
  const drop = (thing) => {
    scene.remove(thing.body);
    thing.body.traverse((o) => {
      if (!o.isMesh) return;
      o.geometry.dispose();
      if (o.material.map && !o.material.map.source.data?.src) o.material.map.dispose();
      o.material.dispose();
    });
  };

  const Z = new T.Vector3(0, 0, 1);
  const pose = () => {
    let i = 0;
    for (const thing of things.values()) {
      const { body, home, turn, lift, kind, w, h } = thing;
      body.position.copy(home);
      body.quaternion.setFromAxisAngle(Z, turn);
      body.position.z += lift * rise(kind);
      if (lift > 0.001) {
        // A picked-up thing turns a little toward the pointer.
        const much = (lift * rise(kind)) / 34; // what is lifted less leans less, or its far edge goes into the mat
        const lean = new T.Quaternion().setFromEuler(new T.Euler(at.y * 0.12 * much, at.x * 0.16 * much, 0));
        body.quaternion.premultiply(lean);
      }
      if (away > 0) {
        const far = Math.hypot(home.x, home.y) || 1, go = ease(Math.min(1, away * (1.15 - 0.15 * Math.min(1, far / (W / 2)))));
        const reach = Math.hypot(W, H) * 0.95;
        body.position.x += (home.x / far) * reach * go;
        body.position.y += (home.y / far) * reach * go;
        body.rotateZ((home.x > 0 ? -0.22 : 0.22) * go);
      }
      if (kind === "loupe") {
        const page = find("lease");
        body.position.x += thing.off.x;
        body.position.y += thing.off.y;
        if (page) {
          // Read off both where they are now: all are on the move while the desk is cleared and laid again.
          // What shows in the glass is what lies behind it on the line from the eye, `top` being how high that thing's face is.
          const behind = (one, top, to) => {
            const { x, y, z } = body.position, k = (eye.position.z - one.position.z - top) / (eye.position.z - z);
            to.set(eye.position.x + (x - eye.position.x) * k - one.position.x, eye.position.y + (y - eye.position.y) * k - one.position.y);
          };
          const { uniforms: u } = body.userData.lens.material, app = find("app");
          u.page.value = page.body.userData.page;
          behind(page.body, 4, u.at.value);
          u.turn.value = page.body.rotation.z;
          u.size.value.set(page.w, page.h);
          if (app && app.body.userData.film.shown) {
            u.app.value = app.body.userData.film.shown;
            behind(app.body, 15, u.appAt.value);
            u.appTurn.value = app.body.rotation.z;
            u.appSize.value.set(app.w, app.h);
            u.appGlass.value.set(...app.body.userData.film.inset);
          }
          body.userData.lens.rotation.z = -body.rotation.z;
        }
      }
      const thick = THICK[kind];
      if (thick && i < 12) {
        shade.uBox.value[i].set(body.position.x, body.position.y, w / 2 - 2, h / 2 - 2);
        shade.uLie.value[i].set(Math.cos(body.rotation.z), Math.sin(body.rotation.z), thick + lift * rise(kind), 0.5);
        i += 1;
      }
    }
    for (; i < 12; i += 1) shade.uLie.value[i].w = 0;
  };

  // Every movement starts in the first frame that shows it, on that frame's own clock. A slow computer runs a frame later
  // than the time the frame carries, so a start read off another clock would lie ahead of it.
  const step = (now) => {
    for (const one of [slide, reading, fade]) if (one) one.start ??= now;
    if (slide) {
      const t = Math.min(1, (now - slide.start) / slide.ms);
      // Leaving gathers speed; coming back is already under way in the first frame.
      away = slide.from + (slide.to - slide.from) * (slide.to ? t : 1 - (1 - t) ** 2);
      stale = true;
      if (t === 1) {
        const { done } = slide;
        slide = null;
        if (done) done();
      }
    }
    if (reading) {
      const { app, glass } = reading, t = Math.min(1, (now - reading.start) / reading.ms), RETURN = 0.86;
      if (t < RETURN) {
        const far = (t / RETURN) * (FOUND.length - 1), n = Math.min(FOUND.length - 2, Math.floor(far)), k = ease(far - n);
        const [x, y] = [0, 1].map((i) => FOUND[n][i] + (FOUND[n + 1][i] - FOUND[n][i]) * k), [iw, ih] = app.body.userData.film.inset;
        const spot = app.body.localToWorld(new T.Vector3((x - 0.5) * iw, (0.5 - y) * ih, 0));
        glass.over.x = spot.x - glass.home.x;
        glass.over.y = spot.y - glass.home.y;
      } else glass.over.x = glass.over.y = 0;
      stale = true;
      if (t === 1) reading = null;
    }
    if (fade) {
      const t = Math.min(1, (now - fade.start) / 220);
      fade.uniforms.t.value = t;
      if (t === 1) fade = null;
    }
    return Boolean(slide || reading || fade);
  };

  const frame = (now) => {
    running = 0;
    if (lost) return;
    const gap = now - last, dt = Math.min(0.04, gap / 1000 || 0.016);
    last = now;
    let busy = step(now);
    for (const k of ["x", "y"]) {
      speed[k] = (speed[k] + (aim[k] - at[k]) * 46 * dt) * Math.exp(-11 * dt);
      at[k] += speed[k] * dt;
      if (Math.abs(aim[k] - at[k]) > 0.0006 || Math.abs(speed[k]) > 0.002) busy = true;
      else at[k] = aim[k];
    }
    for (const thing of things.values()) {
      if (Math.abs(thing.goal - thing.lift) > 0.002) {
        thing.lift += (thing.goal - thing.lift) * (1 - Math.exp(-13 * dt));
        busy = stale = true;
      } else thing.lift = thing.goal;
      if (thing.lift > 0) stale = true;
    }
    const lens = find("loupe");
    if (lens)
      for (const k of ["x", "y"]) {
        lens.pace[k] = (lens.pace[k] + (lens.over[k] - lens.off[k]) * 90 * dt) * Math.exp(-15 * dt);
        lens.off[k] += lens.pace[k] * dt;
        if (Math.abs(lens.over[k] - lens.off[k]) > 0.1 || Math.abs(lens.pace[k]) > 1) busy = stale = true;
      }
    look();
    if (stale) {
      pose();
      renderer.shadowMap.needsUpdate = true;
      ground.visible = true;
      mat.visible = false;
      baked = false;
    } else if (!baked) {
      // Nothing on the desk moved: work its shade out once more and keep it.
      renderer.setRenderTarget(kept);
      renderer.clear();
      renderer.render(scene, above);
      renderer.setRenderTarget(null);
      ground.visible = false;
      mat.visible = true;
      baked = true;
    }
    renderer.render(scene, eye);
    const settle = stale;
    stale = false;
    if (busy || settle) ask();
    // A computer that cannot keep up gets fewer pixels, not a slower desk.
    if (busy && gap < 200) slow.push(gap);
    if (slow.length === 24) {
      const middle = slow.sort((a, b) => a - b)[12];
      slow.length = 0;
      if (middle > 26 && coarse > 0.45 && !still) {
        coarse *= 0.75;
        size();
        moved();
      }
    }
  };

  // What the display shows. Pictures fill the glass from the top; `cut` is how much of the height is seen.
  const cutOf = (thing, map) => Math.min(1, map.image.width / map.image.height / (thing.w / thing.h));
  const show = (src, now = false) => {
    picked = src;
    const thing = find("screen");
    if (!thing) return Promise.resolve();
    thing.src = src;
    return picture(src).then((map) => {
      if (thing.src !== src) return;
      const { uniforms } = thing.body.userData.lit.mesh.material, cut = cutOf(thing, map);
      if (uniforms.b.value === map) return;
      const fit = new T.Vector2(1, cut);
      uniforms.a.value = uniforms.b.value || map;
      uniforms.fa.value.copy(uniforms.b.value ? uniforms.fb.value : fit);
      uniforms.b.value = map;
      uniforms.fb.value.copy(fit);
      uniforms.t.value = 1;
      thing.cut = cut;
      if (!now) {
        uniforms.t.value = 0;
        fade = { uniforms };
      }
      ask();
    });
  };

  place();
  look();
  return {
    canvas, place, show, find,
    get lost() {
      return lost;
    },
    ready: () => Promise.all(["assets/desk/app-screen.webp", "assets/desk/hook.webp", "assets/desk/cuts.webp"].map(picture)),
    aim(x, y) {
      aim.x = Math.max(-1, Math.min(1, x));
      aim.y = Math.max(-1, Math.min(1, y));
      ask();
    },
    lift(el, up) {
      const thing = things.get(el);
      if (!thing) return;
      thing.goal = up ? 1 : 0;
      ask();
    },
    // The glass goes down the four findings once.
    read(ms = 3000) {
      const app = find("app"), glass = find("loupe");
      if (!app || !glass || reading) return;
      reading = { app, glass, ms };
      moved();
    },
    // The glass follows the pointer over the contract and the phone, and goes back to its place when the pointer leaves.
    peer(left, top) {
      const under = [find("lease"), find("app")], glass = find("loupe");
      if (!under.every(Boolean) || !glass || reading) return;
      const inside = left !== undefined, box = area.getBoundingClientRect();
      // The glass stands above the mat and is seen at a slant: put it where it covers the pointer, not straight over it.
      const near = 1 - (glass.body.userData.rest + glass.goal * rise("loupe")) / eye.position.z;
      const below = (v, k) => eye.position[k] + (v - eye.position[k]) * near;
      const hold = (v, k, side) => Math.max(Math.min(...under.map((one) => one.home[k] - one[side] * 0.42)), Math.min(Math.max(...under.map((one) => one.home[k] + one[side] * 0.42)), v));
      glass.over.x = inside ? hold(below((left - box.left) / U - W / 2, "x"), "x", "w") - glass.home.x : 0;
      glass.over.y = inside ? hold(below(H / 2 - (top - box.top) / U, "y"), "y", "h") - glass.home.y : 0;
      moved();
    },
    // The hook film runs, silent, for as long as the desk is in view. A browser that cannot play it keeps the still.
    play(on) {
      if (!on) return film && film.video.pause();
      if (film) return void film.video.play().catch(() => {});
      const video = document.createElement("video");
      Object.assign(video, { muted: true, playsInline: true, loop: true, preload: "auto" });
      for (const [type, src] of [["video/webm", "assets/desk/hook.webm"], ["video/mp4", "assets/desk/hook.mp4"]]) {
        const source = document.createElement("source");
        Object.assign(source, { type, src });
        video.append(source);
      }
      film = { video, map: null };
      const next = () => {
        if (!film.map) {
          film.map = new T.VideoTexture(video);
          film.map.colorSpace = T.SRGBColorSpace;
        }
        const phone = find("reel");
        if (phone) {
          const { film: screen } = phone.body.userData;
          if (screen.shown !== film.map) screen.cover(film.map);
          ask();
        }
        if (video.requestVideoFrameCallback) video.requestVideoFrameCallback(next);
        else setTimeout(next, 40);
      };
      video.addEventListener("playing", next, { once: true });
      video.play().catch(() => {});
    },
    // The four corners of the lit glass on the page, and how much of the picture's height it shows.
    corners() {
      const thing = find("screen");
      if (!thing) return null;
      const { mesh: lit, w, h } = thing.body.userData.lit;
      // Where the display stands when everything is in its place, wherever things are sliding right now.
      const now = away;
      away = 0;
      look();
      pose();
      scene.updateMatrixWorld();
      away = now;
      stale = true;
      const box = canvas.getBoundingClientRect();
      return {
        cut: thing.cut || 1,
        points: [[-w / 2, h / 2], [w / 2, h / 2], [w / 2, -h / 2], [-w / 2, -h / 2]].map(([x, y]) => {
          const p = lit.localToWorld(new T.Vector3(x, y, 0)).project(eye);
          return [box.left + (p.x * 0.5 + 0.5) * box.width, box.top + (0.5 - p.y * 0.5) * box.height];
        }),
      };
    },
    light(on) {
      const thing = find("screen");
      if (thing) thing.body.userData.lit.mesh.visible = on;
      ask();
    },
    sweep(out, ms, done) {
      slide = { from: away, to: out ? 1 : 0, ms, done };
      if (!ms) away = slide.to;
      moved();
    },
    // Things alone with their shade, as one picture: tools/portfolio/print-desk.mjs keeps these for computers without WebGL.
    shot(els, pad) {
      const alone = els.map((el) => things.get(el)), c = document.createElement("canvas");
      cancelAnimationFrame(running);
      for (const thing of things.values()) thing.body.visible = alone.includes(thing);
      look();
      pose();
      let i = 0;
      for (const thing of things.values()) if (THICK[thing.kind]) shade.uLie.value[i++].w = alone.includes(thing) ? 0.5 : 0;
      renderer.shadowMap.needsUpdate = true;
      ground.visible = true;
      mat.visible = false;
      renderer.render(scene, eye);
      const box = els[0].getBoundingClientRect();
      c.width = (box.width + pad * 2) * ratio;
      c.height = (box.height + pad * 2) * ratio;
      c.getContext("2d").drawImage(canvas, -(box.left - pad) * ratio, -(box.top - pad) * ratio);
      for (const thing of things.values()) thing.body.visible = true;
      moved();
      return c.toDataURL("image/webp", 0.86);
    },
    repaint() {
      for (const thing of things.values()) if (thing.body.userData.photo) thing.body.userData.photo.needsUpdate = true;
      ask();
    },
  };
};
