import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

interface LoginThreeSceneProps {
  loginSuccess?: boolean;
}

function createEmissiveWindowTexture(): {
  map: THREE.CanvasTexture;
  emissiveMap: THREE.CanvasTexture;
} {
  const cColor = document.createElement('canvas');
  cColor.width = 256;
  cColor.height = 512;
  const ctxC = cColor.getContext('2d')!;
  ctxC.fillStyle = '#B8C8D8';
  ctxC.fillRect(0, 0, 256, 512);

  const cEmissive = document.createElement('canvas');
  cEmissive.width = 256;
  cEmissive.height = 512;
  const ctxE = cEmissive.getContext('2d')!;
  ctxE.fillStyle = '#000000';
  ctxE.fillRect(0, 0, 256, 512);

  for (let y = 10; y < 502; y += 16) {
    // Subtle architectural floor ledge
    ctxC.fillStyle = 'rgba(255, 255, 255, 0.22)';
    ctxC.fillRect(0, y - 4, 256, 2);

    for (let x = 10; x < 246; x += 14) {
      const r = Math.random();
      ctxC.fillStyle = '#334155';
      ctxC.fillRect(x, y, 8, 9);
      if (r < 0.28) {
        ctxE.fillStyle = '#FFD79A';
        ctxE.fillRect(x, y, 8, 9);
      } else if (r < 0.38) {
        ctxE.fillStyle = '#CFE8FF';
        ctxE.fillRect(x, y, 8, 9);
      }
    }
  }

  const map = new THREE.CanvasTexture(cColor);
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;

  const emissiveMap = new THREE.CanvasTexture(cEmissive);
  emissiveMap.wrapS = THREE.RepeatWrapping;
  emissiveMap.wrapT = THREE.RepeatWrapping;
  emissiveMap.colorSpace = THREE.SRGBColorSpace;

  return { map, emissiveMap };
}

function createGroundNoiseTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#2B3945';
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1600; i++) {
    const x = Math.random() * 256;
    const y = Math.random() * 256;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.03)' : 'rgba(15,23,42,0.08)';
    ctx.fillRect(x, y, 3, 3);
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.03)';
  ctx.lineWidth = 1;
  for (let g = 0; g < 256; g += 32) {
    ctx.beginPath();
    ctx.moveTo(g, 0);
    ctx.lineTo(g, 256);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, g);
    ctx.lineTo(256, g);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(45, 45);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createRadialGlowTexture(inner: string, outer: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export const LoginThreeScene: React.FC<LoginThreeSceneProps> = ({ loginSuccess = false }) => {
  const mountRef = useRef<HTMLDivElement>(null);
  const [webglFailed, setWebglFailed] = useState(false);
  const loginSuccessRef = useRef(loginSuccess);
  loginSuccessRef.current = loginSuccess;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const isMobile = window.innerWidth < 768;
    const isLowEnd =
      isMobile ||
      (typeof navigator !== 'undefined' &&
        navigator.hardwareConcurrency !== undefined &&
        navigator.hardwareConcurrency <= 4);
    const prefersReduced =
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !isMobile,
        alpha: true,
        powerPreference: 'high-performance',
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = !isLowEnd;
    if (!isLowEnd) {
      renderer.shadowMap.type = THREE.PCFShadowMap;
    }

    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const HORIZON_COLOR = '#9DB9CC';
    scene.fog = new THREE.FogExp2(HORIZON_COLOR, 0.0082);

    const camera = new THREE.PerspectiveCamera(
      46,
      window.innerWidth / window.innerHeight,
      0.5,
      450
    );

    // Optional UnrealBloomPass on desktop
    let composer: EffectComposer | null = null;
    if (!isLowEnd) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, camera));
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(window.innerWidth, window.innerHeight),
        0.48,
        0.58,
        0.85
      );
      composer.addPass(bloomPass);
      composer.addPass(new OutputPass());
    }

    // Storm-dusk lighting: lower fill + warm low-angle sun (~28 deg)
    const hemiLight = new THREE.HemisphereLight('#9DB9CC', '#1E293B', 0.45);
    scene.add(hemiLight);

    const sunLight = new THREE.DirectionalLight('#FFD8A8', 1.55);
    sunLight.position.set(78, 42, 54);
    if (!isLowEnd) {
      sunLight.castShadow = true;
      sunLight.shadow.mapSize.set(2048, 2048);
      sunLight.shadow.camera.near = 10;
      sunLight.shadow.camera.far = 260;
      const d = 95;
      sunLight.shadow.camera.left = -d;
      sunLight.shadow.camera.right = d;
      sunLight.shadow.camera.top = d;
      sunLight.shadow.camera.bottom = -d;
      sunLight.shadow.bias = -0.0005;
    }
    scene.add(sunLight);

    // Huge 2200-unit ground plane fading into FogExp2
    const groundTex = createGroundNoiseTexture();
    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(2200, 2200),
      new THREE.MeshLambertMaterial({ map: groundTex })
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = !isLowEnd;
    scene.add(ground);

    // Layered distant silhouette hills / skyline rings
    const hillRing1 = new THREE.Mesh(
      new THREE.CylinderGeometry(240, 250, 14, 48, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#6E869E',
        side: THREE.BackSide,
        transparent: true,
        opacity: 0.45,
      })
    );
    hillRing1.position.y = 6;
    scene.add(hillRing1);

    const hillRing2 = new THREE.Mesh(
      new THREE.CylinderGeometry(330, 345, 24, 48, 1, true),
      new THREE.MeshBasicMaterial({
        color: '#89A3B8',
        side: THREE.BackSide,
        transparent: true,
        opacity: 0.35,
      })
    );
    hillRing2.position.y = 10;
    scene.add(hillRing2);

    // 3x Expanded Irregular City Grid (28x28 blocks spanning ~300x300)
    const gridN = 28;
    const xCoords: number[] = [];
    const zCoords: number[] = [];
    let cx = -135;
    let cz = -135;
    const rngSeed = (i: number) => {
      const s = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
      return s - Math.floor(s);
    };
    for (let i = 0; i < gridN; i++) {
      xCoords.push(cx);
      zCoords.push(cz);
      cx += 8.2 + rngSeed(i + 1) * 3.4;
      cz += 8.2 + rngSeed(i + 47) * 3.4;
    }
    const midX = (xCoords[0] + xCoords[gridN - 1]) / 2;
    const midZ = (zCoords[0] + zCoords[gridN - 1]) / 2;
    for (let i = 0; i < gridN; i++) {
      xCoords[i] -= midX;
      zCoords[i] -= midZ;
    }

    // Wet dark asphalt roads (#3B4654) with specular sheen
    const roadMat = new THREE.MeshPhongMaterial({
      color: '#3B4654',
      specular: '#7A8FA3',
      shininess: 48,
    });
    const interMat = new THREE.MeshPhongMaterial({
      color: '#2F3945',
      specular: '#64748B',
      shininess: 35,
    });
    const dashMat = new THREE.MeshBasicMaterial({ color: '#E2E8F0' });

    const roadWidth = 2.05;
    const spanX = xCoords[gridN - 1] - xCoords[0] + 40;
    const spanZ = zCoords[gridN - 1] - zCoords[0] + 40;

    for (let i = 0; i < gridN; i++) {
      const rz = new THREE.Mesh(new THREE.PlaneGeometry(spanX, roadWidth), roadMat);
      rz.rotation.x = -Math.PI / 2;
      rz.position.set(0, 0.015, zCoords[i]);
      rz.receiveShadow = !isLowEnd;
      scene.add(rz);

      const rx = new THREE.Mesh(new THREE.PlaneGeometry(roadWidth, spanZ), roadMat);
      rx.rotation.x = -Math.PI / 2;
      rx.position.set(xCoords[i], 0.016, 0);
      rx.receiveShadow = !isLowEnd;
      scene.add(rx);
    }

    // Intersections + crosswalk stripes
    const interInst = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(roadWidth * 1.06, roadWidth * 1.06),
      interMat,
      gridN * gridN
    );
    const dummy = new THREE.Object3D();
    let idx = 0;
    for (let ix = 0; ix < gridN; ix++) {
      for (let iz = 0; iz < gridN; iz++) {
        dummy.position.set(xCoords[ix], 0.02, zCoords[iz]);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        interInst.setMatrixAt(idx++, dummy.matrix);
      }
    }
    scene.add(interInst);

    // White lane dashes along roads
    const dashCount = gridN * 40;
    const dashInst = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.95, 0.12),
      dashMat,
      dashCount
    );
    let dIdx = 0;
    for (let i = 0; i < gridN && dIdx < dashCount; i++) {
      for (let s = -125; s <= 125 && dIdx < dashCount; s += 7.5) {
        dummy.position.set(s, 0.024, zCoords[i]);
        dummy.rotation.set(-Math.PI / 2, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        dashInst.setMatrixAt(dIdx++, dummy.matrix);
      }
    }
    dashInst.count = dIdx;
    scene.add(dashInst);

    // Open areas: 4 parks, 1 lake, 1 stadium plaza, 1 construction site, 1 elevated flyover
    const specialCells = new Set<string>();
    const parkCells = [
      { bx: 10, bz: 11 },
      { bx: 16, bz: 9 },
      { bx: 11, bz: 17 },
      { bx: 18, bz: 16 },
    ];
    const parkMat = new THREE.MeshLambertMaterial({ color: '#2F6F55' });
    const treePositions: [number, number][] = [];

    for (const p of parkCells) {
      specialCells.add(`${p.bx},${p.bz}`);
      const px = (xCoords[p.bx] + xCoords[p.bx + 1]) / 2;
      const pz = (zCoords[p.bz] + zCoords[p.bz + 1]) / 2;
      const pw = Math.abs(xCoords[p.bx + 1] - xCoords[p.bx]) - roadWidth - 0.8;
      const pd = Math.abs(zCoords[p.bz + 1] - zCoords[p.bz]) - roadWidth - 0.8;
      const patch = new THREE.Mesh(new THREE.PlaneGeometry(pw, pd), parkMat);
      patch.rotation.x = -Math.PI / 2;
      patch.position.set(px, 0.025, pz);
      scene.add(patch);
      for (let t = 0; t < 7; t++) {
        treePositions.push([
          px + (rngSeed(t * 7 + p.bx) - 0.5) * pw * 0.72,
          pz + (rngSeed(t * 13 + p.bz) - 0.5) * pd * 0.72,
        ]);
      }
    }

    // Shimmering lake across 2x2 cells
    const lakeX = (xCoords[15] + xCoords[17]) / 2;
    const lakeZ = (zCoords[14] + zCoords[16]) / 2;
    ['15,14', '16,14', '15,15', '16,15'].forEach((k) => specialCells.add(k));
    const lakeMat = new THREE.MeshPhongMaterial({
      color: '#4E7A9E',
      emissive: '#38BDF8',
      emissiveIntensity: 0.1,
      shininess: 90,
      transparent: true,
      opacity: 0.92,
    });
    const lakeMesh = new THREE.Mesh(new THREE.CircleGeometry(9.5, 32), lakeMat);
    lakeMesh.rotation.x = -Math.PI / 2;
    lakeMesh.position.set(lakeX, 0.03, lakeZ);
    scene.add(lakeMesh);

    // Stadium / Plaza
    const stadCell = { bx: 9, bz: 15 };
    specialCells.add(`${stadCell.bx},${stadCell.bz}`);
    const stadX = (xCoords[stadCell.bx] + xCoords[stadCell.bx + 1]) / 2;
    const stadZ = (zCoords[stadCell.bz] + zCoords[stadCell.bz + 1]) / 2;
    const stadRing = new THREE.Mesh(
      new THREE.TorusGeometry(3.2, 0.65, 10, 28),
      new THREE.MeshLambertMaterial({ color: '#7E92A6' })
    );
    stadRing.rotation.x = Math.PI / 2;
    stadRing.position.set(stadX, 0.65, stadZ);
    scene.add(stadRing);

    // Construction site (crane + cargo boxes)
    const constCell = { bx: 17, bz: 12 };
    specialCells.add(`${constCell.bx},${constCell.bz}`);
    const constX = (xCoords[constCell.bx] + xCoords[constCell.bx + 1]) / 2;
    const constZ = (zCoords[constCell.bz] + zCoords[constCell.bz + 1]) / 2;
    const craneMat = new THREE.MeshLambertMaterial({ color: '#F59E0B' });
    const craneMast = new THREE.Mesh(new THREE.BoxGeometry(0.4, 12, 0.4), craneMat);
    craneMast.position.set(constX, 6, constZ);
    const craneBoom = new THREE.Mesh(new THREE.BoxGeometry(7.5, 0.35, 0.35), craneMat);
    craneBoom.position.set(constX + 1.5, 11.8, constZ);
    scene.add(craneMast, craneBoom);

    // Elevated Flyover spanning across central avenue
    const flyY = 3.2;
    const flyZ = zCoords[13];
    const flyoverDeck = new THREE.Mesh(
      new THREE.BoxGeometry(72, 0.45, 2.2),
      new THREE.MeshPhongMaterial({ color: '#4B5968', specular: '#94A3B8', shininess: 40 })
    );
    flyoverDeck.position.set(0, flyY, flyZ);
    flyoverDeck.castShadow = !isLowEnd;
    scene.add(flyoverDeck);
    for (let px = -30; px <= 30; px += 15) {
      const pier = new THREE.Mesh(
        new THREE.BoxGeometry(0.8, flyY, 0.9),
        new THREE.MeshLambertMaterial({ color: '#5A6B7C' })
      );
      pier.position.set(px, flyY / 2, flyZ);
      scene.add(pier);
    }

    // Flooded low-lying intersection (ix=12, iz=13)
    const floodNode = { ix: 12, iz: 13 };
    const floodX = xCoords[floodNode.ix];
    const floodZ = zCoords[floodNode.iz];
    const floodPatch = new THREE.Mesh(
      new THREE.CircleGeometry(2.8, 24),
      new THREE.MeshBasicMaterial({ color: '#38BDF8', transparent: true, opacity: 0.42 })
    );
    floodPatch.rotation.x = -Math.PI / 2;
    floodPatch.position.set(floodX, 0.038, floodZ);
    scene.add(floodPatch);

    const rippleMat = new THREE.MeshBasicMaterial({
      color: '#38BDF8',
      transparent: true,
      opacity: 0.65,
      side: THREE.DoubleSide,
    });
    const rippleRing = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.48, 28), rippleMat);
    rippleRing.rotation.x = -Math.PI / 2;
    rippleRing.position.set(floodX, 0.042, floodZ);
    scene.add(rippleRing);

    const floodGlowRed = new THREE.Mesh(
      new THREE.PlaneGeometry(7.0, roadWidth * 1.15),
      new THREE.MeshBasicMaterial({ color: '#EF4444', transparent: true, opacity: 0.48 })
    );
    floodGlowRed.rotation.x = -Math.PI / 2;
    floodGlowRed.position.set(floodX, 0.028, floodZ);
    scene.add(floodGlowRed);

    const floodGlowAmber = new THREE.Mesh(
      new THREE.PlaneGeometry(roadWidth * 1.15, 7.2),
      new THREE.MeshBasicMaterial({ color: '#F59E0B', transparent: true, opacity: 0.42 })
    );
    floodGlowAmber.rotation.x = -Math.PI / 2;
    floodGlowAmber.position.set(floodX, 0.027, floodZ);
    scene.add(floodGlowAmber);

    // Glowing green emergency corridor to hospital marker
    const hospGrid = { ix: 16, iz: 11 };
    const hospX = xCoords[hospGrid.ix];
    const hospZ = zCoords[hospGrid.iz];
    const routePts = [
      new THREE.Vector3(xCoords[9], 0.06, zCoords[17]),
      new THREE.Vector3(xCoords[14], 0.06, zCoords[17]),
      new THREE.Vector3(xCoords[14], 0.06, zCoords[11]),
      new THREE.Vector3(hospX, 0.06, hospZ),
    ];
    for (let s = 0; s < routePts.length - 1; s++) {
      const a = routePts[s];
      const b = routePts[s + 1];
      const len = a.distanceTo(b);
      const seg = new THREE.Mesh(
        new THREE.PlaneGeometry(
          Math.abs(a.x - b.x) > 0.1 ? len : 0.55,
          Math.abs(a.z - b.z) > 0.1 ? len : 0.55
        ),
        new THREE.MeshBasicMaterial({ color: '#22C55E', transparent: true, opacity: 0.9 })
      );
      seg.rotation.x = -Math.PI / 2;
      seg.position.set((a.x + b.x) / 2, 0.05, (a.z + b.z) / 2);
      scene.add(seg);
    }

    // Hospital 3D marker
    const hospMarker = new THREE.Group();
    const hospDisc = new THREE.Mesh(
      new THREE.CylinderGeometry(1.1, 1.1, 0.45, 20),
      new THREE.MeshBasicMaterial({ color: '#FFFFFF' })
    );
    const crossMat = new THREE.MeshBasicMaterial({ color: '#EF4444' });
    hospMarker.add(
      hospDisc,
      new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.52, 0.32), crossMat),
      new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.52, 1.1), crossMat)
    );
    hospMarker.position.set(hospX + 2.1, 0.3, hospZ - 2.1);
    scene.add(hospMarker);

    // District-Based Buildings (40-50% reduced density so roads & traffic clearly show)
    interface BSpec {
      x: number;
      z: number;
      w: number;
      d: number;
      h: number;
      rotY: number;
      color: THREE.Color;
      isLandmark: boolean;
      sloped: boolean;
    }
    const bSpecs: BSpec[] = [];
    const landmarkTowers: BSpec[] = [];

    for (let ix = 0; ix < gridN - 1; ix++) {
      for (let iz = 0; iz < gridN - 1; iz++) {
        if (specialCells.has(`${ix},${iz}`)) continue;
        const bx1 = xCoords[ix] + roadWidth * 0.72;
        const bx2 = xCoords[ix + 1] - roadWidth * 0.72;
        const bz1 = zCoords[iz] + roadWidth * 0.72;
        const bz2 = zCoords[iz + 1] - roadWidth * 0.72;
        const cellW = bx2 - bx1;
        const cellD = bz2 - bz1;
        if (cellW < 2.2 || cellD < 2.2) continue;

        const centerX = (bx1 + bx2) / 2;
        const centerZ = (bz1 + bz2) / 2;
        const dist = Math.hypot(centerX, centerZ);

        // Density probability: sparser overall (~45-55% coverage)
        const fillChance = dist < 38 ? 0.78 : dist < 85 ? 0.52 : 0.34;
        if (rngSeed(ix * 41 + iz * 23) > fillChance) {
          if (rngSeed(ix * 13 + iz * 7) < 0.25) {
            treePositions.push([centerX, centerZ]);
          }
          continue;
        }

        // Downtown core landmark towers (6-8 tall landmarks)
        const isLandmark =
          dist < 34 && rngSeed(ix * 97 + iz * 53) > 0.78 && landmarkTowers.length < 7;

        const count = isLandmark ? 1 : dist < 75 ? 2 : 1;
        for (let k = 0; k < count; k++) {
          const r = rngSeed(ix * 31 + iz * 17 + k * 19);
          const w = isLandmark ? cellW * 0.68 : cellW * (0.42 + r * 0.24);
          const d = isLandmark ? cellD * 0.68 : cellD * (0.42 + r * 0.24);
          const px = count === 1 ? centerX : centerX + (k === 0 ? -cellW * 0.22 : cellW * 0.22);
          const pz = count === 1 ? centerZ : centerZ + (k === 0 ? -cellD * 0.18 : cellD * 0.18);

          const h = isLandmark
            ? 19 + r * 9
            : dist < 38
            ? 7 + r * 8
            : dist < 85
            ? 3.5 + r * 5.5
            : 1.8 + r * 2.5;

          const col = new THREE.Color('#7E92A6').lerp(new THREE.Color('#4A5D70'), r);
          const spec: BSpec = {
            x: px,
            z: pz,
            w,
            d,
            h,
            rotY: isLandmark ? 0 : (r - 0.5) * 0.16,
            color: col,
            isLandmark,
            sloped: !isLandmark && dist > 75 && r > 0.55,
          };
          bSpecs.push(spec);
          if (isLandmark) landmarkTowers.push(spec);
        }
      }
    }

    // Trees InstancedMesh
    const treeInst = new THREE.InstancedMesh(
      new THREE.ConeGeometry(0.75, 2.1, 6),
      new THREE.MeshLambertMaterial({ color: '#2E7D5B' }),
      Math.max(1, treePositions.length)
    );
    treePositions.forEach(([tx, tz], i) => {
      dummy.position.set(tx, 1.05, tz);
      dummy.rotation.set(0, i * 0.7, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      treeInst.setMatrixAt(i, dummy.matrix);
    });
    scene.add(treeInst);

    // Buildings InstancedMesh with emissive windows + architectural setbacks & rooftops
    const { map: winMap, emissiveMap: winEmissive } = createEmissiveWindowTexture();
    const bldgMat = new THREE.MeshLambertMaterial({
      map: winMap,
      emissive: new THREE.Color('#FFFFFF'),
      emissiveMap: winEmissive,
      emissiveIntensity: 0.9,
    });
    const bldgInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      bldgMat,
      bSpecs.length
    );
    bldgInst.castShadow = !isLowEnd;
    bldgInst.receiveShadow = !isLowEnd;

    const roofInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 0.14, 1),
      new THREE.MeshLambertMaterial({ color: '#CBD5E1' }),
      bSpecs.length
    );

    const tierSpecs = bSpecs.filter((b) => b.h > 6.5);
    const tierInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(1, 1, 1),
      new THREE.MeshLambertMaterial({ color: '#94A8BC' }),
      Math.max(1, tierSpecs.length)
    );

    bSpecs.forEach((b, i) => {
      dummy.position.set(b.x, b.h / 2, b.z);
      dummy.rotation.set(0, b.rotY, 0);
      dummy.scale.set(b.w, b.h, b.d);
      dummy.updateMatrix();
      bldgInst.setMatrixAt(i, dummy.matrix);
      bldgInst.setColorAt(i, b.color);

      dummy.position.set(b.x, b.h + 0.07, b.z);
      dummy.rotation.set(0, b.rotY, 0);
      dummy.scale.set(b.w * 0.98, 1, b.d * 0.98);
      dummy.updateMatrix();
      roofInst.setMatrixAt(i, dummy.matrix);
    });
    tierSpecs.forEach((b, i) => {
      const th = b.isLandmark ? 2.4 : 1.1;
      dummy.position.set(b.x, b.h + th / 2 + 0.12, b.z);
      dummy.rotation.set(0, b.rotY, 0);
      dummy.scale.set(b.w * 0.58, th, b.d * 0.58);
      dummy.updateMatrix();
      tierInst.setMatrixAt(i, dummy.matrix);
    });
    if (bldgInst.instanceColor) bldgInst.instanceColor.needsUpdate = true;
    scene.add(bldgInst, roofInst, tierInst);

    // Landmark tower vertical cyan LED strips & blinking red aviation lights
    const aviationLights: THREE.Mesh[] = [];
    const ledMat = new THREE.MeshBasicMaterial({ color: '#38BDF8' });
    const beaconGroup = new THREE.Group();
    landmarkTowers.forEach((t, i) => {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(0.16, t.h * 0.9, 0.16), ledMat);
      strip.position.set(t.x + t.w * 0.48, t.h * 0.5, t.z + t.d * 0.48);
      scene.add(strip);

      const av = new THREE.Mesh(
        new THREE.SphereGeometry(0.24, 8, 8),
        new THREE.MeshBasicMaterial({ color: '#FF3B30' })
      );
      av.position.set(t.x, t.h + 0.6, t.z);
      scene.add(av);
      aviationLights.push(av);

      if (i === 0) {
        const beam = new THREE.Mesh(
          new THREE.ConeGeometry(1.2, 8, 12, 1, true),
          new THREE.MeshBasicMaterial({
            color: '#38BDF8',
            transparent: true,
            opacity: 0.25,
            side: THREE.DoubleSide,
          })
        );
        beam.rotation.z = Math.PI / 2.2;
        beaconGroup.position.set(t.x, t.h + 0.8, t.z);
        beaconGroup.add(beam);
        scene.add(beaconGroup);
      }
    });

    // Street lights along central avenues (InstancedMesh + cheap additive road pools)
    const lampCoords: [number, number][] = [];
    for (let ix = 7; ix <= 20; ix += 2) {
      for (let iz = 7; iz <= 20; iz += 2) {
        lampCoords.push([xCoords[ix] + roadWidth * 0.58, zCoords[iz] + roadWidth * 0.58]);
      }
    }
    const lampInst = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.16, 6, 6),
      new THREE.MeshBasicMaterial({ color: '#FFE4B5' }),
      lampCoords.length
    );
    const poolTex = createRadialGlowTexture('rgba(255, 228, 181, 0.45)', 'rgba(255, 228, 181, 0)');
    const poolInst = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(3.2, 3.2),
      new THREE.MeshBasicMaterial({
        map: poolTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      lampCoords.length
    );
    lampCoords.forEach(([lx, lz], i) => {
      dummy.position.set(lx, 2.2, lz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      lampInst.setMatrixAt(i, dummy.matrix);

      dummy.position.set(lx - 0.5, 0.032, lz - 0.5);
      dummy.rotation.set(-Math.PI / 2, 0, 0);
      dummy.updateMatrix();
      poolInst.setMatrixAt(i, dummy.matrix);
    });
    scene.add(lampInst, poolInst);

    // 148 Multi-Part Instanced Vehicles (chassis + cabin + headlights + taillights + road beam)
    const vehicleCount = 148;
    const vehInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.78, 0.28, 1.48),
      new THREE.MeshPhongMaterial({ color: '#FFFFFF', shininess: 65, specular: '#CBD5E1' }),
      vehicleCount
    );
    const cabinInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.64, 0.24, 0.8),
      new THREE.MeshPhongMaterial({ color: '#1E293B', shininess: 90, specular: '#94A3B8' }),
      vehicleCount
    );
    const headInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.56, 0.11, 0.1),
      new THREE.MeshBasicMaterial({ color: '#FEF08A' }),
      vehicleCount
    );
    const tailInst = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.56, 0.11, 0.1),
      new THREE.MeshBasicMaterial({ color: '#FF3B30' }),
      vehicleCount
    );
    const beamTex = createRadialGlowTexture('rgba(254, 240, 138, 0.36)', 'rgba(254, 240, 138, 0)');
    const headBeamInst = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1.4, 2.2),
      new THREE.MeshBasicMaterial({
        map: beamTex,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
      vehicleCount
    );
    scene.add(vehInst, cabinInst, headInst, tailInst, headBeamInst);

    interface SimVehicle {
      ix: number;
      iz: number;
      tx: number;
      tz: number;
      t: number;
      speed: number;
      maxSpeed: number;
      wait: number;
      isAmbulance: boolean;
      isBus: boolean;
      onFlyover: boolean;
      flyX: number;
      flyDir: 1 | -1;
      color: THREE.Color;
    }

    const carPalette = [
      new THREE.Color('#38BDF8'),
      new THREE.Color('#94A3B8'),
      new THREE.Color('#14B8A6'),
      new THREE.Color('#F59E0B'),
      new THREE.Color('#E2E8F0'),
    ];

    const pickNextNode = (ix: number, iz: number, prevIx: number, prevIz: number) => {
      const dirs = [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ];
      const valid = dirs
        .map(([dx, dz]) => [ix + dx, iz + dz])
        .filter(([nx, nz]) => {
          if (nx < 3 || nx >= gridN - 3 || nz < 3 || nz >= gridN - 3) return false;
          if (nx === floodNode.ix && nz === floodNode.iz) return false;
          return true;
        });
      const nonBack = valid.filter(([nx, nz]) => nx !== prevIx || nz !== prevIz);
      const pool = nonBack.length > 0 ? nonBack : valid;
      if (pool.length === 0) return [ix, iz];
      return pool[Math.floor(Math.random() * pool.length)];
    };

    const simVehicles: SimVehicle[] = Array.from({ length: vehicleCount }, (_, i) => {
      const onFlyover = i >= vehicleCount - 8;
      let ix = 4 + Math.floor(Math.random() * (gridN - 8));
      let iz = 4 + Math.floor(Math.random() * (gridN - 8));
      if (ix === floodNode.ix && iz === floodNode.iz) ix += 1;
      const [tx, tz] = pickNextNode(ix, iz, ix, iz);
      const isAmbulance = !onFlyover && i < 8;
      const isBus = !onFlyover && !isAmbulance && i < 20;
      return {
        ix,
        iz,
        tx,
        tz,
        t: Math.random(),
        speed: 0.5,
        maxSpeed: isAmbulance ? 1.25 : isBus ? 0.7 : 0.9 + Math.random() * 0.4,
        wait: 0,
        isAmbulance,
        isBus,
        onFlyover,
        flyX: (Math.random() - 0.5) * 68,
        flyDir: i % 2 === 0 ? 1 : -1,
        color: isAmbulance
          ? new THREE.Color('#FFFFFF')
          : isBus
          ? new THREE.Color('#0B5FFF')
          : carPalette[i % carPalette.length],
      };
    });

    simVehicles.forEach((v, i) => vehInst.setColorAt(i, v.color));
    if (vehInst.instanceColor) vehInst.instanceColor.needsUpdate = true;

    // Subtle rain streaks
    let rainLines: THREE.LineSegments | null = null;
    const rainCount = 260;
    const rainPositions = new Float32Array(rainCount * 6);
    if (!prefersReduced) {
      for (let i = 0; i < rainCount; i++) {
        const rx = (Math.random() - 0.5) * 110;
        const ry = Math.random() * 40;
        const rz = (Math.random() - 0.5) * 110;
        rainPositions[i * 6] = rx;
        rainPositions[i * 6 + 1] = ry;
        rainPositions[i * 6 + 2] = rz;
        rainPositions[i * 6 + 3] = rx - 0.2;
        rainPositions[i * 6 + 4] = ry - 1.2;
        rainPositions[i * 6 + 5] = rz;
      }
      const rainGeo = new THREE.BufferGeometry();
      rainGeo.setAttribute('position', new THREE.BufferAttribute(rainPositions, 3));
      rainLines = new THREE.LineSegments(
        rainGeo,
        new THREE.LineBasicMaterial({ color: '#E0F2FE', transparent: true, opacity: 0.25 })
      );
      scene.add(rainLines);
    }

    // Slow drifting storm clouds
    const clouds: THREE.Group[] = [];
    const cloudMat = new THREE.MeshBasicMaterial({
      color: '#CBD5E1',
      transparent: true,
      opacity: 0.42,
    });
    for (let c = 0; c < 6; c++) {
      const grp = new THREE.Group();
      for (let p = 0; p < 3; p++) {
        const puff = new THREE.Mesh(new THREE.SphereGeometry(4 + p, 10, 10), cloudMat);
        puff.position.set(p * 4 - 4, 0, 0);
        puff.scale.set(1.6, 0.45, 1.0);
        grp.add(puff);
      }
      grp.position.set(-90 + c * 36, 42 + (c % 2) * 5, -50 + c * 18);
      scene.add(grp);
      clouds.push(grp);
    }

    let targetMouseX = 0;
    let targetMouseY = 0;
    const onMouseMove = (e: MouseEvent) => {
      targetMouseX = (e.clientX / window.innerWidth - 0.5) * 2;
      targetMouseY = (e.clientY / window.innerHeight - 0.5) * 2;
    };
    window.addEventListener('mousemove', onMouseMove);

    const onResize = () => {
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(window.innerWidth, window.innerHeight);
      composer?.setSize(window.innerWidth, window.innerHeight);
    };
    window.addEventListener('resize', onResize);

    let isHidden = document.hidden;
    const onVisibility = () => {
      isHidden = document.hidden;
    };
    document.addEventListener('visibilitychange', onVisibility);

    let rafId = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let orbitAngle = 0.65;
    let flySuccessT = 0;

    const updateScene = (dt: number) => {
      elapsed += dt;

      // 2s fly-in -> slow orbit (~1.3 deg/s) bounded inside city -> forward fly-in on loginSuccess
      const flyIn = prefersReduced ? 1 : Math.min(1, elapsed / 2.0);
      const easedFly = 1 - Math.pow(1 - flyIn, 3);
      if (!prefersReduced) orbitAngle += dt * 0.022;
      if (loginSuccessRef.current && !prefersReduced) {
        flySuccessT = Math.min(1, flySuccessT + dt * 1.4);
      }

      const radius = (64 - easedFly * 18) * (1 - flySuccessT * 0.55);
      const height = (40 - easedFly * 13) * (1 - flySuccessT * 0.45);
      camera.position.set(
        Math.cos(orbitAngle) * radius + targetMouseX * 2.2,
        height,
        Math.sin(orbitAngle) * radius + targetMouseY * 2.2
      );
      camera.lookAt(0, 1.5 + flySuccessT * 2, 0);

      // Subtle window & beacon animations
      bldgMat.emissiveIntensity = 0.88 + 0.14 * Math.sin(elapsed * 1.1);
      lakeMat.emissiveIntensity = 0.08 + 0.06 * Math.sin(elapsed * 1.7);
      const ripplePhase = (elapsed * 0.7) % 1;
      rippleRing.scale.setScalar(0.8 + ripplePhase * 1.7);
      rippleMat.opacity = 0.62 * (1 - ripplePhase);
      beaconGroup.rotation.y += dt * 1.2;

      aviationLights.forEach((av, i) => {
        (av.material as THREE.MeshBasicMaterial).color.setHex(
          Math.sin(elapsed * 3.5 + i) > 0.2 ? 0xff3b30 : 0x450a0a
        );
      });

      for (const c of clouds) {
        c.position.x += dt * 0.7;
        if (c.position.x > 110) c.position.x = -110;
      }

      // Vehicles
      for (let i = 0; i < vehicleCount; i++) {
        const v = simVehicles[i];
        let vx = 0;
        let vy = 0.2;
        let vz = 0;
        let angle = 0;

        if (v.onFlyover) {
          if (!prefersReduced) {
            v.flyX += v.flyDir * dt * 7.5;
            if (v.flyX > 34) v.flyX = -34;
            if (v.flyX < -34) v.flyX = 34;
          }
          vx = v.flyX;
          vy = flyY + 0.42;
          vz = flyZ + (v.flyDir > 0 ? 0.45 : -0.45);
          angle = v.flyDir > 0 ? Math.PI / 2 : -Math.PI / 2;
        } else {
          if (!prefersReduced) {
            if (v.wait > 0) {
              v.wait -= dt;
            } else {
              const nearJunc = v.t > 0.85 || v.t < 0.15;
              const tgt = nearJunc ? v.maxSpeed * 0.55 : v.maxSpeed;
              v.speed += (tgt - v.speed) * Math.min(1, dt * 4);
              v.t += v.speed * dt * 0.34;
              if (v.t >= 1) {
                const pIx = v.ix;
                const pIz = v.iz;
                v.ix = v.tx;
                v.iz = v.tz;
                const [nx, nz] = pickNextNode(v.ix, v.iz, pIx, pIz);
                v.tx = nx;
                v.tz = nz;
                v.t = 0;
                if (Math.random() < 0.15) v.wait = 0.35 + Math.random() * 0.5;
              }
            }
          }
          const ax = xCoords[v.ix];
          const az = zCoords[v.iz];
          const bx = xCoords[v.tx];
          const bz = zCoords[v.tz];
          angle = Math.atan2(bx - ax, bz - az);
          const laneOff = 0.34;
          vx = ax + (bx - ax) * v.t + Math.cos(angle) * laneOff;
          vz = az + (bz - az) * v.t - Math.sin(angle) * laneOff;
          vy = v.isBus ? 0.3 : 0.2;
        }

        dummy.position.set(vx, vy, vz);
        dummy.rotation.set(0, angle, 0);
        dummy.scale.set(1, v.isBus ? 1.55 : 1, v.isBus ? 1.7 : 1);
        dummy.updateMatrix();
        vehInst.setMatrixAt(i, dummy.matrix);

        // Cabin / roof top
        dummy.position.set(
          vx - Math.sin(angle) * 0.08,
          vy + (v.isBus ? 0.36 : 0.23),
          vz - Math.cos(angle) * 0.08
        );
        dummy.rotation.set(0, angle, 0);
        dummy.scale.set(v.isBus ? 1.05 : 1, v.isBus ? 1.2 : 1, v.isBus ? 1.85 : 1);
        dummy.updateMatrix();
        cabinInst.setMatrixAt(i, dummy.matrix);

        const lenOff = v.isBus ? 1.15 : 0.74;
        dummy.position.set(vx + Math.sin(angle) * lenOff, vy, vz + Math.cos(angle) * lenOff);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        headInst.setMatrixAt(i, dummy.matrix);

        dummy.position.set(vx - Math.sin(angle) * lenOff, vy, vz - Math.cos(angle) * lenOff);
        dummy.updateMatrix();
        tailInst.setMatrixAt(i, dummy.matrix);

        // Wet road headlight pool in front of vehicle
        dummy.position.set(
          vx + Math.sin(angle) * (lenOff + 1.0),
          v.onFlyover ? flyY + 0.25 : 0.034,
          vz + Math.cos(angle) * (lenOff + 1.0)
        );
        dummy.rotation.set(-Math.PI / 2, 0, -angle);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        headBeamInst.setMatrixAt(i, dummy.matrix);

        if (v.isAmbulance) {
          const flash = Math.sin(elapsed * 10 + i) > 0;
          cabinInst.setColorAt(
            i,
            new THREE.Color(flash ? '#EF4444' : '#38BDF8')
          );
        } else {
          cabinInst.setColorAt(i, new THREE.Color(v.isBus ? '#1E3A8A' : '#0F172A'));
        }
      }
      vehInst.instanceMatrix.needsUpdate = true;
      cabinInst.instanceMatrix.needsUpdate = true;
      headInst.instanceMatrix.needsUpdate = true;
      tailInst.instanceMatrix.needsUpdate = true;
      headBeamInst.instanceMatrix.needsUpdate = true;
      if (vehInst.instanceColor) vehInst.instanceColor.needsUpdate = true;
      if (cabinInst.instanceColor) cabinInst.instanceColor.needsUpdate = true;

      if (rainLines) {
        const pos = rainLines.geometry.getAttribute('position') as THREE.BufferAttribute;
        const arr = pos.array as Float32Array;
        for (let i = 0; i < rainCount; i++) {
          arr[i * 6 + 1] -= dt * 24;
          arr[i * 6 + 4] -= dt * 24;
          if (arr[i * 6 + 1] < 0) {
            const ry = 36 + Math.random() * 6;
            arr[i * 6 + 1] = ry;
            arr[i * 6 + 4] = ry - 1.2;
          }
        }
        pos.needsUpdate = true;
      }
    };

    const draw = () => {
      if (composer) composer.render();
      else renderer.render(scene, camera);
    };

    updateScene(0.016);
    draw();

    if (!prefersReduced) {
      const animate = (now: number) => {
        rafId = requestAnimationFrame(animate);
        if (isHidden) {
          lastTime = now;
          return;
        }
        const dt = Math.min(0.05, (now - lastTime) / 1000);
        lastTime = now;
        updateScene(dt);
        draw();
      };
      rafId = requestAnimationFrame(animate);
    }

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('resize', onResize);
      document.removeEventListener('visibilitychange', onVisibility);
      composer?.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglFailed) {
    return (
      <div
        className="fixed inset-0 z-0 pointer-events-none"
        style={{
          background: 'linear-gradient(180deg, #3A6EA5 0%, #9DB9CC 60%, #2B3945 100%)',
        }}
        aria-hidden="true"
      />
    );
  }

  return (
    <div
      ref={mountRef}
      className="fixed inset-0 z-0 pointer-events-none"
      style={{
        background: 'linear-gradient(180deg, #3A6EA5 0%, #9DB9CC 58%, #2B3945 100%)',
      }}
      aria-hidden="true"
    />
  );
};
