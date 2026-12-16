import React, { useEffect, useRef } from 'react';

interface BuildingSpec {
  gx: number; // grid x [-4..4]
  gz: number; // depth z [0.15..1.0]
  w: number;
  h: number;
  shade: 'white' | 'slate' | 'sky';
  isLandmark?: boolean;
}

interface VehicleSpec {
  laneY: number; // normalized street depth [0.42..0.92]
  dir: 1 | -1;
  x: number;
  speed: number;
  kind: 'ambulance' | 'car_blue' | 'car_teal' | 'car_amber';
}

const BUILDINGS: BuildingSpec[] = [
  // Back row (horizon)
  { gx: -4.2, gz: 0.25, w: 120, h: 190, shade: 'slate' },
  { gx: -2.9, gz: 0.22, w: 140, h: 250, shade: 'sky', isLandmark: true },
  { gx: -1.6, gz: 0.26, w: 110, h: 165, shade: 'white' },
  { gx: 1.5, gz: 0.24, w: 130, h: 230, shade: 'sky', isLandmark: true },
  { gx: 2.9, gz: 0.27, w: 125, h: 185, shade: 'white' },
  { gx: 4.1, gz: 0.23, w: 115, h: 210, shade: 'slate' },
  // Midground close-up blocks
  { gx: -3.6, gz: 0.48, w: 150, h: 220, shade: 'white', isLandmark: true },
  { gx: -2.0, gz: 0.45, w: 135, h: 170, shade: 'slate' },
  { gx: 2.1, gz: 0.46, w: 145, h: 195, shade: 'white' },
  { gx: 3.6, gz: 0.49, w: 155, h: 245, shade: 'sky', isLandmark: true },
  // Foreground flanking towers (close to ground at 60° angle)
  { gx: -3.3, gz: 0.78, w: 185, h: 260, shade: 'sky', isLandmark: true },
  { gx: 3.4, gz: 0.76, w: 180, h: 240, shade: 'white', isLandmark: true },
];

export const LoginCityScene: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const prefersReduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    const resize = () => {
      canvas.width = window.innerWidth;
      canvas.height = window.innerHeight;
    };
    resize();
    window.addEventListener('resize', resize);

    const vehicles: VehicleSpec[] = [
      { laneY: 0.56, dir: 1, x: 0.1, speed: 0.08, kind: 'ambulance' },
      { laneY: 0.60, dir: -1, x: 0.75, speed: 0.09, kind: 'car_blue' },
      { laneY: 0.68, dir: 1, x: 0.42, speed: 0.11, kind: 'car_teal' },
      { laneY: 0.73, dir: -1, x: 0.2, speed: 0.075, kind: 'car_amber' },
      { laneY: 0.80, dir: 1, x: 0.62, speed: 0.12, kind: 'car_blue' },
      { laneY: 0.85, dir: -1, x: 0.9, speed: 0.10, kind: 'ambulance' },
      { laneY: 0.91, dir: 1, x: 0.3, speed: 0.13, kind: 'car_teal' },
    ];

    const drops = Array.from({ length: 110 }, () => ({
      x: Math.random() * window.innerWidth,
      y: Math.random() * window.innerHeight,
      len: 12 + Math.random() * 14,
      vy: 9 + Math.random() * 6,
      vx: -1.6,
    }));

    let rafId = 0;
    let last = performance.now();

    const draw3DBuilding = (
      cx: number,
      baseY: number,
      bw: number,
      bh: number,
      shade: BuildingSpec['shade'],
      isLandmark?: boolean
    ) => {
      const sideW = bw * 0.28;
      const roofH = bw * 0.14;

      const frontColor =
        shade === 'white' ? '#FFFFFF' : shade === 'sky' ? '#E0F2FE' : '#F1F5F9';
      const sideColor =
        shade === 'white' ? '#CBD5E1' : shade === 'sky' ? '#BAE6FD' : '#CBD5E1';
      const roofColor = isLandmark ? '#FFFFFF' : '#F8FAFC';

      // Soft cast shadow on ground
      ctx.fillStyle = 'rgba(11, 42, 74, 0.08)';
      ctx.beginPath();
      ctx.moveTo(cx, baseY);
      ctx.lineTo(cx + bw + sideW * 1.4, baseY);
      ctx.lineTo(cx + bw + sideW * 1.8, baseY - 14);
      ctx.lineTo(cx + sideW * 0.4, baseY - 14);
      ctx.closePath();
      ctx.fill();

      // Front face
      ctx.fillStyle = frontColor;
      ctx.fillRect(cx, baseY - bh, bw, bh);

      // Right 3D extruded side face (60° angle depth)
      ctx.fillStyle = sideColor;
      ctx.beginPath();
      ctx.moveTo(cx + bw, baseY - bh);
      ctx.lineTo(cx + bw + sideW, baseY - bh - roofH);
      ctx.lineTo(cx + bw + sideW, baseY - roofH);
      ctx.lineTo(cx + bw, baseY);
      ctx.closePath();
      ctx.fill();

      // Lighter rooftop
      ctx.fillStyle = roofColor;
      ctx.beginPath();
      ctx.moveTo(cx, baseY - bh);
      ctx.lineTo(cx + sideW, baseY - bh - roofH);
      ctx.lineTo(cx + bw + sideW, baseY - bh - roofH);
      ctx.lineTo(cx + bw, baseY - bh);
      ctx.closePath();
      ctx.fill();

      // Subtle architectural window bands
      ctx.fillStyle = 'rgba(56, 189, 248, 0.22)';
      const rows = Math.floor(bh / 22);
      for (let r = 1; r < rows; r++) {
        ctx.fillRect(cx + 10, baseY - bh + r * 20, bw - 20, 6);
      }

      // Crisp edge highlight
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.75)';
      ctx.lineWidth = 1;
      ctx.strokeRect(cx, baseY - bh, bw, bh);
    };

    const drawVehicle = (v: VehicleSpec, w: number, h: number) => {
      const y = h * v.laneY;
      const scale = 0.65 + (v.laneY - 0.5) * 1.1;
      const vw = (v.kind === 'ambulance' ? 46 : 36) * scale;
      const vh = 18 * scale;
      const x = v.x * (w + 140) - 70;

      // Ground shadow
      ctx.fillStyle = 'rgba(11, 42, 74, 0.16)';
      ctx.beginPath();
      ctx.ellipse(x + vw / 2, y + vh * 0.85, vw * 0.52, 4 * scale, 0, 0, Math.PI * 2);
      ctx.fill();

      // Vehicle body
      const bodyColor =
        v.kind === 'ambulance'
          ? '#FFFFFF'
          : v.kind === 'car_blue'
          ? '#0B5FFF'
          : v.kind === 'car_teal'
          ? '#14B8A6'
          : '#F59E0B';

      ctx.fillStyle = bodyColor;
      ctx.beginPath();
      ctx.roundRect(x, y, vw, vh, 5 * scale);
      ctx.fill();

      // Cabin / windshield
      ctx.fillStyle = v.kind === 'ambulance' ? '#38BDF8' : 'rgba(255,255,255,0.82)';
      ctx.beginPath();
      ctx.roundRect(x + vw * 0.18, y - vh * 0.42, vw * 0.58, vh * 0.52, 4 * scale);
      ctx.fill();

      // Ambulance red cross / beacon
      if (v.kind === 'ambulance') {
        ctx.fillStyle = '#EF4444';
        ctx.fillRect(x + vw * 0.44, y + vh * 0.25, 6 * scale, 2.2 * scale);
        ctx.fillRect(x + vw * 0.48, y + vh * 0.12, 2.2 * scale, 6 * scale);
      }
    };

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      const w = canvas.width;
      const h = canvas.height;
      const horizonY = h * 0.42;

      // Daylight sky gradient (#9ED8FF -> #EAF6FF)
      const skyGrad = ctx.createLinearGradient(0, 0, 0, horizonY);
      skyGrad.addColorStop(0, '#9ED8FF');
      skyGrad.addColorStop(1, '#EAF6FF');
      ctx.fillStyle = skyGrad;
      ctx.fillRect(0, 0, w, horizonY);

      // Ground & 60° perspective avenue plane
      const groundGrad = ctx.createLinearGradient(0, horizonY, 0, h);
      groundGrad.addColorStop(0, '#E2E8F0');
      groundGrad.addColorStop(0.25, '#CBD5E1');
      groundGrad.addColorStop(1, '#94A3B8');
      ctx.fillStyle = groundGrad;
      ctx.fillRect(0, horizonY, w, h - horizonY);

      // Soft mint park strips along avenues
      ctx.fillStyle = '#A7F3D0';
      ctx.fillRect(0, horizonY, w, h * 0.08);
      ctx.fillStyle = '#BBF7D0';
      ctx.fillRect(0, h * 0.63, w, h * 0.03);

      // Road lanes with white dashed dividers
      const roadBands = [
        { y: h * 0.54, bh: h * 0.09 },
        { y: h * 0.66, bh: h * 0.11 },
        { y: h * 0.78, bh: h * 0.16 },
      ];
      for (const band of roadBands) {
        ctx.fillStyle = '#64748B';
        ctx.fillRect(0, band.y, w, band.bh);
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.55)';
        ctx.lineWidth = 2;
        ctx.setLineDash([18, 16]);
        ctx.beginPath();
        ctx.moveTo(0, band.y + band.bh / 2);
        ctx.lineTo(w, band.y + band.bh / 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Draw back & midground 3D buildings
      const sortedBuildings = [...BUILDINGS].sort((a, b) => a.gz - b.gz);
      for (const b of sortedBuildings) {
        const scale = 0.65 + b.gz * 0.75;
        const cx = w / 2 + b.gx * (w * 0.12) - (b.w * scale) / 2;
        const baseY = horizonY + b.gz * (h - horizonY) * 0.78;
        draw3DBuilding(cx, baseY, b.w * scale, b.h * scale, b.shade, b.isLandmark);
      }

      // Update and draw moving vehicles close to ground
      for (const v of vehicles) {
        if (!prefersReduced) {
          v.x = (v.x + v.dir * v.speed * dt + 1) % 1;
        }
        drawVehicle(v, w, h);
      }

      // Falling rain streaks
      if (!prefersReduced) {
        ctx.strokeStyle = 'rgba(11, 95, 255, 0.24)';
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        for (const d of drops) {
          ctx.moveTo(d.x, d.y);
          ctx.lineTo(d.x + d.vx, d.y + d.len);
          d.x += d.vx;
          d.y += d.vy;
          if (d.y > h) {
            d.y = -d.len;
            d.x = Math.random() * w;
          }
          if (d.x < 0) d.x = w;
        }
        ctx.stroke();
      }

      if (!prefersReduced) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      className="w-full h-full block"
      aria-hidden="true"
    />
  );
};
