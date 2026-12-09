// 刀板图 3D 折叠预览：0201 面板链(L,W,L,W)+8 摇盖，单参数 p 驱动铰链角。
// 尺寸来自 PackAgent(manufacturing_dims + flap_depth)；3D 拓扑为 0201 标准构造。
import * as THREE from 'three';

let renderer = null, scene = null, camera = null;
let root = null;                // 盒子根(居中)
let panels = [];                // 4 个竖铰链链组
let flaps = [];                 // 8 个摇盖组 {top, bottom}
let container = null;
let started = false;

let rotY = 0, rotX = 0;   // 默认正视图(2D 展开直看)
let dist = 2.6;
let dragging = false, px = 0, py = 0;

const FOLD_ANGLE = Math.PI / 2;                 // 竖铰链 90°(4×90=360 闭合)
const FLAP_ANGLE = 75 * Math.PI / 180;          // 摇盖内折 75°

function panelMesh(w, h, t, color) {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(w, h, t),
    new THREE.MeshStandardMaterial({ color, roughness: 0.85, metalness: 0 })
  );
  mesh.add(new THREE.LineSegments(
    new THREE.EdgesGeometry(mesh.geometry),
    new THREE.LineBasicMaterial({ color: 0x33403a })
  ));
  return mesh;
}

function buildBox(L, W, H, fd, colors) {
  const t = 0.02;                      // 板厚(归一化)
  const widths = [L, W, L, W];
  const root = new THREE.Group();
  const panels = [];
  const flaps = [];
  let parent = root;
  for (let i = 0; i < 4; i++) {
    const w = widths[i];
    const g = new THREE.Group();
    if (i > 0) g.position.set(widths[i - 1], 0, 0);   // 挂在前一面板右缘
    const mesh = panelMesh(w, H, t, colors[i % colors.length]);
    mesh.position.set(w / 2, H / 2, 0);
    g.add(mesh);
    // 上摇盖：铰链在面板顶缘，绕 X 内折(-φ)
    const ft = new THREE.Group();
    ft.position.set(0, H, 0);
    const ftm = panelMesh(w, fd, t, colors[i % colors.length]);
    ftm.position.set(w / 2, fd / 2, 0);
    ft.add(ftm);
    g.add(ft);
    // 下摇盖：铰链在面板底缘，绕 X 内折(+φ)
    const fb = new THREE.Group();
    const fbm = panelMesh(w, fd, t, colors[i % colors.length]);
    fbm.position.set(w / 2, -fd / 2, 0);
    fb.add(fbm);
    g.add(fb);
    parent.add(g);
    parent = g;
    panels.push(g);
    flaps.push({ top: ft, bottom: fb });
  }
  return { root, panels, flaps };
}

function setFold(p) {
  const theta = p * FOLD_ANGLE;
  const phi = p * FLAP_ANGLE;
  for (let i = 0; i < panels.length; i++) panels[i].rotation.y = i === 0 ? 0 : theta;
  for (const f of flaps) { f.top.rotation.x = -phi; f.bottom.rotation.x = phi; }
}

function resize() {
  if (!container || !renderer) return;
  const w = container.clientWidth || 300;
  const h = container.clientHeight || 300;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}

// 物体始终居中 + 自适应取景:按当前折叠态的包围盒重定位并拟合距离
function frameObject() {
  if (!root) return;
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const c = box.getCenter(new THREE.Vector3());
  root.position.sub(c);                    // 包围盒中心 → 原点
  const size = box.getSize(new THREE.Vector3());
  const maxDim = Math.max(size.x, size.y, size.z) || 1;
  const fov = camera.fov * Math.PI / 180;
  dist = Math.max(1.2, Math.min(8, (maxDim * 0.62) / Math.tan(fov / 2)));
}

function animate() {
  requestAnimationFrame(animate);
  if (!renderer) return;
  camera.position.set(
    dist * Math.sin(rotY) * Math.cos(rotX),
    dist * Math.sin(rotX),
    dist * Math.cos(rotY) * Math.cos(rotX)
  );
  camera.lookAt(0, 0, 0);
  renderer.render(scene, camera);
}

function bindOrbit() {
  if (!container) return;
  container.addEventListener('mousedown', e => { dragging = true; px = e.clientX; py = e.clientY; });
  window.addEventListener('mouseup', () => { dragging = false; });
  window.addEventListener('mousemove', e => {
    if (!dragging) return;
    rotY += (e.clientX - px) * 0.01;
    rotX = Math.max(-1.4, Math.min(1.4, rotX + (e.clientY - py) * 0.01));
    px = e.clientX; py = e.clientY;
  });
  container.addEventListener('wheel', e => {
    e.preventDefault();
    dist = Math.max(1.2, Math.min(8, dist * (e.deltaY > 0 ? 1.08 : 0.92)));
  }, { passive: false });

  // 触屏:单指拖动旋转,双指捏合缩放
  let touchDist = 0;
  container.addEventListener('touchstart', e => {
    if (e.touches.length === 1) {
      px = e.touches[0].clientX; py = e.touches[0].clientY;
    } else if (e.touches.length === 2) {
      touchDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
    }
  }, { passive: true });
  container.addEventListener('touchmove', e => {
    e.preventDefault();
    if (e.touches.length === 1) {
      const tx = e.touches[0].clientX, ty = e.touches[0].clientY;
      rotY += (tx - px) * 0.01;
      rotX = Math.max(-1.4, Math.min(1.4, rotX + (ty - py) * 0.01));
      px = tx; py = ty;
    } else if (e.touches.length === 2) {
      const nd = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      if (touchDist > 0) dist = Math.max(1.2, Math.min(8, dist * (touchDist / nd)));
      touchDist = nd;
    }
  }, { passive: false });
  container.addEventListener('touchend', () => { touchDist = 0; });
}

export function renderDieline3D(data, el, sliderEl) {
  container = el;
  const [L, W, H] = data.manufacturing_dims;
  const fd = data.flap_depth || W / 2;
  const maxD = Math.max(L, W, H) || 1;
  const Ln = L / maxD, Wn = W / maxD, Hn = H / maxD, fn = fd / maxD;

  if (!renderer) {
    el.innerHTML = '';              // 清掉占位文字
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0xf2f4f3);
    camera = new THREE.PerspectiveCamera(45, 1, 0.05, 100);
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    el.appendChild(renderer.domElement);
    scene.add(new THREE.AmbientLight(0xffffff, 1.1));
    const dir = new THREE.DirectionalLight(0xffffff, 0.9);
    dir.position.set(3, 5, 4);
    scene.add(dir);
    bindOrbit();
    resize();
    if (!started) { started = true; animate(); }
  }
  if (root) scene.remove(root);
  const colors = [0xe6dfcf, 0xd9cfb8, 0xe6dfcf, 0xd9cfb8];
  const built = buildBox(Ln, Wn, Hn, fn, colors);
  root = built.root;
  panels = built.panels;
  flaps = built.flaps;
  scene.add(root);
  if (sliderEl && !sliderEl._3dwired) {
    sliderEl._3dwired = true;
    sliderEl.addEventListener('input', () => { setFold(parseFloat(sliderEl.value)); frameObject(); });
  }
  setFold(sliderEl ? parseFloat(sliderEl.value) : 1);
  resize();
  frameObject();
}

window.renderDieline3D = renderDieline3D;
