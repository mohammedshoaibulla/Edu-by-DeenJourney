import React, { useEffect, useRef, useState } from 'react';
import {
  Atom,
  Download,
  FlaskConical,
  Heart,
  Layers,
  Pause,
  Play,
  RotateCcw,
  Sparkles,
  Sun,
  Zap,
} from 'lucide-react';

interface VirtualScienceLabProps {
  onInsertSnapshot?: (dataUrl: string, title: string) => void;
  compact?: boolean;
}

type LabDiscipline = 'physics' | 'chemistry' | 'biology';
type PhysicsExperiment = 'pendulum' | 'circuit' | 'optics';
type ChemistryExperiment = 'molecule' | 'periodic' | 'ph';
type BiologyExperiment = 'heart' | 'cell' | 'photosynthesis';

interface ElementInfo {
  z: number;
  symbol: string;
  name: string;
  mass: string;
  group: string;
  state: string;
  shells: number[];
  uses: string;
}

const KEY_ELEMENTS: ElementInfo[] = [
  { z: 1, symbol: 'H', name: 'Hydrogen', mass: '1.008', group: 'Nonmetal', state: 'Gas', shells: [1], uses: 'Water, stars, clean fuel cells' },
  { z: 2, symbol: 'He', name: 'Helium', mass: '4.003', group: 'Noble Gas', state: 'Gas', shells: [2], uses: 'MRI magnets, balloons, cryogenics' },
  { z: 3, symbol: 'Li', name: 'Lithium', mass: '6.94', group: 'Alkali Metal', state: 'Solid', shells: [2, 1], uses: 'Rechargeable EV & phone batteries' },
  { z: 6, symbol: 'C', name: 'Carbon', mass: '12.011', group: 'Nonmetal', state: 'Solid', shells: [2, 4], uses: 'Organic life, diamond, graphite, steel' },
  { z: 7, symbol: 'N', name: 'Nitrogen', mass: '14.007', group: 'Nonmetal', state: 'Gas', shells: [2, 5], uses: '78% of Earth atmosphere, fertilizers, DNA' },
  { z: 8, symbol: 'O', name: 'Oxygen', mass: '15.999', group: 'Nonmetal', state: 'Gas', shells: [2, 6], uses: 'Respiration, combustion, ozone layer' },
  { z: 11, symbol: 'Na', name: 'Sodium', mass: '22.99', group: 'Alkali Metal', state: 'Solid', shells: [2, 8, 1], uses: 'Table salt (NaCl), nerve impulses' },
  { z: 12, symbol: 'Mg', name: 'Magnesium', mass: '24.305', group: 'Alkaline Earth', state: 'Solid', shells: [2, 8, 2], uses: 'Chlorophyll center, lightweight alloys' },
  { z: 13, symbol: 'Al', name: 'Aluminium', mass: '26.982', group: 'Post-Transition', state: 'Solid', shells: [2, 8, 3], uses: 'Aircraft bodies, foils, power cables' },
  { z: 14, symbol: 'Si', name: 'Silicon', mass: '28.085', group: 'Metalloid', state: 'Solid', shells: [2, 8, 4], uses: 'Microchips, solar panels, glass' },
  { z: 17, symbol: 'Cl', name: 'Chlorine', mass: '35.45', group: 'Halogen', state: 'Gas', shells: [2, 8, 7], uses: 'Water purification, PVC, table salt' },
  { z: 20, symbol: 'Ca', name: 'Calcium', mass: '40.078', group: 'Alkaline Earth', state: 'Solid', shells: [2, 8, 8, 2], uses: 'Bones, teeth, cement, muscle contraction' },
  { z: 26, symbol: 'Fe', name: 'Iron', mass: '55.845', group: 'Transition Metal', state: 'Solid', shells: [2, 8, 14, 2], uses: 'Steel bridges, hemoglobin in blood' },
  { z: 29, symbol: 'Cu', name: 'Copper', mass: '63.546', group: 'Transition Metal', state: 'Solid', shells: [2, 8, 18, 1], uses: 'Electrical wiring, motors, plumbing' },
  { z: 47, symbol: 'Ag', name: 'Silver', mass: '107.87', group: 'Transition Metal', state: 'Solid', shells: [2, 8, 18, 18, 1], uses: 'Highest conductivity, mirrors, electronics' },
  { z: 79, symbol: 'Au', name: 'Gold', mass: '196.97', group: 'Transition Metal', state: 'Solid', shells: [2, 8, 18, 32, 18, 1], uses: 'Corrosion-free microcontacts, jewelry' },
];

interface MoleculeDef {
  id: string;
  formula: string;
  name: string;
  geometry: string;
  bondAngle: string;
  atoms: { el: string; color: string; r: number; x: number; y: number; z: number }[];
  bonds: [number, number][];
}

const MOLECULES: MoleculeDef[] = [
  {
    id: 'h2o',
    formula: 'H₂O',
    name: 'Water',
    geometry: 'Bent (Polar)',
    bondAngle: '104.5°',
    atoms: [
      { el: 'O', color: '#DC2626', r: 26, x: 0, y: -15, z: 0 },
      { el: 'H', color: '#E2E8F0', r: 16, x: -75, y: 42, z: 18 },
      { el: 'H', color: '#E2E8F0', r: 16, x: 75, y: 42, z: -18 },
    ],
    bonds: [[0, 1], [0, 2]],
  },
  {
    id: 'co2',
    formula: 'CO₂',
    name: 'Carbon Dioxide',
    geometry: 'Linear (Nonpolar)',
    bondAngle: '180°',
    atoms: [
      { el: 'C', color: '#334155', r: 24, x: 0, y: 0, z: 0 },
      { el: 'O', color: '#DC2626', r: 22, x: -98, y: 0, z: 0 },
      { el: 'O', color: '#DC2626', r: 22, x: 98, y: 0, z: 0 },
    ],
    bonds: [[0, 1], [0, 2]],
  },
  {
    id: 'ch4',
    formula: 'CH₄',
    name: 'Methane',
    geometry: 'Tetrahedral',
    bondAngle: '109.5°',
    atoms: [
      { el: 'C', color: '#334155', r: 25, x: 0, y: 0, z: 0 },
      { el: 'H', color: '#E2E8F0', r: 16, x: 0, y: -92, z: 0 },
      { el: 'H', color: '#E2E8F0', r: 16, x: 86, y: 34, z: 0 },
      { el: 'H', color: '#E2E8F0', r: 16, x: -43, y: 34, z: 74 },
      { el: 'H', color: '#E2E8F0', r: 16, x: -43, y: 34, z: -74 },
    ],
    bonds: [[0, 1], [0, 2], [0, 3], [0, 4]],
  },
  {
    id: 'nh3',
    formula: 'NH₃',
    name: 'Ammonia',
    geometry: 'Trigonal Pyramidal',
    bondAngle: '107°',
    atoms: [
      { el: 'N', color: '#2563EB', r: 25, x: 0, y: -32, z: 0 },
      { el: 'H', color: '#E2E8F0', r: 16, x: 78, y: 34, z: 0 },
      { el: 'H', color: '#E2E8F0', r: 16, x: -39, y: 34, z: 68 },
      { el: 'H', color: '#E2E8F0', r: 16, x: -39, y: 34, z: -68 },
    ],
    bonds: [[0, 1], [0, 2], [0, 3]],
  },
];

const CELL_ORGANELLES = [
  { id: 'nucleus', name: 'Nucleus', plant: true, animal: true, x: 260, y: 175, r: 44, color: '#6366F1', desc: 'Control center containing DNA chromosomes that direct protein synthesis and cell division.' },
  { id: 'mitochondria', name: 'Mitochondria', plant: true, animal: true, x: 145, y: 120, r: 24, color: '#EA580C', desc: 'Powerhouse of the cell; performs cellular respiration to generate ATP energy.' },
  { id: 'chloroplast', name: 'Chloroplast', plant: true, animal: false, x: 390, y: 115, r: 26, color: '#16A34A', desc: 'Plant-only organelle containing chlorophyll that converts sunlight, CO₂ & water into glucose.' },
  { id: 'vacuole', name: 'Central Vacuole', plant: true, animal: false, x: 375, y: 230, r: 48, color: '#0EA5E9', desc: 'Large water & nutrient storage sac in plant cells that maintains turgor pressure.' },
  { id: 'golgi', name: 'Golgi Apparatus', plant: true, animal: true, x: 150, y: 245, r: 24, color: '#D97706', desc: 'Modifies, sorts, and packages proteins and lipids into vesicles for delivery.' },
  { id: 'ribosome', name: 'Ribosomes', plant: true, animal: true, x: 245, y: 82, r: 16, color: '#9333EA', desc: 'Tiny molecular factories that assemble amino acids into proteins from mRNA.' },
];

export const VirtualScienceLab: React.FC<VirtualScienceLabProps> = ({
  onInsertSnapshot,
  compact = false,
}) => {
  const [discipline, setDiscipline] = useState<LabDiscipline>('physics');
  const [physExp, setPhysExp] = useState<PhysicsExperiment>('pendulum');
  const [chemExp, setChemExp] = useState<ChemistryExperiment>('molecule');
  const [bioExp, setBioExp] = useState<BiologyExperiment>('heart');
  const [running, setRunning] = useState(true);

  // Physics: Pendulum
  const [lengthM, setLengthM] = useState(1.6);
  const [gravity, setGravity] = useState(9.81);
  const [initAngleDeg, setInitAngleDeg] = useState(32);

  // Physics: Circuit
  const [voltage, setVoltage] = useState(12);
  const [resistance, setResistance] = useState(6);
  const [switchClosed, setSwitchClosed] = useState(true);

  // Physics: Convex Lens Optics
  const [focalLen, setFocalLen] = useState(90);
  const [objectDist, setObjectDist] = useState(180);

  // Chemistry: Molecule / Periodic / pH
  const [moleculeId, setMoleculeId] = useState('h2o');
  const [selectedEl, setSelectedEl] = useState<ElementInfo>(KEY_ELEMENTS[3]); // Carbon
  const [phValue, setPhValue] = useState(7.0);

  // Biology: Heart / Cell / Photosynthesis
  const [bpm, setBpm] = useState(72);
  const [cellType, setCellType] = useState<'plant' | 'animal'>('plant');
  const [selectedOrganelle, setSelectedOrganelle] = useState(CELL_ORGANELLES[0]);
  const [lightIntensity, setLightIntensity] = useState(75);
  const [co2Level, setCo2Level] = useState(70);
  const [temperatureC, setTemperatureC] = useState(25);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animTimeRef = useRef(0);

  // Main live Canvas animation loop for Physics, Chemistry 3D Molecules & Biology
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTs = performance.now();

    const renderFrame = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      if (running) animTimeRef.current += dt;
      const t = animTimeRef.current;

      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, W, H);

      // Subtle grid background
      ctx.strokeStyle = '#F1F5F9';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < W; gx += 32) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, H);
        ctx.stroke();
      }
      for (let gy = 0; gy < H; gy += 32) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(W, gy);
        ctx.stroke();
      }

      // ================= PHYSICS =================
      if (discipline === 'physics' && physExp === 'pendulum') {
        const omega = Math.sqrt(gravity / Math.max(0.3, lengthM));
        const maxRad = (initAngleDeg * Math.PI) / 180;
        const theta = maxRad * Math.cos(omega * t);
        const pivotX = W / 2;
        const pivotY = 48;
        const rodPx = 85 + lengthM * 78;
        const bobX = pivotX + Math.sin(theta) * rodPx;
        const bobY = pivotY + Math.cos(theta) * rodPx;

        // Ceiling bar
        ctx.fillStyle = '#334155';
        ctx.fillRect(pivotX - 90, pivotY - 12, 180, 12);

        // Dashed vertical equilibrium line
        ctx.setLineDash([5, 5]);
        ctx.strokeStyle = '#CBD5E1';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(pivotX, pivotY);
        ctx.lineTo(pivotX, pivotY + rodPx + 24);
        ctx.stroke();
        ctx.setLineDash([]);

        // Arc path
        ctx.strokeStyle = '#BFDBFE';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(pivotX, pivotY, rodPx, Math.PI / 2 - maxRad, Math.PI / 2 + maxRad);
        ctx.stroke();

        // Rod & bob
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(pivotX, pivotY);
        ctx.lineTo(bobX, bobY);
        ctx.stroke();

        ctx.fillStyle = '#2563EB';
        ctx.beginPath();
        ctx.arc(bobX, bobY, 20, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#1E3A8A';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        // Live Kinetic & Potential Energy Bars
        const peFrac = (1 - Math.cos(theta)) / Math.max(0.0001, 1 - Math.cos(maxRad));
        const keFrac = Math.max(0, 1 - peFrac);
        ctx.fillStyle = '#0F172A';
        ctx.font = '600 12px Inter, sans-serif';
        ctx.fillText('Potential Energy (PE)', 24, 34);
        ctx.fillStyle = '#E2E8F0';
        ctx.fillRect(24, 42, 130, 12);
        ctx.fillStyle = '#2563EB';
        ctx.fillRect(24, 42, Math.round(130 * peFrac), 12);

        ctx.fillStyle = '#0F172A';
        ctx.fillText('Kinetic Energy (KE)', 24, 74);
        ctx.fillStyle = '#E2E8F0';
        ctx.fillRect(24, 82, 130, 12);
        ctx.fillStyle = '#10B981';
        ctx.fillRect(24, 82, Math.round(130 * keFrac), 12);
      } else if (discipline === 'physics' && physExp === 'circuit') {
        const currentA = switchClosed ? voltage / Math.max(1, resistance) : 0;
        const left = 110;
        const right = W - 110;
        const top = 74;
        const bottom = H - 72;

        // Wire loop
        ctx.strokeStyle = switchClosed ? '#1D4ED8' : '#94A3B8';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(left, bottom);
        ctx.lineTo(left, top);
        ctx.lineTo(right, top);
        ctx.lineTo(right, bottom);
        ctx.lineTo(W / 2 + 34, bottom);
        ctx.moveTo(W / 2 - 34, bottom);
        ctx.lineTo(left, bottom);
        ctx.stroke();

        // Switch blade
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(W / 2 - 34, bottom);
        ctx.lineTo(W / 2 + 34, switchClosed ? bottom : bottom - 28);
        ctx.stroke();

        // Battery on left wire
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(left - 24, H / 2 - 28, 48, 56);
        ctx.strokeStyle = '#DC2626';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(left - 20, H / 2 - 12);
        ctx.lineTo(left + 20, H / 2 - 12);
        ctx.stroke();
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(left - 11, H / 2 + 12);
        ctx.lineTo(left + 11, H / 2 + 12);
        ctx.stroke();
        ctx.fillStyle = '#0F172A';
        ctx.font = '700 13px "IBM Plex Mono", monospace';
        ctx.fillText(`${voltage}V`, left - 56, H / 2 + 4);

        // Resistor zigzag on right wire
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(right - 18, H / 2 - 42, 36, 84);
        ctx.strokeStyle = '#B45309';
        ctx.lineWidth = 3.5;
        ctx.beginPath();
        ctx.moveTo(right, H / 2 - 42);
        for (let i = 0; i < 6; i++) {
          ctx.lineTo(right + (i % 2 === 0 ? 14 : -14), H / 2 - 34 + i * 13);
        }
        ctx.lineTo(right, H / 2 + 42);
        ctx.stroke();
        ctx.fillStyle = '#B45309';
        ctx.fillText(`${resistance}Ω`, right + 22, H / 2 + 4);

        // Light Bulb on top wire
        const brightness = Math.min(1, currentA / 4);
        if (brightness > 0.02) {
          const grad = ctx.createRadialGradient(W / 2, top, 6, W / 2, top, 52 + brightness * 36);
          grad.addColorStop(0, `rgba(250, 204, 21, ${0.45 + brightness * 0.45})`);
          grad.addColorStop(1, 'rgba(250, 204, 21, 0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(W / 2, top, 88, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.fillStyle = brightness > 0.05 ? '#FEF08A' : '#F8FAFC';
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(W / 2, top, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#0F172A';
        ctx.font = '700 12px Inter, sans-serif';
        ctx.fillText(`${(voltage * currentA).toFixed(1)}W Bulb`, W / 2 - 34, top - 34);

        // Animated electron dots flowing around wire loop
        if (switchClosed && currentA > 0) {
          const perim = 2 * (right - left) + 2 * (bottom - top);
          const count = 16;
          const speed = Math.min(260, 35 + currentA * 34);
          ctx.fillStyle = '#38BDF8';
          for (let i = 0; i < count; i++) {
            const d = ((i / count) * perim + t * speed) % perim;
            let ex = left;
            let ey = top;
            const topLen = right - left;
            const sideLen = bottom - top;
            if (d < topLen) {
              ex = left + d;
              ey = top;
            } else if (d < topLen + sideLen) {
              ex = right;
              ey = top + (d - topLen);
            } else if (d < 2 * topLen + sideLen) {
              ex = right - (d - topLen - sideLen);
              ey = bottom;
            } else {
              ex = left;
              ey = bottom - (d - 2 * topLen - sideLen);
            }
            ctx.beginPath();
            ctx.arc(ex, ey, 4.5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (discipline === 'physics' && physExp === 'optics') {
        const cx = W / 2;
        const cy = H / 2;
        // Principal axis
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(20, cy);
        ctx.lineTo(W - 20, cy);
        ctx.stroke();

        // Convex lens
        ctx.fillStyle = 'rgba(59, 130, 246, 0.16)';
        ctx.strokeStyle = '#2563EB';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.ellipse(cx, cy, 16, 118, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Focal points F and 2F
        [ -focalLen, focalLen, -2 * focalLen, 2 * focalLen ].forEach((dx, idx) => {
          const px = cx + dx;
          if (px > 20 && px < W - 20) {
            ctx.fillStyle = '#DC2626';
            ctx.beginPath();
            ctx.arc(px, cy, 4, 0, Math.PI * 2);
            ctx.fill();
            ctx.font = '700 11px "IBM Plex Mono", monospace';
            ctx.fillText(idx < 2 ? 'F' : '2F', px - 6, cy + 18);
          }
        });

        // Object arrow (left of lens)
        const objX = cx - objectDist;
        const objH = 68;
        ctx.strokeStyle = '#0F172A';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(objX, cy);
        ctx.lineTo(objX, cy - objH);
        ctx.stroke();
        ctx.fillStyle = '#0F172A';
        ctx.beginPath();
        ctx.moveTo(objX, cy - objH - 8);
        ctx.lineTo(objX - 7, cy - objH + 6);
        ctx.lineTo(objX + 7, cy - objH + 6);
        ctx.fill();

        // Thin lens equation: 1/v = 1/f - 1/u
        const denom = objectDist - focalLen;
        if (Math.abs(denom) > 4) {
          const v = (focalLen * objectDist) / denom;
          const m = -v / objectDist;
          const imgX = cx + v;
          const imgTopY = cy - objH * m;

          // Ray 1: parallel to axis -> through right focal point
          ctx.strokeStyle = '#EA580C';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(objX, cy - objH);
          ctx.lineTo(cx, cy - objH);
          ctx.lineTo(Math.min(W - 10, Math.max(10, imgX)), imgTopY);
          ctx.stroke();

          // Ray 2: straight through optical center
          ctx.strokeStyle = '#059669';
          ctx.beginPath();
          ctx.moveTo(objX, cy - objH);
          ctx.lineTo(cx, cy);
          ctx.lineTo(Math.min(W - 10, Math.max(10, imgX)), imgTopY);
          ctx.stroke();

          // Image arrow (real = solid blue, virtual = dashed purple)
          if (imgX > 16 && imgX < W - 16) {
            ctx.strokeStyle = v > 0 ? '#2563EB' : '#7C3AED';
            ctx.lineWidth = 4;
            if (v < 0) ctx.setLineDash([6, 4]);
            ctx.beginPath();
            ctx.moveTo(imgX, cy);
            ctx.lineTo(imgX, imgTopY);
            ctx.stroke();
            ctx.setLineDash([]);
            ctx.fillStyle = v > 0 ? '#2563EB' : '#7C3AED';
            ctx.font = '700 12px Inter, sans-serif';
            ctx.fillText(v > 0 ? 'Real Image' : 'Virtual Image', Math.min(W - 95, Math.max(12, imgX - 30)), v > 0 ? imgTopY + 18 : imgTopY - 12);
          }
        }
      }

      // ================= CHEMISTRY =================
      if (discipline === 'chemistry' && chemExp === 'molecule') {
        const mol = MOLECULES.find((m) => m.id === moleculeId) || MOLECULES[0];
        const cx = W / 2;
        const cy = H / 2;
        const ry = t * 0.85;
        const rx = Math.sin(t * 0.45) * 0.35;

        const projected = mol.atoms.map((a, idx) => {
          const x1 = a.x * Math.cos(ry) - a.z * Math.sin(ry);
          const z1 = a.x * Math.sin(ry) + a.z * Math.cos(ry);
          const y2 = a.y * Math.cos(rx) - z1 * Math.sin(rx);
          const z2 = a.y * Math.sin(rx) + z1 * Math.cos(rx);
          const persp = 420 / (420 + z2);
          return {
            idx,
            el: a.el,
            color: a.color,
            px: cx + x1 * persp,
            py: cy + y2 * persp,
            pr: a.r * persp,
            z: z2,
          };
        });

        // Bonds first
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 7;
        for (const [aIdx, bIdx] of mol.bonds) {
          const A = projected[aIdx];
          const B = projected[bIdx];
          ctx.beginPath();
          ctx.moveTo(A.px, A.py);
          ctx.lineTo(B.px, B.py);
          ctx.stroke();
        }

        // Depth-sorted atoms
        const sorted = [...projected].sort((a, b) => b.z - a.z);
        for (const atom of sorted) {
          const grad = ctx.createRadialGradient(
            atom.px - atom.pr * 0.3,
            atom.py - atom.pr * 0.3,
            atom.pr * 0.15,
            atom.px,
            atom.py,
            atom.pr
          );
          grad.addColorStop(0, '#FFFFFF');
          grad.addColorStop(0.35, atom.color);
          grad.addColorStop(1, '#0F172A');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(atom.px, atom.py, atom.pr, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = atom.color === '#E2E8F0' ? '#0F172A' : '#FFFFFF';
          ctx.font = `800 ${Math.max(12, Math.round(atom.pr * 0.72))}px Inter, sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(atom.el, atom.px, atom.py);
        }
        ctx.textAlign = 'start';
        ctx.textBaseline = 'alphabetic';
      } else if (discipline === 'chemistry' && chemExp === 'periodic') {
        // Bohr Atom Shell Visualization for selected element
        const cx = W / 2;
        const cy = H / 2;
        ctx.fillStyle = '#1D4ED8';
        ctx.beginPath();
        ctx.arc(cx, cy, 24, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 16px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(selectedEl.symbol, cx, cy);

        selectedEl.shells.forEach((eCount, sIdx) => {
          const r = 46 + sIdx * 28;
          ctx.strokeStyle = '#CBD5E1';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.stroke();

          for (let i = 0; i < eCount; i++) {
            const angle = (i / eCount) * Math.PI * 2 + t * (0.9 / (sIdx + 1));
            const ex = cx + Math.cos(angle) * r;
            const ey = cy + Math.sin(angle) * r;
            ctx.fillStyle = '#0EA5E9';
            ctx.beginPath();
            ctx.arc(ex, ey, 5, 0, Math.PI * 2);
            ctx.fill();
          }
        });
        ctx.textAlign = 'start';
        ctx.textBaseline = 'alphabetic';
      } else if (discipline === 'chemistry' && chemExp === 'ph') {
        const hue = Math.round((phValue / 14) * 265);
        const beakerColor = `hsl(${hue}, 82%, 52%)`;
        const bx = W / 2 - 90;
        const by = 70;
        const bw = 180;
        const bh = 210;

        // Animated liquid wave inside beaker
        ctx.save();
        ctx.beginPath();
        ctx.rect(bx + 6, by + 62, bw - 12, bh - 68);
        ctx.clip();
        ctx.fillStyle = beakerColor;
        ctx.beginPath();
        ctx.moveTo(bx, by + 95);
        for (let x = bx; x <= bx + bw; x += 10) {
          ctx.lineTo(x, by + 92 + Math.sin(x * 0.06 + t * 3) * 5);
        }
        ctx.lineTo(bx + bw, by + bh);
        ctx.lineTo(bx, by + bh);
        ctx.closePath();
        ctx.fill();
        ctx.restore();

        // Glass beaker outline
        ctx.strokeStyle = '#334155';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx, by + bh);
        ctx.lineTo(bx + bw, by + bh);
        ctx.lineTo(bx + bw, by);
        ctx.stroke();

        // pH indicator strip dipping in
        ctx.fillStyle = '#FEF3C7';
        ctx.fillRect(W / 2 - 12, by - 24, 24, 90);
        ctx.fillStyle = beakerColor;
        ctx.fillRect(W / 2 - 12, by + 66, 24, 48);
        ctx.strokeStyle = '#475569';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(W / 2 - 12, by - 24, 24, 138);

        ctx.fillStyle = '#0F172A';
        ctx.font = '800 22px "IBM Plex Mono", monospace';
        ctx.textAlign = 'center';
        ctx.fillText(`pH ${phValue.toFixed(1)}`, W / 2, by + bh + 32);
        ctx.textAlign = 'start';
      }

      // ================= BIOLOGY =================
      if (discipline === 'biology' && bioExp === 'heart') {
        const beatFreq = bpm / 60;
        const pulse = 1 + 0.06 * Math.pow(Math.max(0, Math.sin(t * beatFreq * Math.PI * 2)), 4);
        const cx = W / 2;
        const cy = H / 2 + 6;

        ctx.save();
        ctx.translate(cx, cy);
        ctx.scale(pulse, pulse);

        // Right side (Deoxygenated - Blue)
        ctx.fillStyle = '#DBEAFE';
        ctx.strokeStyle = '#2563EB';
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.roundRect(-118, -92, 114, 86, 22);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.roundRect(-118, 2, 114, 96, 26);
        ctx.fill();
        ctx.stroke();

        // Left side (Oxygenated - Red)
        ctx.fillStyle = '#FEE2E2';
        ctx.strokeStyle = '#DC2626';
        ctx.beginPath();
        ctx.roundRect(4, -92, 114, 86, 22);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.roundRect(4, 2, 114, 96, 26);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#1E3A8A';
        ctx.font = '700 12px Inter, sans-serif';
        ctx.fillText('Right Atrium', -100, -45);
        ctx.fillText('Right Ventricle', -106, 52);

        ctx.fillStyle = '#991B1B';
        ctx.fillText('Left Atrium', 26, -45);
        ctx.fillText('Left Ventricle', 20, 52);

        // Moving blood flow particles
        for (let i = 0; i < 6; i++) {
          const p = (t * beatFreq + i / 6) % 1;
          // Blue: top -> RA -> RV -> lungs
          ctx.fillStyle = '#2563EB';
          ctx.beginPath();
          ctx.arc(-62, -92 + p * 185, 5.5, 0, Math.PI * 2);
          ctx.fill();
          // Red: lungs -> LA -> LV -> Aorta
          ctx.fillStyle = '#DC2626';
          ctx.beginPath();
          ctx.arc(62, -92 + p * 185, 5.5, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      } else if (discipline === 'biology' && bioExp === 'cell') {
        const cx = W / 2;
        const cy = H / 2;
        if (cellType === 'plant') {
          // Rigid cell wall + plasma membrane
          ctx.fillStyle = '#DCFCE7';
          ctx.strokeStyle = '#15803D';
          ctx.lineWidth = 8;
          ctx.beginPath();
          ctx.roundRect(70, 32, W - 140, H - 64, 34);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillStyle = '#FEF3C7';
          ctx.strokeStyle = '#D97706';
          ctx.lineWidth = 5;
          ctx.beginPath();
          ctx.ellipse(cx, cy, 215, 134, 0, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        CELL_ORGANELLES.filter((o) => (cellType === 'plant' ? o.plant : o.animal)).forEach((org) => {
          const isSel = selectedOrganelle.id === org.id;
          ctx.fillStyle = org.color;
          ctx.globalAlpha = isSel ? 0.95 : 0.72;
          ctx.beginPath();
          ctx.arc(org.x, org.y, org.r + (isSel ? 3 : 0), 0, Math.PI * 2);
          ctx.fill();
          ctx.globalAlpha = 1;
          if (isSel) {
            ctx.strokeStyle = '#0F172A';
            ctx.lineWidth = 3;
            ctx.stroke();
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '700 10px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(org.name.split(' ')[0], org.x, org.y + 3);
        });
        ctx.textAlign = 'start';
      } else if (discipline === 'biology' && bioExp === 'photosynthesis') {
        // Compute realistic rate (0..100%)
        const tempFactor = Math.max(0, 1 - Math.pow((temperatureC - 26) / 22, 2));
        const rate = Math.round(((lightIntensity / 100) * (co2Level / 100) * tempFactor) * 100);

        // Sun lamp on top-left
        const sunGlow = Math.max(0.15, lightIntensity / 100);
        ctx.fillStyle = `rgba(250, 204, 21, ${sunGlow})`;
        ctx.beginPath();
        ctx.arc(82, 68, 30 + sunGlow * 14, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#EAB308';
        ctx.beginPath();
        ctx.arc(82, 68, 22, 0, Math.PI * 2);
        ctx.fill();

        // Water tank
        ctx.fillStyle = '#E0F2FE';
        ctx.strokeStyle = '#0284C7';
        ctx.lineWidth = 3;
        ctx.fillRect(170, 88, 240, 210);
        ctx.strokeRect(170, 88, 240, 210);

        // Aquatic leaf stem
        ctx.strokeStyle = '#15803D';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(290, 294);
        ctx.quadraticCurveTo(282, 220, 292, 165);
        ctx.stroke();
        ctx.fillStyle = '#22C55E';
        for (let i = 0; i < 4; i++) {
          ctx.beginPath();
          ctx.ellipse(270 + (i % 2) * 40, 250 - i * 24, 24, 10, i % 2 === 0 ? -0.4 : 0.4, 0, Math.PI * 2);
          ctx.fill();
        }

        // Rising O2 bubbles proportional to photosynthesis rate
        const bubbleCount = Math.max(1, Math.round(rate / 8));
        ctx.fillStyle = '#FFFFFF';
        ctx.strokeStyle = '#0284C7';
        ctx.lineWidth = 1.5;
        for (let i = 0; i < bubbleCount; i++) {
          const yOff = ((t * (25 + rate * 0.9) + i * 27) % 125);
          const bx = 286 + Math.sin(t * 2 + i) * 14;
          const by = 220 - yOff;
          ctx.beginPath();
          ctx.arc(bx, by, 4.5, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        }

        // Rate readout badge
        ctx.fillStyle = '#0F172A';
        ctx.font = '800 16px "IBM Plex Mono", monospace';
        ctx.fillText(`O₂ Output: ${rate}%`, 432, 140);
        ctx.font = '600 12px Inter, sans-serif';
        ctx.fillStyle = '#475569';
        ctx.fillText('6CO₂ + 6H₂O + Light', 432, 172);
        ctx.fillText('→ C₆H₁₂O₆ + 6O₂', 432, 192);
      }

      rafId = requestAnimationFrame(renderFrame);
    };

    rafId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(rafId);
  }, [
    discipline,
    physExp,
    chemExp,
    bioExp,
    running,
    lengthM,
    gravity,
    initAngleDeg,
    voltage,
    resistance,
    switchClosed,
    focalLen,
    objectDist,
    moleculeId,
    selectedEl,
    phValue,
    bpm,
    cellType,
    selectedOrganelle,
    lightIntensity,
    co2Level,
    temperatureC,
  ]);

  const handleCanvasClick = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (discipline !== 'biology' || bioExp !== 'cell' || !canvasRef.current) return;
    const rect = canvasRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * canvasRef.current.width;
    const y = ((e.clientY - rect.top) / rect.height) * canvasRef.current.height;
    const hit = CELL_ORGANELLES.filter((o) => (cellType === 'plant' ? o.plant : o.animal)).find(
      (o) => Math.hypot(x - o.x, y - o.y) <= o.r + 8
    );
    if (hit) setSelectedOrganelle(hit);
  };

  const handleCaptureSnapshot = (mode: 'download' | 'board') => {
    if (!canvasRef.current) return;
    const dataUrl = canvasRef.current.toDataURL('image/png');
    const title = `Science Lab — ${discipline.toUpperCase()}`;
    if (mode === 'board' && onInsertSnapshot) {
      onInsertSnapshot(dataUrl, title);
    } else {
      const a = document.createElement('a');
      a.href = dataUrl;
      a.download = `edu-by-deenjourney-lab-${discipline}.png`;
      a.click();
    }
  };

  const periodSec = 2 * Math.PI * Math.sqrt(lengthM / Math.max(0.1, gravity));
  const currentAmps = switchClosed ? voltage / Math.max(1, resistance) : 0;
  const activeMolecule = MOLECULES.find((m) => m.id === moleculeId) || MOLECULES[0];
  const phClassification =
    phValue < 6.8 ? 'Acidic' : phValue > 7.2 ? 'Basic (Alkaline)' : 'Neutral';

  return (
    <div className="space-y-4">
      {/* Header & Discipline Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-blue-700 dark:text-blue-400">
            <FlaskConical className="h-4 w-4" />
            Interactive Virtual Science Lab
          </div>
          {!compact && (
            <h2 className="mt-0.5 font-display text-xl font-bold text-slate-900 dark:text-white">
              Live Physics, Chemistry &amp; Biology Simulations
            </h2>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'physics', label: 'Physics', icon: Zap },
              { id: 'chemistry', label: 'Chemistry', icon: Atom },
              { id: 'biology', label: 'Biology', icon: Heart },
            ] as const
          ).map((d) => {
            const Icon = d.icon;
            return (
              <button
                key={d.id}
                onClick={() => setDiscipline(d.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                  discipline === d.id
                    ? 'bg-blue-600 text-white'
                    : 'border border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {d.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Sub-experiment selector */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {discipline === 'physics' &&
            (
              [
                { id: 'pendulum', label: 'Simple Pendulum' },
                { id: 'circuit', label: "Ohm's Law Circuit" },
                { id: 'optics', label: 'Convex Lens Optics' },
              ] as const
            ).map((exp) => (
              <button
                key={exp.id}
                onClick={() => setPhysExp(exp.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  physExp === exp.id
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {exp.label}
              </button>
            ))}

          {discipline === 'chemistry' &&
            (
              [
                { id: 'molecule', label: '3D Molecule Viewer' },
                { id: 'periodic', label: 'Periodic Table & Bohr Atom' },
                { id: 'ph', label: 'Acid–Base pH Lab' },
              ] as const
            ).map((exp) => (
              <button
                key={exp.id}
                onClick={() => setChemExp(exp.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  chemExp === exp.id
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {exp.label}
              </button>
            ))}

          {discipline === 'biology' &&
            (
              [
                { id: 'heart', label: 'Human Heart Blood Flow' },
                { id: 'cell', label: 'Plant vs Animal Cell' },
                { id: 'photosynthesis', label: 'Photosynthesis Rate Lab' },
              ] as const
            ).map((exp) => (
              <button
                key={exp.id}
                onClick={() => setBioExp(exp.id)}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  bioExp === exp.id
                    ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                    : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                {exp.label}
              </button>
            ))}
        </div>

        <div className="flex items-center gap-1.5">
          <button
            onClick={() => setRunning((r) => !r)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            {running ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {running ? 'Pause' : 'Play'}
          </button>
          <button
            onClick={() => {
              animTimeRef.current = 0;
              setRunning(true);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </button>
          {onInsertSnapshot && (
            <button
              onClick={() => handleCaptureSnapshot('board')}
              className="inline-flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Insert on Board
            </button>
          )}
          <button
            onClick={() => handleCaptureSnapshot('download')}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <Download className="h-3.5 w-3.5" />
            PNG
          </button>
        </div>
      </div>

      {/* Interactive Simulation Stage + Controls */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white p-2 lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
          <canvas
            ref={canvasRef}
            width={620}
            height={340}
            onClick={handleCanvasClick}
            className="h-auto w-full cursor-pointer rounded-lg border border-slate-100"
          />
          {discipline === 'biology' && bioExp === 'cell' && (
            <p className="mt-1.5 text-center text-xs text-slate-500">
              Click any organelle on the diagram above to inspect its biological role.
            </p>
          )}
        </div>

        {/* Right Controls & Live Telemetry Panel */}
        <div className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          {discipline === 'physics' && physExp === 'pendulum' && (
            <>
              <h3 className="font-semibold text-slate-900 dark:text-white">Pendulum Controls</h3>
              <div className="space-y-3 text-xs">
                <label className="block">
                  <div className="flex justify-between font-medium text-slate-700 dark:text-slate-300">
                    <span>String Length (L)</span>
                    <span className="font-mono">{lengthM.toFixed(2)} m</span>
                  </div>
                  <input type="range" min={0.4} max={2.6} step={0.1} value={lengthM} onChange={(e) => setLengthM(Number(e.target.value))} className="mt-1 w-full accent-blue-600" />
                </label>
                <label className="block">
                  <div className="flex justify-between font-medium text-slate-700 dark:text-slate-300">
                    <span>Gravity (g)</span>
                    <span className="font-mono">{gravity.toFixed(2)} m/s²</span>
                  </div>
                  <input type="range" min={1.6} max={24.8} step={0.2} value={gravity} onChange={(e) => setGravity(Number(e.target.value))} className="mt-1 w-full accent-blue-600" />
                  <div className="mt-1.5 flex gap-1.5">
                    {[
                      { name: 'Moon', g: 1.62 },
                      { name: 'Mars', g: 3.71 },
                      { name: 'Earth', g: 9.81 },
                      { name: 'Jupiter', g: 24.79 },
                    ].map((p) => (
                      <button key={p.name} onClick={() => setGravity(p.g)} className="rounded border border-slate-200 px-2 py-0.5 text-[11px] font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">
                        {p.name}
                      </button>
                    ))}
                  </div>
                </label>
                <label className="block">
                  <div className="flex justify-between font-medium text-slate-700 dark:text-slate-300">
                    <span>Release Angle (θ)</span>
                    <span className="font-mono">{initAngleDeg}°</span>
                  </div>
                  <input type="range" min={5} max={55} step={1} value={initAngleDeg} onChange={(e) => setInitAngleDeg(Number(e.target.value))} className="mt-1 w-full accent-blue-600" />
                </label>
              </div>
              <div className="rounded-lg bg-blue-50 p-3 text-xs dark:bg-blue-950/40">
                <p className="font-mono font-bold text-blue-900 dark:text-blue-200">T = 2π√(L / g) = {periodSec.toFixed(2)} s</p>
                <p className="mt-1 text-blue-800 dark:text-blue-300">Frequency: {(1 / periodSec).toFixed(2)} Hz</p>
              </div>
            </>
          )}

          {discipline === 'physics' && physExp === 'circuit' && (
            <>
              <h3 className="font-semibold text-slate-900 dark:text-white">Ohm&apos;s Law Circuit (V = IR)</h3>
              <div className="space-y-3 text-xs">
                <button
                  onClick={() => setSwitchClosed((s) => !s)}
                  className={`w-full rounded-lg px-3 py-2 text-xs font-bold ${
                    switchClosed ? 'bg-emerald-600 text-white' : 'bg-slate-200 text-slate-800 dark:bg-slate-800 dark:text-slate-200'
                  }`}
                >
                  Switch: {switchClosed ? 'CLOSED (Circuit ON)' : 'OPEN (Circuit OFF)'}
                </button>
                <label className="block">
                  <div className="flex justify-between font-medium"><span>Battery Voltage (V)</span><span className="font-mono">{voltage} V</span></div>
                  <input type="range" min={1} max={24} step={1} value={voltage} onChange={(e) => setVoltage(Number(e.target.value))} className="mt-1 w-full accent-blue-600" />
                </label>
                <label className="block">
                  <div className="flex justify-between font-medium"><span>Resistance (R)</span><span className="font-mono">{resistance} Ω</span></div>
                  <input type="range" min={1} max={30} step={1} value={resistance} onChange={(e) => setResistance(Number(e.target.value))} className="mt-1 w-full accent-blue-600" />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800">
                <div>
                  <p className="text-slate-500">Current (I)</p>
                  <p className="font-mono text-base font-bold text-blue-700 dark:text-blue-400">{currentAmps.toFixed(2)} A</p>
                </div>
                <div>
                  <p className="text-slate-500">Power (P = VI)</p>
                  <p className="font-mono text-base font-bold text-amber-600">{(voltage * currentAmps).toFixed(1)} W</p>
                </div>
              </div>
            </>
          )}

          {discipline === 'physics' && physExp === 'optics' && (
            <>
              <h3 className="font-semibold text-slate-900 dark:text-white">Convex Lens Ray Lab</h3>
              <div className="space-y-3 text-xs">
                <label className="block">
                  <div className="flex justify-between font-medium"><span>Focal Length (f)</span><span className="font-mono">{focalLen} mm</span></div>
                  <input type="range" min={45} max={130} step={5} value={focalLen} onChange={(e) => setFocalLen(Number(e.target.value))} className="mt-1 w-full accent-blue-600" />
                </label>
                <label className="block">
                  <div className="flex justify-between font-medium"><span>Object Distance (u)</span><span className="font-mono">{objectDist} mm</span></div>
                  <input type="range" min={35} max={250} step={5} value={objectDist} onChange={(e) => setObjectDist(Number(e.target.value))} className="mt-1 w-full accent-blue-600" />
                </label>
              </div>
              <div className="rounded-lg bg-indigo-50 p-3 text-xs dark:bg-indigo-950/40">
                <p className="font-mono font-bold text-indigo-900 dark:text-indigo-200">1/f = 1/v + 1/u</p>
                <p className="mt-1 text-indigo-800 dark:text-indigo-300">
                  {Math.abs(objectDist - focalLen) <= 4
                    ? 'Object at Focal Point — image forms at infinity.'
                    : objectDist > focalLen
                    ? `Real, inverted image at v = ${((focalLen * objectDist) / (objectDist - focalLen)).toFixed(1)} mm`
                    : `Virtual, upright magnified image at v = ${((focalLen * objectDist) / (objectDist - focalLen)).toFixed(1)} mm`}
                </p>
              </div>
            </>
          )}

          {discipline === 'chemistry' && chemExp === 'molecule' && (
            <>
              <h3 className="font-semibold text-slate-900 dark:text-white">3D Molecule Selector</h3>
              <div className="grid grid-cols-2 gap-1.5">
                {MOLECULES.map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setMoleculeId(m.id)}
                    className={`rounded-lg border px-2.5 py-2 text-left text-xs ${
                      moleculeId === m.id
                        ? 'border-blue-600 bg-blue-50 font-bold text-blue-800 dark:bg-blue-950/50 dark:text-blue-200'
                        : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <div className="font-mono text-sm">{m.formula}</div>
                    <div className="text-[11px] opacity-80">{m.name}</div>
                  </button>
                ))}
              </div>
              <div className="rounded-lg bg-slate-50 p-3 text-xs space-y-1 dark:bg-slate-800">
                <p><strong>Geometry:</strong> {activeMolecule.geometry}</p>
                <p><strong>Bond Angle:</strong> {activeMolecule.bondAngle}</p>
              </div>
            </>
          )}

          {discipline === 'chemistry' && chemExp === 'periodic' && (
            <>
              <h3 className="font-semibold text-slate-900 dark:text-white">Select Element (Bohr Model)</h3>
              <div className="grid grid-cols-4 gap-1">
                {KEY_ELEMENTS.map((el) => (
                  <button
                    key={el.z}
                    onClick={() => setSelectedEl(el)}
                    className={`rounded border p-1.5 text-center transition ${
                      selectedEl.z === el.z
                        ? 'border-blue-600 bg-blue-600 text-white'
                        : 'border-slate-200 bg-slate-50 text-slate-800 hover:bg-blue-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                    }`}
                  >
                    <div className="text-[9px] opacity-75">{el.z}</div>
                    <div className="font-mono text-xs font-bold">{el.symbol}</div>
                  </button>
                ))}
              </div>
              <div className="rounded-lg bg-slate-50 p-3 text-xs space-y-1 dark:bg-slate-800">
                <p className="font-bold text-slate-900 dark:text-white">{selectedEl.name} (Z={selectedEl.z})</p>
                <p>Mass: {selectedEl.mass} u · {selectedEl.group} ({selectedEl.state})</p>
                <p>Shells: {selectedEl.shells.join(', ')}</p>
                <p className="text-slate-600 dark:text-slate-400">{selectedEl.uses}</p>
              </div>
            </>
          )}

          {discipline === 'chemistry' && chemExp === 'ph' && (
            <>
              <h3 className="font-semibold text-slate-900 dark:text-white">Acid–Base pH Scale</h3>
              <label className="block text-xs">
                <div className="flex justify-between font-medium"><span>Solution pH</span><span className="font-mono">{phValue.toFixed(1)}</span></div>
                <input type="range" min={0} max={14} step={0.2} value={phValue} onChange={(e) => setPhValue(Number(e.target.value))} className="mt-1 w-full accent-blue-600" />
              </label>
              <div className="flex flex-wrap gap-1.5">
                {[
                  { label: 'Lemon (2.2)', v: 2.2 },
                  { label: 'Coffee (5.0)', v: 5.0 },
                  { label: 'Water (7.0)', v: 7.0 },
                  { label: 'Baking Soda (8.4)', v: 8.4 },
                  { label: 'Soap (10.5)', v: 10.5 },
                  { label: 'Bleach (12.6)', v: 12.6 },
                ].map((preset) => (
                  <button key={preset.label} onClick={() => setPhValue(preset.v)} className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-800">
                    {preset.label}
                  </button>
                ))}
              </div>
              <div className="rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800">
                <p className="font-bold text-slate-900 dark:text-white">{phClassification}</p>
                <p className="mt-1 font-mono text-slate-600 dark:text-slate-300">[H⁺] = 10^(-{phValue.toFixed(1)}) mol/L</p>
              </div>
            </>
          )}

          {discipline === 'biology' && bioExp === 'heart' && (
            <>
              <h3 className="font-semibold text-slate-900 dark:text-white">Cardiac Circulation</h3>
              <label className="block text-xs">
                <div className="flex justify-between font-medium"><span>Heart Rate</span><span className="font-mono">{bpm} BPM</span></div>
                <input type="range" min={45} max={165} step={1} value={bpm} onChange={(e) => setBpm(Number(e.target.value))} className="mt-1 w-full accent-rose-600" />
              </label>
              <div className="space-y-2 rounded-lg bg-slate-50 p-3 text-xs dark:bg-slate-800">
                <p className="text-blue-700 dark:text-blue-400"><strong>Blue Side (Right):</strong> Receives deoxygenated blood from body and pumps it to the lungs.</p>
                <p className="text-rose-700 dark:text-rose-400"><strong>Red Side (Left):</strong> Receives oxygenated blood from lungs and pumps it via the Aorta to the body.</p>
              </div>
            </>
          )}

          {discipline === 'biology' && bioExp === 'cell' && (
            <>
              <h3 className="font-semibold text-slate-900 dark:text-white">Cell Explorer</h3>
              <div className="flex gap-1.5">
                <button
                  onClick={() => setCellType('plant')}
                  className={`flex-1 rounded-lg py-1.5 text-xs font-semibold ${cellType === 'plant' ? 'bg-emerald-600 text-white' : 'border border-slate-200 dark:border-slate-700'}`}
                >
                  Plant Cell
                </button>
                <button
                  onClick={() => setCellType('animal')}
                  className={`flex-1 rounded-lg py-1.5 text-xs font-semibold ${cellType === 'animal' ? 'bg-amber-600 text-white' : 'border border-slate-200 dark:border-slate-700'}`}
                >
                  Animal Cell
                </button>
              </div>
              <div className="rounded-lg border border-blue-200 bg-blue-50/70 p-3 text-xs dark:border-blue-900/50 dark:bg-blue-950/40">
                <p className="font-bold text-blue-900 dark:text-blue-200">{selectedOrganelle.name}</p>
                <p className="mt-1 leading-relaxed text-slate-700 dark:text-slate-300">{selectedOrganelle.desc}</p>
              </div>
            </>
          )}

          {discipline === 'biology' && bioExp === 'photosynthesis' && (
            <>
              <h3 className="flex items-center gap-1.5 font-semibold text-slate-900 dark:text-white">
                <Sun className="h-4 w-4 text-amber-500" /> Photosynthesis Factors
              </h3>
              <div className="space-y-2.5 text-xs">
                <label className="block">
                  <div className="flex justify-between font-medium"><span>Light Intensity</span><span className="font-mono">{lightIntensity}%</span></div>
                  <input type="range" min={0} max={100} value={lightIntensity} onChange={(e) => setLightIntensity(Number(e.target.value))} className="mt-1 w-full accent-amber-500" />
                </label>
                <label className="block">
                  <div className="flex justify-between font-medium"><span>CO₂ Concentration</span><span className="font-mono">{co2Level}%</span></div>
                  <input type="range" min={0} max={100} value={co2Level} onChange={(e) => setCo2Level(Number(e.target.value))} className="mt-1 w-full accent-emerald-600" />
                </label>
                <label className="block">
                  <div className="flex justify-between font-medium"><span>Water Temperature</span><span className="font-mono">{temperatureC}°C</span></div>
                  <input type="range" min={5} max={50} value={temperatureC} onChange={(e) => setTemperatureC(Number(e.target.value))} className="mt-1 w-full accent-rose-500" />
                </label>
              </div>
              <p className="text-[11px] text-slate-500">
                Optimal enzymes work fastest near 25–28°C. Above 45°C, enzyme denaturation sharply drops O₂ production.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
