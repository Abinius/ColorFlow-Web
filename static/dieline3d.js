// 刀板图 3D 折叠预览：按后端 panels_3d 描述符(面板宽序列 + 摇盖深 + 高 + 颜色主题)构建。
// 展开态(p=0)面板沿 X 依次排列,与平面刀板稿拓扑一致;单参数 p 驱动铰链角折叠。
import * as THREE from 'three';

let renderer = null, scene = null, camera = null;
let root = null;                // 盒子根(居中)
let panels = [];                // 竖铰链链组(逐面板)
let flaps = [];                 // 摇盖组 {top, bottom}，无摇盖则为 null
let container = null;
let started = false;

let rotY = 0, rotX = 0;   // 默认正视图(2D 展开直看)
let dist = 2.6;
let dragging = false, px = 0, py = 0;

const FOLD_ANGLE = Math.PI / 2;                 // 竖铰链 90°(闭合)
const FLAP_ANGLE = 75 * Math.PI / 180;          // 摇盖内折 75°

// 各盒型主题配色:主面板 / 副面板(交替)两组,区分瓦楞与各折叠卡纸盒。
const THEMES = {
  corrugated:  [0xd8c7a6, 0xc9b48c],   // 瓦楞:牛皮纸暖棕
  rectangular: [0xe8e4dc, 0xd6d0c4],   // 矩形卡纸盒:米白
  cube:        [0xdfe7ec, 0xc7d3db],   // 立方体:冷灰蓝
  straight_tuck: [0xe9e2d0, 0xd9cfb6], // 直扣底:浅驼
  reverse_tuck:  [0xe3dde6, 0xd0c7d6], // 反扣底:淡紫灰
  sleeve:      [0xe6e0d2, 0xd4cbb7],   // 套筒:亚麻
  mailer:      [0xd6e0d2, 0xc0cdbf],   // 邮递盒:灰绿
  triangular:  [0xefe0d4, 0xe0cdbb],   // 三角封口:浅珊瑚
  carton:      [0xe8e4dc, 0xd6d0c4],
};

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

// 按描述符构建面板链:desc={height, glue, flap, widths[], theme}
function buildBox(desc) {
  const t = 0.02;                      // 板厚(归一化前用原始比例)
  const colors = THEMES[desc.theme] || THEMES.carton;
  const root = new THREE.Group();
  const panels = [];
  const flaps = [];
  let parent = root;
  const seq = [];                      // [{w, hasFlap}]，粘口在最左(无摇盖)
  if (desc.glue > 0) seq.push({ w: desc.glue, hasFlap: false });
  for (const w of desc.widths) seq.push({ w, hasFlap: desc.flap > 0 });

  seq.forEach((s, i) => {
    const g = new THREE.Group();
    if (i > 0) g.position.set(seq[i - 1].w, 0, 0);   // 挂在前一面板右缘
    const col = colors[i % colors.length];
    const mesh = panelMesh(s.w, desc.height, t, col);
    mesh.position.set(s.w / 2, desc.height / 2, 0);
    g.add(mesh);
    let pair = null;
    if (s.hasFlap) {
      // 上摇盖：铰链在面板顶缘，绕 X 内折(-φ)
      const ft = new THREE.Group();
      ft.position.set(0, desc.height, 0);
      const ftm = panelMesh(s.w, desc.flap, t, col);
      ftm.position.set(s.w / 2, desc.flap / 2, 0);
      ft.add(ftm);
      g.add(ft);
      // 下摇盖：铰链在面板底缘，绕 X 内折(+φ)
      const fb = new THREE.Group();
      const fbm = panelMesh(s.w, desc.flap, t, col);
      fbm.position.set(s.w / 2, -desc.flap / 2, 0);
      fb.add(fbm);
      g.add(fb);
      pair = { top: ft, bottom: fb };
    }
    parent.add(g);
    parent = g;
    panels.push(g);
    flaps.push(pair);
  });
  return { root, panels, flaps };
}

function setFold(p) {
  const theta = p * FOLD_ANGLE;
  const phi = p * FLAP_ANGLE;
  for (let i = 0; i < panels.length; i++) panels[i].rotation.y = i === 0 ? 0 : theta;
  for (const f of flaps) if (f) { f.top.rotation.x = -phi; f.bottom.rotation.x = phi; }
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
  const desc = data.panels_3d;
  if (!desc || !Array.isArray(desc.widths) || !desc.widths.length) {
    // 兜底：无描述符时不渲染 3D(理论上不会发生)
    el.innerHTML = '<div class="svg-placeholder">3D 预览不可用</div>';
    return;
  }
  // 归一化：面板高/宽/摇盖/粘口统一除以最大跨度
  const maxD = Math.max(desc.height, ...desc.widths, desc.flap, desc.glue) || 1;
  const nDesc = {
    height: desc.height / maxD,
    glue: desc.glue / maxD,
    flap: desc.flap / maxD,
    widths: desc.widths.map(w => w / maxD),
    theme: desc.theme,
  };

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
  const built = buildBox(nDesc);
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
