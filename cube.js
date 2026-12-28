"use strict";

const SIZE = 6;
const OFFSET = (SIZE - 1) / 2;
const TURN = Math.PI / 2;
const AXES = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const FACES = {
  F: { axis: 2, sign: 1, color: [0.19, 0.82, 0.63] },
  R: { axis: 0, sign: 1, color: [1.00, 0.56, 0.30] },
  U: { axis: 1, sign: 1, color: [0.96, 0.86, 0.39] },
  B: { axis: 2, sign: -1, color: [0.29, 0.54, 0.96] },
  L: { axis: 0, sign: -1, color: [0.93, 0.31, 0.39] },
  D: { axis: 1, sign: -1, color: [0.97, 0.95, 0.89] },
};

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const add = (a, b) => a.map((value, i) => value + b[i]);
const multiply = (a, scale) => a.map(value => value * scale);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
}

function unit(a) {
  return multiply(a, 1 / Math.hypot(...a));
}

function rotate(vector, axis, angle) {
  const h = (axis + 1) % 3;
  const v = (axis + 2) % 3;
  const next = [...vector];
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  next[h] = vector[h] * c - vector[v] * s;
  next[v] = vector[h] * s + vector[v] * c;
  return next;
}

function makePieces() {
  const pieces = [];
  for (let x = 0; x < SIZE; x++) {
    for (let y = 0; y < SIZE; y++) {
      for (let z = 0; z < SIZE; z++) {
        const center = [x - OFFSET, y - OFFSET, z - OFFSET];
        const stickers = Object.entries(FACES)
          .filter(([, face]) => center[face.axis] === face.sign * OFFSET)
          .map(([faceName, face]) => ({
            faceName,
            color: face.color,
            basis: [
              multiply(AXES[(face.axis + 1) % 3], face.sign),
              AXES[(face.axis + 2) % 3],
              multiply(AXES[face.axis], face.sign),
            ],
          }));
        pieces.push({ center, stickers });
      }
    }
  }
  return pieces;
}

function turnPieces(pieces, move) {
  const angle = move.step * TURN;
  const snap = value => Math.round(value * 2) / 2;
  for (const piece of pieces) {
    if (piece.center[move.axis] !== move.depth) continue;
    piece.center = rotate(piece.center, move.axis, angle).map(snap);
    for (const sticker of piece.stickers) {
      sticker.basis = sticker.basis.map(vector => rotate(vector, move.axis, angle).map(snap));
    }
  }
}

function isSolved(pieces) {
  const seen = new Map();
  for (const piece of pieces) {
    for (const { faceName, basis: [, , normal] } of piece.stickers) {
      const face = normal.join(",");
      if (seen.has(face) && seen.get(face) !== faceName) return false;
      seen.set(face, faceName);
    }
  }
  return seen.size === 6;
}

// A rounded box made of flat centers, rounded edges, and rounded corners.
function roundedBox(half, radius) {
  const data = [];
  const interior = half.map((extent, i) => extent - radius[i]);
  const stops = [-1, -.707, -.36, 0, 0, .36, .707, 1];
  for (let axis = 0; axis < 3; axis++) {
    const h = (axis + 1) % 3;
    const v = (axis + 2) % 3;
    for (const sign of [-1, 1]) {
      const points = stops.map((a, row) => stops.map((b, column) => {
        const core = [0, 0, 0];
        const delta = [0, 0, 0];
        core[axis] = sign * interior[axis];
        core[h] = (column < 4 ? -1 : 1) * interior[h] * sign;
        core[v] = (row < 4 ? -1 : 1) * interior[v];
        delta[axis] = sign;
        delta[h] = b * sign;
        delta[v] = a;
        const round = unit(delta);
        const position = core.map((value, i) => value + radius[i] * round[i]);
        const normal = unit(round.map((value, i) => value / radius[i]));
        return [...position, ...normal];
      }));
      for (let row = 0; row < stops.length - 1; row++) {
        for (let column = 0; column < stops.length - 1; column++) {
          const a = points[row][column];
          const b = points[row][column + 1];
          const c = points[row + 1][column + 1];
          const d = points[row + 1][column];
          data.push(...a, ...b, ...c, ...a, ...c, ...d);
        }
      }
    }
  }
  return new Float32Array(data);
}

const VERTEX_SHADER = `#version 300 es
  layout (location=0) in vec3 aPosition;
  layout (location=1) in vec3 aNormal;
  layout (location=2) in vec3 iCenter;
  layout (location=3) in vec3 iRight;
  layout (location=4) in vec3 iUp;
  layout (location=5) in vec3 iNormal;
  layout (location=6) in vec3 iColor;
  uniform vec3 uRight, uUp, uEye;
  uniform vec2 uScale;
  uniform float uShift;
  uniform float uDistance;
  out vec3 vPosition, vNormal, vColor;
  void main() {
    mat3 basis = mat3(iRight, iUp, iNormal);
    vPosition = iCenter + basis * aPosition;
    vNormal = basis * aNormal;
    vColor = iColor;
    float depth = uDistance - dot(uEye, vPosition);
    gl_Position = vec4(dot(uRight, vPosition) * uScale.x,
      dot(uUp, vPosition) * uScale.y + depth * uShift, depth * 1.005 - .501, depth);
  }`;

const FRAGMENT_SHADER = `#version 300 es
  precision highp float;
  in vec3 vPosition, vNormal, vColor;
  uniform vec3 uEye;
  uniform float uDistance;
  out vec4 outColor;
  void main() {
    vec3 normal = normalize(vNormal);
    vec3 view = normalize(uEye * uDistance - vPosition);
    vec3 key = normalize(vec3(-.30, .84, 1.0));
    vec3 fill = normalize(vec3(.80, .36, -.50));
    float exposure = .66 + .37 * max(dot(normal, key), 0.) + .21 * max(dot(normal, fill), 0.);
    float gloss = .17 * pow(max(dot(normal, normalize(view + key)), 0.), 23.);
    float edge = .07 * pow(1. - max(dot(normal, view), 0.), 3.);
    float field = clamp(.99 + .013 * vPosition.y - .014 * vPosition.x, .87, 1.07);
    outColor = vec4(vColor * exposure * field + vec3(.92, .98, .95) * (gloss + edge), 1.);
  }`;

const camera = { yaw: .66, pitch: .47, distance: 18.8 };
const defaultCamera = { ...camera };
const scene = document.querySelector("#scene");
const canvas = document.querySelector("#cube");

function cameraFrame() {
  const { width, height } = scene.getBoundingClientRect();
  const { yaw, pitch, distance } = camera;
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const cosP = Math.cos(pitch);
  const sinP = Math.sin(pitch);
  return {
    width, height, distance,
    focal: Math.min(height * 1.47, width * 1.38),
    centerY: height * .462,
    right: [cosY, 0, -sinY],
    up: [-sinY * sinP, cosP, -cosY * sinP],
    eye: [sinY * cosP, sinP, cosY * cosP],
  };
}

function renderContext() {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: true });
  if (!gl) throw new Error("WebGL 2 unavailable");

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
    return shader;
  }

  const program = gl.createProgram();
  gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX_SHADER));
  gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT_SHADER));
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.enable(gl.DEPTH_TEST);
  gl.enable(gl.CULL_FACE);
  const uniforms = Object.fromEntries(["Right", "Up", "Eye", "Scale", "Shift", "Distance"].map(key => [key, gl.getUniformLocation(program, `u${key}`)]));

  function mesh(vertices, count) {
    const vao = gl.createVertexArray();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, vertices, gl.STATIC_DRAW);
    for (let i = 0; i < 2; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, 3, gl.FLOAT, false, 24, i * 12);
    }
    const instanceBuffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
    const instances = new Float32Array(count * 15);
    gl.bufferData(gl.ARRAY_BUFFER, instances.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < 5; i++) {
      gl.enableVertexAttribArray(2 + i);
      gl.vertexAttribPointer(2 + i, 3, gl.FLOAT, false, 60, i * 12);
      gl.vertexAttribDivisor(2 + i, 1);
    }
    return { vao, instanceBuffer, instances, count, vertices: vertices.length / 6 };
  }

  const body = mesh(roundedBox([.472, .472, .472], [.055, .055, .055]), SIZE ** 3);
  const tile = mesh(roundedBox([.429, .429, .021], [.066, .066, .019]), 6 * SIZE ** 2);

  function drawMesh({ vao, instanceBuffer, instances, count, vertices }) {
    gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, instances);
    gl.bindVertexArray(vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, vertices, count);
  }

  return function draw(pieces, preview) {
    const frame = cameraFrame();
    if (!frame.width || !frame.height) return;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 1.75);
    const width = Math.round(frame.width * pixelRatio);
    const height = Math.round(frame.height * pixelRatio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    gl.viewport(0, 0, width, height);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.uniform3fv(uniforms.Right, frame.right);
    gl.uniform3fv(uniforms.Up, frame.up);
    gl.uniform3fv(uniforms.Eye, frame.eye);
    gl.uniform2f(uniforms.Scale, 2 * frame.focal / frame.width, 2 * frame.focal / frame.height);
    gl.uniform1f(uniforms.Shift, 1 - 2 * frame.centerY / frame.height);
    gl.uniform1f(uniforms.Distance, frame.distance);

    let tileIndex = 0;
    pieces.forEach((piece, index) => {
      const moving = preview && piece.center[preview.axis] === preview.depth;
      const transform = vector => moving ? rotate(vector, preview.axis, preview.angle) : vector;
      const center = transform(piece.center);
      body.instances.set([...center, ...transform(AXES[0]), ...transform(AXES[1]), ...transform(AXES[2]), .080, .103, .107], index * 15);
      for (const sticker of piece.stickers) {
        const [right, up, normal] = sticker.basis.map(transform);
        const position = add(center, multiply(normal, .483));
        tile.instances.set([...position, ...right, ...up, ...normal, ...sticker.color], tileIndex++ * 15);
      }
    });
    drawMesh(body);
    drawMesh(tile);
  };
}

function pickTile(x, y, frame) {
  const origin = multiply(frame.eye, frame.distance);
  const horizontal = multiply(frame.right, (x - frame.width / 2) / frame.focal);
  const vertical = multiply(frame.up, (frame.centerY - y) / frame.focal);
  const ray = add(add(horizontal, vertical), multiply(frame.eye, -1));
  const edge = SIZE / 2;
  let hit;
  for (let axis = 0; axis < 3; axis++) {
    if (Math.abs(ray[axis]) < 1e-6) continue;
    const sign = Math.sign(origin[axis]);
    if (sign * ray[axis] >= 0) continue;
    const distance = (sign * edge - origin[axis]) / ray[axis];
    if (distance < 0 || (hit && distance >= hit.distance)) continue;
    const point = add(origin, multiply(ray, distance));
    if (point.some(value => Math.abs(value) > edge + 1e-5)) continue;
    const layer = point.map(value => clamp(Math.floor(value + edge), 0, SIZE - 1) - OFFSET);
    hit = { point, layer, axis, normal: multiply(AXES[axis], sign), distance };
  }
  return hit;
}

function project(point, frame) {
  const scale = frame.focal / (frame.distance - dot(frame.eye, point));
  return [frame.width / 2 + dot(frame.right, point) * scale, frame.centerY - dot(frame.up, point) * scale];
}

function chooseDragAxis(hit, frame, dx, dy) {
  const start = project(hit.point, frame);
  let best;
  for (let axis = 0; axis < 3; axis++) {
    if (axis === hit.axis) continue;
    const end = project(add(hit.point, cross(AXES[axis], hit.normal)), frame);
    const x = end[0] - start[0];
    const y = end[1] - start[1];
    const length = Math.hypot(x, y);
    if (length < 1) continue;
    const direction = [x / length, y / length];
    const score = Math.abs(dx * direction[0] + dy * direction[1]);
    if (!best || score > best.score) best = { axis, direction, score };
  }
  return best;
}

const get = id => document.getElementById(id);
const all = selector => [...document.querySelectorAll(selector)];
const buttons = { faces: all("[data-face]"), modes: all("[data-mode]"), layers: all("[data-layer]"), directions: all("[data-direction]") };
const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)");

let pieces = makePieces();
let history = [];
let elapsed = 0;
let startedAt = null;
let mode = "orbit";
let layer = 1;
let clockwise = true;
let solved = true;
let scrambled = false;
let queue = [];
let animation = null;
let gesture = null;
let preview = null;
let frameRequest = 0;
let draw;

function scheduleDraw() {
  if (!frameRequest) frameRequest = requestAnimationFrame(frame);
}

function frame(now) {
  frameRequest = 0;
  if (animation) {
    const { move, from, to, start, duration } = animation;
    const fraction = clamp((now - start) / duration, 0, 1);
    const eased = 1 - (1 - fraction) ** 3;
    preview = { ...move, angle: from + (to - from) * eased };
    if (fraction === 1) {
      finishTurn(animation.job);
      preview = null;
      animation = null;
      nextTurn(now);
    }
  }
  draw?.(pieces, preview);
  if (animation) scheduleDraw();
}

function updateTimer(now = performance.now()) {
  const seconds = Math.floor((elapsed + (startedAt === null ? 0 : now - startedAt)) / 1000);
  const time = [Math.floor(seconds / 60), seconds % 60].map(part => String(part).padStart(2, "0")).join(":");
  if (get("timer").textContent !== time) get("timer").textContent = time;
}

function syncControls() {
  const busy = Boolean(animation || queue.length);
  const mixing = animation?.job.kind === "scramble" || queue.some(job => job.kind === "scramble");
  const label = mixing ? "Scrambling" : solved ? "Solved" : scrambled && !history.length ? "Scrambled" : "In play";
  get("status").dataset.state = label === "Solved" ? "solved" : "active";
  get("status-text").textContent = label;
  get("move-count").textContent = history.length;
  get("undo").disabled = busy || !history.length;
  get("scramble").disabled = busy;
  buttons.faces.forEach(button => { button.disabled = busy; });
  updateTimer();
}

function finishTurn(job) {
  if (job.kind === "cancel") return;
  turnPieces(pieces, job.move);
  if (job.kind === "play") history.push(job.move);
  if (job.kind === "undo") history.pop();
  if (job.kind === "scramble" && queue.length) return;
  solved = isSolved(pieces);
  const now = performance.now();
  if (solved && startedAt !== null) {
    elapsed += now - startedAt;
    startedAt = null;
  } else if (!solved && startedAt === null && job.kind !== "scramble") {
    startedAt = now;
  }
}

function nextTurn(now = performance.now()) {
  if (animation) return;
  while (queue.length) {
    const job = queue.shift();
    if (reducedMotion.matches || job.duration === 0) {
      finishTurn(job);
      preview = null;
      continue;
    }
    animation = {
      job, move: job.move, from: job.angle ?? 0,
      to: job.kind === "cancel" ? 0 : job.move.step * TURN,
      start: now, duration: job.duration ?? 235,
    };
    break;
  }
  syncControls();
  scheduleDraw();
}

function hasTurnInProgress() {
  return Boolean(animation || queue.length || gesture?.type === "turn");
}

function playFace(name, cw) {
  if (hasTurnInProgress()) return;
  const { axis, sign } = FACES[name];
  const move = { axis, depth: sign * (OFFSET - layer + 1), step: (cw ? -1 : 1) * sign };
  queue.push({ move, kind: "play" });
  nextTurn();
}

function cancelGesture() {
  const id = gesture?.id;
  gesture = null;
  delete scene.dataset.dragging;
  if (id !== undefined && scene.hasPointerCapture(id)) scene.releasePointerCapture(id);
}

function resetPuzzle() {
  cancelGesture();
  pieces = makePieces();
  history = [];
  queue = [];
  animation = null;
  preview = null;
  solved = true;
  scrambled = false;
  elapsed = 0;
  startedAt = null;
  syncControls();
  scheduleDraw();
}

get("scramble").addEventListener("click", () => {
  if (hasTurnInProgress()) return;
  resetPuzzle();
  scrambled = true;
  let lastAxis = -1;
  for (let i = 0; i < 35; i++) {
    let axis = Math.floor(Math.random() * 3);
    if (axis === lastAxis) axis = (axis + 1 + Math.floor(Math.random() * 2)) % 3;
    lastAxis = axis;
    const move = { axis, depth: Math.floor(Math.random() * SIZE) - OFFSET, step: Math.random() < .5 ? -1 : 1 };
    queue.push({ move, kind: "scramble", duration: i < 27 ? 0 : 65 });
  }
  nextTurn();
});

get("undo").addEventListener("click", () => {
  if (hasTurnInProgress() || !history.length) return;
  const move = history.at(-1);
  queue.push({ move: { ...move, step: -move.step }, kind: "undo" });
  nextTurn();
});

get("reset").addEventListener("click", resetPuzzle);

function selectButton(group, selected) {
  for (const button of group) button.setAttribute("aria-pressed", button === selected);
}

for (const button of buttons.faces) button.addEventListener("click", () => playFace(button.dataset.face, clockwise));
for (const button of buttons.layers) button.addEventListener("click", () => {
  layer = Number(button.dataset.layer);
  selectButton(buttons.layers, button);
});
for (const button of buttons.directions) button.addEventListener("click", () => {
  clockwise = button.dataset.direction === "cw";
  selectButton(buttons.directions, button);
});
for (const button of buttons.modes) button.addEventListener("click", () => {
  mode = button.dataset.mode;
  scene.dataset.mode = mode;
  selectButton(buttons.modes, button);
  get("view-hint").textContent = mode === "orbit" ? "Drag to orbit · Scroll to zoom" : "Drag a tile to turn its slice";
});

function orbit(dx, dy) {
  camera.yaw = (camera.yaw - dx * .009) % (2 * Math.PI);
  camera.pitch = clamp(camera.pitch + dy * .009, -Math.PI / 2 + .02, Math.PI / 2 - .02);
  scheduleDraw();
}

function updateZoomButtons() {
  get("zoom-in").disabled = camera.distance <= 11;
  get("zoom-out").disabled = camera.distance >= 30;
}

function zoom(delta) {
  camera.distance = clamp(camera.distance + delta, 11, 30);
  updateZoomButtons();
  scheduleDraw();
}

get("zoom-out").addEventListener("click", () => zoom(2));
get("zoom-in").addEventListener("click", () => zoom(-2));
get("recenter").addEventListener("click", () => {
  Object.assign(camera, defaultCamera);
  updateZoomButtons();
  scheduleDraw();
});

scene.addEventListener("wheel", event => {
  if (event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  const distance = event.deltaY * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 300 : 1);
  zoom(clamp(distance * .026, -2, 2));
}, { passive: false });

scene.addEventListener("pointerdown", event => {
  if (event.button !== 0 || gesture || (mode === "turn" && hasTurnInProgress())) return;
  const frame = cameraFrame();
  const rect = scene.getBoundingClientRect();
  const hit = mode === "turn" ? pickTile(event.clientX - rect.left, event.clientY - rect.top, frame) : null;
  if (mode === "turn" && !hit) return;
  gesture = { id: event.pointerId, type: mode, x: event.clientX, y: event.clientY, hit, frame };
  scene.dataset.dragging = "";
  scene.setPointerCapture(event.pointerId);
});

window.addEventListener("pointermove", event => {
  if (gesture?.id !== event.pointerId) return;
  if (event.pointerType === "mouse" && !(event.buttons & 1)) {
    endDrag(event);
    return;
  }
  const dx = event.clientX - gesture.x;
  const dy = event.clientY - gesture.y;
  if (gesture.type === "orbit") {
    orbit(dx, dy);
    gesture.x = event.clientX;
    gesture.y = event.clientY;
    return;
  }
  if (!gesture.slice && Math.hypot(dx, dy) >= 9) gesture.slice = chooseDragAxis(gesture.hit, gesture.frame, dx, dy);
  if (gesture.slice) {
    const { axis, direction } = gesture.slice;
    const distance = dx * direction[0] + dy * direction[1];
    const angle = clamp(distance * .018, -TURN, TURN);
    preview = { axis, depth: gesture.hit.layer[axis], angle };
    scheduleDraw();
  }
});

function endDrag(event) {
  if (gesture?.id !== event.pointerId) return;
  const turn = gesture.type === "turn" ? preview : null;
  cancelGesture();
  if (!turn) return;
  const kind = event.type === "pointerup" && Math.abs(turn.angle) > .26 ? "play" : "cancel";
  queue.push({ move: { axis: turn.axis, depth: turn.depth, step: Math.sign(turn.angle) }, angle: turn.angle, kind });
  nextTurn();
}

window.addEventListener("pointerup", endDrag);
window.addEventListener("pointercancel", endDrag);
scene.addEventListener("lostpointercapture", event => {
  if (event.buttons === 0) endDrag(event);
});
window.addEventListener("blur", () => {
  cancelGesture();
  if (animation) return;
  preview = null;
  scheduleDraw();
});

const guide = get("guide");
get("open-guide").addEventListener("click", () => guide.showModal());
guide.addEventListener("click", event => {
  if (event.target !== guide) return;
  const bounds = guide.getBoundingClientRect();
  if (event.clientX < bounds.left || event.clientX > bounds.right || event.clientY < bounds.top || event.clientY > bounds.bottom) guide.close();
});

window.addEventListener("keydown", event => {
  if (guide.open || event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
  const face = event.key.toUpperCase();
  if (Object.hasOwn(FACES, face)) {
    event.preventDefault();
    playFace(face, !event.shiftKey);
  } else if (document.activeElement === scene) {
    const commands = {
      ArrowLeft: () => orbit(-22, 0), ArrowRight: () => orbit(22, 0),
      ArrowUp: () => orbit(0, -22), ArrowDown: () => orbit(0, 22),
      "+": () => zoom(-2), "=": () => zoom(-2), "-": () => zoom(2),
    };
    if (Object.hasOwn(commands, event.key)) {
      event.preventDefault();
      commands[event.key]();
    }
  }
});

const viewer = get("viewer");
const expand = get("expand");
const background = all(".topbar, .intro, .controls");

function updateExpandButton() {
  const expanded = document.fullscreenElement === viewer || viewer.classList.contains("is-expanded");
  const label = expanded ? "Exit full screen" : "Enter full screen";
  expand.title = label;
  expand.setAttribute("aria-label", label);
  scheduleDraw();
}

function useExpandedView(expanded) {
  viewer.classList.toggle("is-expanded", expanded);
  document.body.classList.toggle("expanded-view", expanded);
  background.forEach(element => { element.inert = expanded; });
  updateExpandButton();
}

expand.addEventListener("click", async () => {
  if (viewer.classList.contains("is-expanded")) {
    useExpandedView(false);
    return;
  }
  if (document.fullscreenElement === viewer) {
    await document.exitFullscreen();
    return;
  }
  if (!document.fullscreenEnabled) {
    useExpandedView(true);
    return;
  }
  try {
    await viewer.requestFullscreen();
  } catch {
    useExpandedView(true);
  }
});
document.addEventListener("fullscreenchange", updateExpandButton);
document.addEventListener("keydown", event => {
  if (event.key === "Escape" && viewer.classList.contains("is-expanded")) {
    useExpandedView(false);
    expand.focus();
  }
});

function startRenderer() {
  try {
    draw = renderContext();
    get("graphics-error").hidden = true;
    scheduleDraw();
  } catch (error) {
    get("graphics-error").hidden = false;
    console.error(error);
  }
}

canvas.addEventListener("webglcontextlost", event => {
  event.preventDefault();
  draw = null;
  get("graphics-error").hidden = false;
});
canvas.addEventListener("webglcontextrestored", startRenderer);
new ResizeObserver(scheduleDraw).observe(scene);
setInterval(updateTimer, 250);
startRenderer();
