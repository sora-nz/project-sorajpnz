import * as THREE from 'three';

export type LampUniforms = {
  head: { value: THREE.Vector3 };
  dir: { value: THREE.Vector3 };
  cosB: { value: number };
  time: { value: number };
  boot: { value: number };
  on: { value: number };
};

export interface SoraWorldTrackers {
  trackGeo: <T extends THREE.BufferGeometry>(g: T) => T;
  trackMat: <T extends THREE.Material>(m: T) => T;
  trackTex: <T extends THREE.Texture>(t: T) => T;
}

export interface SoraWorldController {
  update: (dt: number, time: number, boot: number) => void;
}

/**
 * Builds SoraJPNZ's bespoke 3D environment around and inside the 5×4.4×5 lamp room:
 * - Exterior Left: Auckland Harbour Bridge, Rangitoto volcanic island contours, Sky Tower & Coastal Lighthouse
 * - Exterior Right: Mt. Fuji topographic contours, Torii silhouette & 3D Data Analytics bar/trend monument
 * - Exterior Sky & Perimeter: AKL ⇄ TYO great-circle data arc, Southern Cross & Matariki constellations, orbital coordinate ring
 * - Interior Corners: Spotlight-reactive 3D outlined studio props (tripod cinema camera, fishing rod, analyst desk with laptop/notebooks/coffee mug, NZ fern planter, harbour beacon)
 */
export function buildSoraWorld(
  scene: THREE.Scene,
  room: THREE.Group,
  dims: { W: number; D: number; H: number },
  U: LampUniforms,
  trackers: SoraWorldTrackers
): SoraWorldController {
  const { W, D, H } = dims;
  const { trackGeo, trackMat, trackTex } = trackers;

  // =========================================================================
  // 1. SPOTLIGHT-REACTIVE INTERIOR PROP MATERIALS (matte black body + glowing lit wireframe)
  // =========================================================================
  const propSolidMat = trackMat(
    new THREE.ShaderMaterial({
      uniforms: { ...U },
      polygonOffset: true,
      polygonOffsetFactor: 2,
      polygonOffsetUnits: 2,
      vertexShader: `
        varying vec3 wp;
        varying vec3 wn;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          wp = w.xyz;
          wn = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragmentShader: `
        uniform vec3 head;
        uniform vec3 dir;
        uniform float cosB;
        uniform float boot;
        uniform float on;
        varying vec3 wp;
        varying vec3 wn;
        void main() {
          float lv = (boot - 2.05) * 3.4;
          if (wp.y > lv + 0.15) discard;
          vec3 v = wp - head;
          float d = length(v);
          vec3 ldir = v / max(d, 0.001);
          float c = dot(ldir, dir);
          float inb = smoothstep(cosB - 0.015, cosB + 0.015, c);
          float ndl = max(0.0, dot(wn, -ldir));
          float shade = on * inb * (0.04 + 0.11 * ndl) * (1.5 / (1.0 + d * d * 0.12));
          gl_FragColor = vec4(vec3(0.008 + shade), 1.0);
        }
      `
    })
  );

  const propEdgeMat = trackMat(
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { ...U },
      vertexShader: `
        varying vec3 wp;
        void main() {
          vec4 w = modelMatrix * vec4(position, 1.0);
          wp = w.xyz;
          gl_Position = projectionMatrix * viewMatrix * w;
        }
      `,
      fragmentShader: `
        uniform vec3 head;
        uniform vec3 dir;
        uniform float cosB;
        uniform float boot;
        uniform float on;
        varying vec3 wp;
        float sq(float x) { return x * x; }
        void main() {
          float lv = (boot - 2.05) * 3.4;
          float vis = 1.0 - smoothstep(lv - 0.25, lv, wp.y);
          if (vis <= 0.01) discard;
          float sweep = exp(-sq((wp.y - lv) * 9.0)) * (1.0 - step(4.6, lv));
          vec3 v = wp - head;
          float d = length(v);
          float c = dot(v / max(d, 0.001), dir);
          float inb = smoothstep(cosB - 0.018, cosB + 0.012, c);
          float core = smoothstep(cosB, 1.0, c);
          float fall = 1.65 / (1.0 + d * d * 0.1);
          float alpha = (0.20 * vis + sweep * 0.75) + on * inb * fall * (0.58 + 0.38 * core);
          gl_FragColor = vec4(vec3(0.96), clamp(alpha, 0.0, 1.0));
        }
      `
    })
  );

  const makeProp = (geo: THREE.BufferGeometry, edgeAngle = 22) => {
    trackGeo(geo);
    const mesh = new THREE.Mesh(geo, propSolidMat);
    const edges = new THREE.LineSegments(trackGeo(new THREE.EdgesGeometry(geo, edgeAngle)), propEdgeMat);
    mesh.add(edges);
    return mesh;
  };

  const makeCurveLine = (pts: THREE.Vector3[]) => {
    const geo = trackGeo(new THREE.BufferGeometry().setFromPoints(pts));
    return new THREE.Line(geo, propEdgeMat);
  };

  // =========================================================================
  // 2. INTERIOR CORNER STUDIO PROPS (kept cleanly in corners away from center lamp & words)
  // =========================================================================
  const propsGroup = new THREE.Group();
  room.add(propsGroup);

  // --- (A) Back-Left Corner (-1.92, 0, -1.88): Cinema Tripod Camera & Shore Fishing Rod ---
  {
    const corner = new THREE.Group();
    corner.position.set(-W / 2 + 0.58, 0, -D / 2 + 0.62);
    corner.rotation.y = 0.68; // Aimed gracefully toward center-right

    // Tripod legs (3 slender cylinders meeting at y = 0.88)
    const apex = new THREE.Vector3(0, 0.88, 0);
    for (let i = 0; i < 3; i++) {
      const ang = (i / 3) * Math.PI * 2 + 0.35;
      const foot = new THREE.Vector3(Math.cos(ang) * 0.27, 0, Math.sin(ang) * 0.27);
      const len = foot.distanceTo(apex);
      const leg = makeProp(new THREE.CylinderGeometry(0.012, 0.009, len, 6));
      leg.position.copy(foot).add(apex).multiplyScalar(0.5);
      leg.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), apex.clone().sub(foot).normalize());
      corner.add(leg);
    }
    // Tripod head + Cinema camera body + Prime lens + Matte box hood + Top handle
    const camHead = new THREE.Group();
    camHead.position.set(0, 0.94, 0);
    camHead.rotation.x = -0.06;
    const body = makeProp(new THREE.BoxGeometry(0.18, 0.14, 0.24));
    camHead.add(body);
    const lens = makeProp(new THREE.CylinderGeometry(0.052, 0.056, 0.13, 16));
    lens.rotation.x = Math.PI / 2;
    lens.position.z = 0.17;
    camHead.add(lens);
    const hood = makeProp(new THREE.BoxGeometry(0.14, 0.11, 0.05));
    hood.position.z = 0.245;
    camHead.add(hood);
    const handle = makeProp(new THREE.BoxGeometry(0.03, 0.04, 0.16));
    handle.position.set(0, 0.095, -0.01);
    camHead.add(handle);
    corner.add(camHead);

    // Leaning Shore-Fishing Rod & Tackle Box tucked behind tripod
    const rodPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 18; i++) {
      const u = i / 18;
      // Gentle parabolic tip bend
      rodPts.push(new THREE.Vector3(-0.26 + u * 0.08, 0.02 + u * 1.62, -0.22 - u * 0.18 + u * u * 0.11));
    }
    corner.add(makeCurveLine(rodPts));
    const reel = makeProp(new THREE.CylinderGeometry(0.038, 0.038, 0.04, 12));
    reel.position.set(-0.21, 0.42, -0.24);
    reel.rotation.z = Math.PI / 2;
    corner.add(reel);
    const tackle = makeProp(new THREE.BoxGeometry(0.28, 0.15, 0.18));
    tackle.position.set(-0.24, 0.075, -0.14);
    tackle.rotation.y = 0.25;
    corner.add(tackle);

    propsGroup.add(corner);
  }

  // --- (B) Back-Right Corner (+1.84, 0, -1.82): Analyst Studio Table, Open Laptop, Notebooks & Coffee Mug ---
  {
    const desk = new THREE.Group();
    desk.position.set(W / 2 - 0.68, 0, -D / 2 + 0.66);
    desk.rotation.y = -0.58;

    // Minimalist architectural table (0.86 × 0.48, height 0.72)
    const top = makeProp(new THREE.BoxGeometry(0.86, 0.032, 0.48));
    top.position.y = 0.72;
    desk.add(top);
    for (const sx of [-0.39, 0.39]) {
      for (const sz of [-0.20, 0.20]) {
        const leg = makeProp(new THREE.BoxGeometry(0.026, 0.704, 0.026));
        leg.position.set(sx, 0.352, sz);
        desk.add(leg);
      }
    }

    // Open Laptop on desk
    const laptop = new THREE.Group();
    laptop.position.set(-0.08, 0.738, 0.02);
    laptop.rotation.y = 0.12;
    const kb = makeProp(new THREE.BoxGeometry(0.34, 0.012, 0.23));
    laptop.add(kb);
    const scrGroup = new THREE.Group();
    scrGroup.position.set(0, 0.006, -0.112);
    scrGroup.rotation.x = -0.32;
    const scr = makeProp(new THREE.BoxGeometry(0.34, 0.22, 0.01));
    scr.position.set(0, 0.11, 0);
    scrGroup.add(scr);
    // Miniature data bar chart & trend line drawn right on laptop screen!
    const bars = [0.05, 0.085, 0.12, 0.155];
    bars.forEach((bh, idx) => {
      const bx = -0.09 + idx * 0.048;
      const bar = makeCurveLine([
        new THREE.Vector3(bx - 0.014, 0.035, 0.008),
        new THREE.Vector3(bx - 0.014, 0.035 + bh, 0.008),
        new THREE.Vector3(bx + 0.014, 0.035 + bh, 0.008),
        new THREE.Vector3(bx + 0.014, 0.035, 0.008)
      ]);
      scrGroup.add(bar);
    });
    laptop.add(scrGroup);
    desk.add(laptop);

    // Stacked Field Notebooks
    const book1 = makeProp(new THREE.BoxGeometry(0.19, 0.024, 0.25));
    book1.position.set(0.24, 0.748, 0.05);
    book1.rotation.y = -0.22;
    desk.add(book1);
    const book2 = makeProp(new THREE.BoxGeometry(0.18, 0.022, 0.24));
    book2.position.set(0.235, 0.771, 0.045);
    book2.rotation.y = -0.08;
    desk.add(book2);

    // Ceramic Coffee Mug + steam curl
    const mug = makeProp(new THREE.CylinderGeometry(0.038, 0.034, 0.086, 14));
    mug.position.set(0.26, 0.779, -0.13);
    desk.add(mug);
    const steamPts: THREE.Vector3[] = [];
    for (let i = 0; i <= 12; i++) {
      const u = i / 12;
      steamPts.push(new THREE.Vector3(0.26 + Math.sin(u * Math.PI * 2) * 0.016, 0.835 + u * 0.12, -0.13));
    }
    desk.add(makeCurveLine(steamPts));

    propsGroup.add(desk);
  }

  // --- (C) Front-Left Corner (-2.04, 0, +1.82): Low-Profile NZ Silver Fern Planter ---
  {
    const planter = new THREE.Group();
    planter.position.set(-W / 2 + 0.46, 0, D / 2 - 0.68);
    const pot = makeProp(new THREE.CylinderGeometry(0.17, 0.13, 0.26, 14));
    pot.position.y = 0.13;
    planter.add(pot);

    // 7 arching NZ Fern Fronds with side pinnae ribs
    for (let f = 0; f < 7; f++) {
      const az = (f / 7) * Math.PI * 2 + 0.2;
      const reach = 0.34 + (f % 2) * 0.08;
      const height = 0.38 + (f % 3) * 0.06;
      const spine: THREE.Vector3[] = [];
      for (let i = 0; i <= 10; i++) {
        const u = i / 10;
        const r = u * reach;
        const y = 0.24 + Math.sin(u * Math.PI * 0.72) * height;
        spine.push(new THREE.Vector3(Math.cos(az) * r, y, Math.sin(az) * r));
      }
      planter.add(makeCurveLine(spine));
      for (let p = 2; p <= 8; p += 2) {
        const u = p / 10;
        const r = u * reach;
        const y = 0.24 + Math.sin(u * Math.PI * 0.72) * height;
        const leafSpan = (1 - u * 0.55) * 0.085;
        const nx = -Math.sin(az);
        const nz = Math.cos(az);
        planter.add(
          makeCurveLine([
            new THREE.Vector3(Math.cos(az) * (r + 0.02) + nx * leafSpan, y + 0.01, Math.sin(az) * (r + 0.02) + nz * leafSpan),
            new THREE.Vector3(Math.cos(az) * r, y, Math.sin(az) * r),
            new THREE.Vector3(Math.cos(az) * (r + 0.02) - nx * leafSpan, y + 0.01, Math.sin(az) * (r + 0.02) - nz * leafSpan)
          ])
        );
      }
    }
    propsGroup.add(planter);
  }

  // --- (D) Front-Right Corner (+2.04, 0, +1.82): Low-Profile Harbour Compass Beacon ---
  {
    const beacon = new THREE.Group();
    beacon.position.set(W / 2 - 0.46, 0, D / 2 - 0.68);
    const plinth = makeProp(new THREE.CylinderGeometry(0.16, 0.2, 0.1, 8));
    plinth.position.y = 0.05;
    beacon.add(plinth);
    const mast = makeProp(new THREE.CylinderGeometry(0.04, 0.09, 0.36, 8));
    mast.position.y = 0.28;
    beacon.add(mast);
    const lantern = makeProp(new THREE.OctahedronGeometry(0.095, 0), 10);
    lantern.position.y = 0.54;
    beacon.add(lantern);
    propsGroup.add(beacon);
  }

  // =========================================================================
  // 3. EXTERIOR WORLD (Auckland Harbour × Japan × Data Horizon Panorama)
  // =========================================================================
  const exterior = new THREE.Group();
  scene.add(exterior);

  const makeExtLineMat = (baseOpacity: number, color = '#d8dee4') =>
    trackMat(
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: {
          boot: U.boot,
          op: { value: baseOpacity },
          col: { value: new THREE.Color(color) }
        },
        vertexShader: `
          varying vec3 wp;
          void main() {
            vec4 w = modelMatrix * vec4(position, 1.0);
            wp = w.xyz;
            gl_Position = projectionMatrix * viewMatrix * w;
          }
        `,
        fragmentShader: `
          uniform float boot;
          uniform float op;
          uniform vec3 col;
          varying vec3 wp;
          void main() {
            float r = length(wp.xz);
            float reveal = smoothstep(2.9, 4.1, boot) * smoothstep((boot - 2.85) * 26.0, (boot - 2.85) * 26.0 - 5.0, r);
            if (reveal <= 0.005) discard;
            float distFade = exp(-max(0.0, r - 4.0) * 0.045);
            gl_FragColor = vec4(col, op * reveal * distFade);
          }
        `
      })
    );

  const extBrightMat = makeExtLineMat(0.42, '#eef3f7');
  const extMidMat = makeExtLineMat(0.26, '#cfd8e0');
  const extSoftMat = makeExtLineMat(0.16, '#adb9c4');

  const addSegs = (parent: THREE.Group, pairs: number[][], mat: THREE.Material) => {
    const arr = new Float32Array(pairs.length * 3);
    for (let i = 0; i < pairs.length; i++) {
      arr[i * 3] = pairs[i][0];
      arr[i * 3 + 1] = pairs[i][1];
      arr[i * 3 + 2] = pairs[i][2];
    }
    const geo = trackGeo(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.BufferAttribute(arr, 3));
    parent.add(new THREE.LineSegments(geo, mat));
  };

  // --- (A) LEFT EXTERIOR: Auckland Harbour Bridge, Rangitoto Island, Sky Tower & Coastal Lighthouse ---
  {
    const akl = new THREE.Group();
    exterior.add(akl);

    // 1. Auckland Harbour Bridge ("Coat-hanger" arched steel truss spanning (-10.6, 0, -4.4) -> (-3.3, 0, -6.4))
    const pA = new THREE.Vector3(-10.6, 0, -4.4);
    const pB = new THREE.Vector3(-3.3, 0, -6.4);
    const bridgeSegs: number[][] = [];
    const bridgeDetailSegs: number[][] = [];
    const N = 28;
    const ptAt = (u: number, y: number, zOff = 0) => {
      const p = pA.clone().lerp(pB, u);
      const perpX = -(pB.z - pA.z) / pA.distanceTo(pB);
      const perpZ = (pB.x - pA.x) / pA.distanceTo(pB);
      return [p.x + perpX * zOff, y, p.z + perpZ * zOff];
    };
    const deckY = (u: number) => 0.72 + Math.sin(u * Math.PI) * 0.42;
    const archY = (u: number) => {
      // Iconic central arch between u = 0.22 and u = 0.78, flanking approach trusses outside
      if (u >= 0.22 && u <= 0.78) {
        const v = (u - 0.22) / 0.56;
        return deckY(u) + Math.sin(v * Math.PI) * 1.48;
      }
      return deckY(u) - 0.18;
    };

    for (const lane of [-0.18, 0.18]) {
      for (let i = 0; i < N; i++) {
        const u0 = i / N;
        const u1 = (i + 1) / N;
        bridgeSegs.push(ptAt(u0, deckY(u0), lane), ptAt(u1, deckY(u1), lane));
        bridgeSegs.push(ptAt(u0, archY(u0), lane), ptAt(u1, archY(u1), lane));
        // Verticals & truss diagonals
        bridgeDetailSegs.push(ptAt(u0, deckY(u0), lane), ptAt(u0, archY(u0), lane));
        bridgeDetailSegs.push(ptAt(u0, deckY(u0), lane), ptAt(u1, archY(u1), lane));
      }
    }
    // Cross-bracing & Harbour piers at u = 0.22 and u = 0.78
    for (let i = 0; i <= N; i += 2) {
      const u = i / N;
      bridgeDetailSegs.push(ptAt(u, deckY(u), -0.18), ptAt(u, deckY(u), 0.18));
      if (u >= 0.22 && u <= 0.78) {
        bridgeDetailSegs.push(ptAt(u, archY(u), -0.18), ptAt(u, archY(u), 0.18));
      }
    }
    for (const pierU of [0.22, 0.78]) {
      for (const lz of [-0.22, 0.22]) {
        bridgeSegs.push(ptAt(pierU - 0.015, 0, lz), ptAt(pierU - 0.01, deckY(pierU), lz));
        bridgeSegs.push(ptAt(pierU + 0.015, 0, lz), ptAt(pierU + 0.01, deckY(pierU), lz));
      }
    }
    addSegs(akl, bridgeSegs, extBrightMat);
    addSegs(akl, bridgeDetailSegs, extSoftMat);

    // 2. Rangitoto Island (iconic symmetric shield volcano contours behind bridge)
    const rangiSegs: number[][] = [];
    const rcx = -7.8;
    const rcz = -12.4;
    const rProfile = (r: number) => {
      // Classic Rangitoto broad shield slope + summit cone & crater dip
      if (r > 4.6) return 0;
      const shield = Math.pow(1 - r / 4.6, 1.35) * 1.45;
      const summit = r < 1.15 ? Math.cos((r / 1.15) * Math.PI * 0.5) * 0.55 : 0;
      const crater = r < 0.28 ? -0.09 * (1 - r / 0.28) : 0;
      return Math.max(0, shield + summit + crater);
    };
    for (let ring = 1; ring <= 8; ring++) {
      const rad = (ring / 8) * 4.5;
      const y = rProfile(rad);
      const steps = 44;
      for (let s = 0; s < steps; s++) {
        const a0 = (s / steps) * Math.PI * 2;
        const a1 = ((s + 1) / steps) * Math.PI * 2;
        const wobble0 = 1 + 0.04 * Math.sin(a0 * 5 + ring);
        const wobble1 = 1 + 0.04 * Math.sin(a1 * 5 + ring);
        rangiSegs.push(
          [rcx + Math.cos(a0) * rad * wobble0, y, rcz + Math.sin(a0) * rad * 0.55 * wobble0],
          [rcx + Math.cos(a1) * rad * wobble1, y, rcz + Math.sin(a1) * rad * 0.55 * wobble1]
        );
      }
    }
    for (let ray = 0; ray < 14; ray++) {
      const a = (ray / 14) * Math.PI * 2;
      for (let step = 0; step < 12; step++) {
        const r0 = (step / 12) * 4.5;
        const r1 = ((step + 1) / 12) * 4.5;
        rangiSegs.push(
          [rcx + Math.cos(a) * r0, rProfile(r0), rcz + Math.sin(a) * r0 * 0.55],
          [rcx + Math.cos(a) * r1, rProfile(r1), rcz + Math.sin(a) * r1 * 0.55]
        );
      }
    }
    addSegs(akl, rangiSegs, extSoftMat);

    // 3. Coastal Cliff Headland & Lighthouse (echoing SoraJPNZ Home hero lighthouse!)
    const lhGroup = new THREE.Group();
    lhGroup.position.set(-3.85, 0, -3.95);
    const cliffSegs: number[][] = [];
    for (let lv = 0; lv < 5; lv++) {
      const y = lv * 0.18;
      const rad = 0.72 - lv * 0.09;
      for (let s = 0; s < 16; s++) {
        const a0 = (s / 16) * Math.PI * 2;
        const a1 = ((s + 1) / 16) * Math.PI * 2;
        cliffSegs.push(
          [Math.cos(a0) * rad, y, Math.sin(a0) * rad * 0.8],
          [Math.cos(a1) * rad, y, Math.sin(a1) * rad * 0.8]
        );
      }
    }
    addSegs(lhGroup, cliffSegs, extMidMat);
    const towerGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.21, 1.45, 10, 4, true));
    const towerEdges = new THREE.LineSegments(trackGeo(new THREE.EdgesGeometry(towerGeo, 12)), extBrightMat);
    towerEdges.position.y = 0.72 + 0.725;
    lhGroup.add(towerEdges);
    const balconyGeo = trackGeo(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 12));
    const balconyEdges = new THREE.LineSegments(trackGeo(new THREE.EdgesGeometry(balconyGeo, 15)), extBrightMat);
    balconyEdges.position.y = 2.2;
    lhGroup.add(balconyEdges);
    const lanternGeo = trackGeo(new THREE.CylinderGeometry(0.11, 0.11, 0.22, 10));
    const lanternEdges = new THREE.LineSegments(trackGeo(new THREE.EdgesGeometry(lanternGeo, 15)), extBrightMat);
    lanternEdges.position.y = 2.35;
    lhGroup.add(lanternEdges);
    const domeGeo = trackGeo(new THREE.ConeGeometry(0.13, 0.16, 10));
    const domeEdges = new THREE.LineSegments(trackGeo(new THREE.EdgesGeometry(domeGeo, 15)), extBrightMat);
    domeEdges.position.y = 2.54;
    lhGroup.add(domeEdges);
    akl.add(lhGroup);

    // 4. Distant Auckland Sky Tower Silhouette (-5.1, 0, -9.2)
    const skyTower = new THREE.Group();
    skyTower.position.set(-5.05, 0, -9.2);
    const shaft = trackGeo(new THREE.CylinderGeometry(0.07, 0.13, 2.5, 8));
    const shaftL = new THREE.LineSegments(trackGeo(new THREE.EdgesGeometry(shaft, 15)), extMidMat);
    shaftL.position.y = 1.25;
    skyTower.add(shaftL);
    const pod = trackGeo(new THREE.CylinderGeometry(0.26, 0.16, 0.28, 12));
    const podL = new THREE.LineSegments(trackGeo(new THREE.EdgesGeometry(pod, 15)), extBrightMat);
    podL.position.y = 2.58;
    skyTower.add(podL);
    const spire = trackGeo(new THREE.ConeGeometry(0.035, 0.78, 6));
    const spireL = new THREE.LineSegments(trackGeo(new THREE.EdgesGeometry(spire, 15)), extBrightMat);
    spireL.position.y = 3.1;
    skyTower.add(spireL);
    akl.add(skyTower);
  }

  // --- (B) RIGHT EXTERIOR: Mt. Fuji Contours, Torii Gate & 3D Data Analytics Monument ---
  {
    const jpn = new THREE.Group();
    exterior.add(jpn);

    // 1. Mt. Fuji Topographic Wireframe Silhouette (+7.8, 0, -12.2)
    const fujiSegs: number[][] = [];
    const fcx = 7.8;
    const fcz = -12.2;
    const fProfile = (r: number) => {
      if (r > 4.9) return 0;
      if (r < 0.42) return 2.68 - (0.42 - r) * 0.12;
      return Math.max(0, 2.72 * Math.exp(-Math.pow((r - 0.35) / 2.15, 1.42)) - 0.08);
    };
    for (let ring = 1; ring <= 10; ring++) {
      const rad = (ring / 10) * 4.7;
      const y = fProfile(rad);
      const steps = 44;
      for (let s = 0; s < steps; s++) {
        const a0 = (s / steps) * Math.PI * 2;
        const a1 = ((s + 1) / steps) * Math.PI * 2;
        fujiSegs.push(
          [fcx + Math.cos(a0) * rad, y, fcz + Math.sin(a0) * rad * 0.55],
          [fcx + Math.cos(a1) * rad, y, fcz + Math.sin(a1) * rad * 0.55]
        );
      }
    }
    for (let ray = 0; ray < 16; ray++) {
      const a = (ray / 16) * Math.PI * 2;
      for (let step = 0; step < 14; step++) {
        const r0 = 0.42 + (step / 14) * 4.3;
        const r1 = 0.42 + ((step + 1) / 14) * 4.3;
        fujiSegs.push(
          [fcx + Math.cos(a) * r0, fProfile(r0), fcz + Math.sin(a) * r0 * 0.55],
          [fcx + Math.cos(a) * r1, fProfile(r1), fcz + Math.sin(a) * r1 * 0.55]
        );
      }
    }
    addSegs(jpn, fujiSegs, extSoftMat);

    // 2. Minimalist Architectural Torii Gate Silhouette (+3.95, 0, -4.4)
    const torii = new THREE.Group();
    torii.position.set(3.95, 0, -4.45);
    torii.rotation.y = -0.35;
    for (const px of [-0.46, 0.46]) {
      const col = trackGeo(new THREE.CylinderGeometry(0.042, 0.052, 1.52, 8));
      const colL = new THREE.LineSegments(trackGeo(new THREE.EdgesGeometry(col, 20)), extBrightMat);
      colL.position.set(px, 0.76, 0);
      torii.add(colL);
    }
    const nuki = trackGeo(new THREE.BoxGeometry(1.18, 0.065, 0.06));
    const nukiL = new THREE.LineSegments(trackGeo(new THREE.EdgesGeometry(nuki, 20)), extBrightMat);
    nukiL.position.set(0, 1.24, 0);
    torii.add(nukiL);
    const kasagi = trackGeo(new THREE.BoxGeometry(1.42, 0.085, 0.09));
    const kasagiL = new THREE.LineSegments(trackGeo(new THREE.EdgesGeometry(kasagi, 20)), extBrightMat);
    kasagiL.position.set(0, 1.54, 0);
    torii.add(kasagiL);
    jpn.add(torii);

    // 3. 3D Data Analytics Bar Columns & Ascending Trend Arrow (echoing SoraJPNZ logo's 4 ascending bars!)
    const dataMon = new THREE.Group();
    dataMon.position.set(5.65, 0, -5.8);
    dataMon.rotation.y = -0.28;
    const barHeights = [0.65, 1.12, 1.68, 2.32];
    const trendPts: THREE.Vector3[] = [];
    barHeights.forEach((bh, idx) => {
      const bx = idx * 0.62;
      const bGeo = trackGeo(new THREE.BoxGeometry(0.38, bh, 0.38));
      const bEdges = new THREE.LineSegments(trackGeo(new THREE.EdgesGeometry(bGeo, 15)), extMidMat);
      bEdges.position.set(bx, bh / 2, 0);
      dataMon.add(bEdges);
      trendPts.push(new THREE.Vector3(bx, bh + 0.24, 0.24));
    });
    trendPts.push(new THREE.Vector3(3 * 0.62 + 0.42, 2.32 + 0.62, 0.24));
    const trendGeo = trackGeo(new THREE.BufferGeometry().setFromPoints(trendPts));
    dataMon.add(new THREE.Line(trendGeo, extBrightMat));
    // Arrowhead at end of trend line
    const tip = trendPts[trendPts.length - 1];
    addSegs(
      dataMon,
      [
        [tip.x, tip.y, tip.z],
        [tip.x - 0.22, tip.y - 0.06, tip.z],
        [tip.x, tip.y, tip.z],
        [tip.x - 0.08, tip.y - 0.23, tip.z]
      ],
      extBrightMat
    );
    jpn.add(dataMon);
  }

  // --- (C) AKL ⇄ TYO Great-Circle Orbital Arc & Moving Signal Pulse + Lighthouse Sweep ---
  const arcPts: THREE.Vector3[] = [];
  const ARC_N = 72;
  for (let i = 0; i <= ARC_N; i++) {
    const u = i / ARC_N;
    const x = -6.8 + u * 13.6;
    const y = 1.9 + Math.sin(u * Math.PI) * 4.25;
    const z = -6.2 - Math.sin(u * Math.PI) * 3.2;
    arcPts.push(new THREE.Vector3(x, y, z));
  }
  const arcSegs: number[][] = [];
  for (let i = 0; i < ARC_N; i += 2) {
    arcSegs.push([arcPts[i].x, arcPts[i].y, arcPts[i].z], [arcPts[i + 1].x, arcPts[i + 1].y, arcPts[i + 1].z]);
  }
  addSegs(exterior, arcSegs, extSoftMat);

  // Traveling signal dot along AKL ⇄ TYO arc
  const packetMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.4, 1.4, 1.4),
      transparent: true,
      opacity: 0
    })
  );
  const packet = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.055, 8, 8)), packetMat);
  exterior.add(packet);

  // Subtle rotating lighthouse beacon cone (-3.85, 2.35, -3.95)
  const lhBeamGeo = trackGeo(new THREE.ConeGeometry(0.45, 3.6, 16, 1, true));
  lhBeamGeo.translate(0, -1.8, 0);
  lhBeamGeo.rotateX(-Math.PI / 2);
  const lhBeamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#ffffff',
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide
    })
  );
  const lhBeam = new THREE.Mesh(lhBeamGeo, lhBeamMat);
  lhBeam.position.set(-3.85, 2.35, -3.95);
  exterior.add(lhBeam);

  // --- (D) Exterior Perimeter Orbital Astrolabe & Coordinate Ring (visible around the cube on PC & Mobile!) ---
  const orbitRingMat = (() => {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 1024;
    const g = cv.getContext('2d');
    if (g) {
      g.translate(512, 512);
      g.strokeStyle = '#ffffff';
      g.fillStyle = '#ffffff';

      g.globalAlpha = 0.55;
      g.lineWidth = 1.5;
      g.beginPath();
      g.arc(0, 0, 486, 0, Math.PI * 2);
      g.stroke();

      g.globalAlpha = 0.35;
      g.lineWidth = 1;
      g.beginPath();
      g.arc(0, 0, 444, 0, Math.PI * 2);
      g.stroke();

      for (let i = 0; i < 180; i++) {
        const a = (i / 180) * Math.PI * 2;
        const major = i % 15 === 0;
        const len = major ? 18 : 7;
        g.globalAlpha = major ? 0.7 : 0.32;
        g.lineWidth = major ? 2 : 1;
        g.beginPath();
        g.moveTo(Math.cos(a) * 486, Math.sin(a) * 486);
        g.lineTo(Math.cos(a) * (486 - len), Math.sin(a) * (486 - len));
        g.stroke();
      }

      // Circular coordinate inscription along radius 463
      const text =
        'AUCKLAND 36.8485°S 174.7633°E   ·   SORAJPNZ OBSERVATORY   ·   TOKYO 35.6762°N 139.6503°E   ·   JAPAN × NEW ZEALAND   ·   ';
      g.font = '500 18px "M PLUS 1 Code", ui-monospace, monospace';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.globalAlpha = 0.72;
      for (let i = 0; i < text.length; i++) {
        const a = (i / text.length) * Math.PI * 2;
        g.save();
        g.rotate(a);
        g.translate(0, -464);
        g.fillText(text[i], 0, 0);
        g.restore();
      }
    }
    const tex = trackTex(new THREE.CanvasTexture(cv));
    tex.anisotropy = 4;
    return trackMat(
      new THREE.MeshBasicMaterial({
        map: tex,
        transparent: true,
        opacity: 0,
        depthWrite: false,
        blending: THREE.AdditiveBlending
      })
    );
  })();
  const orbitRing = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(9.2, 9.2)), orbitRingMat);
  orbitRing.rotation.x = -Math.PI / 2;
  orbitRing.position.y = 0.003;
  exterior.add(orbitRing);

  // --- (E) Southern Cross (Crux) & Matariki Sky Constellations above the room ---
  const crux: Vec3[] = [
      [-4.2, 6.15, -7.5], // Acrux (bottom)
      [-4.05, 7.15, -7.6], // Gacrux (top)
      [-4.62, 6.72, -7.5], // Mimosa (left)
      [-3.62, 6.58, -7.6], // Delta Crucis (right)
      [-3.82, 6.38, -7.55] // Epsilon Crucis
    ];
    addSegs(
      exterior,
      [
        crux[0],
        crux[1],
        crux[2],
        crux[3]
      ],
      extSoftMat
    );
    const skyStars: Vec3[] = [
      ...crux,
      [-5.6, 5.85, -7.8], // Alpha Centauri pointer
      [-5.05, 6.02, -7.7], // Beta Centauri pointer
      [4.1, 6.65, -7.6], // Matariki / Pleiades cluster
      [4.35, 6.82, -7.7],
      [4.52, 6.72, -7.6],
      [4.28, 6.52, -7.65],
      [4.68, 6.58, -7.7],
      [4.82, 6.86, -7.75]
    ];
    const starPos = new Float32Array(skyStars.length * 3);
    skyStars.forEach((s, i) => {
      starPos[i * 3] = s[0];
      starPos[i * 3 + 1] = s[1];
      starPos[i * 3 + 2] = s[2];
    });
    const starGeo = trackGeo(new THREE.BufferGeometry());
    starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const starMat = trackMat(
      new THREE.PointsMaterial({
        color: '#ffffff',
        size: 0.11,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false
      })
    );
    exterior.add(new THREE.Points(starGeo, starMat));

  const reduceMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  return {
    update: (dt: number, time: number, boot: number) => {
      const safeDt = Math.max(0, dt);
      const vis = THREE.MathUtils.smoothstep(boot, 3.1, 4.3);
      orbitRingMat.opacity = 0.34 * vis;
      starMat.opacity = 0.75 * vis;
      if (!reduceMotion) {
        orbitRing.rotation.z -= safeDt * 0.025;
      }

      // AKL -> TYO traveling signal pulse (safe modulo for any negative or positive time)
      const u = reduceMotion ? 0.5 : (((time * 0.11) % 1) + 1) % 1;
      const idx = Math.max(0, Math.min(ARC_N - 1, Math.floor(u * ARC_N)));
      const frac = Math.max(0, Math.min(1, u * ARC_N - idx));
      packet.position.copy(arcPts[idx]).lerp(arcPts[idx + 1], frac);
      packetMat.opacity = vis * Math.sin(u * Math.PI) * 0.85;

      // Gentle coastal lighthouse sweep
      lhBeam.rotation.y = reduceMotion ? -0.35 : Math.sin(time * 0.45) * 1.1 - 0.5;
      lhBeamMat.opacity = 0.045 * vis;
    }
  };
}

type Vec3 = [number, number, number];
