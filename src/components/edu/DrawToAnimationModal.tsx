import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Film,
  Loader2,
  Pause,
  Play,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import { apiFetch } from '../../lib/api';
import { useEscapeKey } from '../../lib/keyboardShortcuts';

interface AnimationScene {
  title: string;
  templateType: string;
  summary: string;
  steps: { title: string; explanation: string; highlightNodeId?: string }[];
  nodes: { id: string; label: string; x: number; y: number; color?: string; radius?: number }[];
  links: { from: string; to: string; label?: string }[];
}

interface SavedAnimation {
  id: string;
  title: string;
  subject: string;
  templateType: string;
  scene: AnimationScene;
  createdAt: number;
}

interface DrawToAnimationModalProps {
  classroomId: string;
  subject: string;
  isInstructor: boolean;
  getBoardSnapshot: () => string | undefined;
  onClose: () => void;
}

export const DrawToAnimationModal: React.FC<DrawToAnimationModalProps> = ({
  classroomId,
  subject,
  isInstructor,
  getBoardSnapshot,
  onClose,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  useEscapeKey(true, onClose);

  const [savedList, setSavedList] = useState<SavedAnimation[]>([]);
  const [activeScene, setActiveScene] = useState<AnimationScene | null>(null);
  const [hint, setHint] = useState('');
  const [generating, setGenerating] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [activeStepIdx, setActiveStepIdx] = useState(0);

  const loadAnimations = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiFetch<{ animations: SavedAnimation[] }>(
        `/api/edu/animations/${encodeURIComponent(classroomId)}`
      );
      const list = res.animations || [];
      setSavedList(list);
      if (list.length > 0) {
        setActiveScene((prev) => prev || list[0].scene);
      }
    } catch {
      // ignore initial empty load
    } finally {
      setLoading(false);
    }
  }, [classroomId]);

  useEffect(() => {
    loadAnimations();
  }, [loadAnimations]);

  const handleGenerate = async () => {
    const snapshot = getBoardSnapshot();
    if (!snapshot) {
      setError('Could not capture current whiteboard drawing.');
      return;
    }
    setGenerating(true);
    setError(null);
    try {
      const res = await apiFetch<{ animation: SavedAnimation }>('/api/edu/animations/generate', {
        method: 'POST',
        body: JSON.stringify({
          classroomId,
          imageBase64: snapshot,
          subject,
          hint: hint.trim(),
        }),
      });
      setActiveScene(res.animation.scene);
      setActiveStepIdx(0);
      setPlaying(true);
      await loadAnimations();
    } catch (e: any) {
      setError(e?.message || 'Could not generate educational animation.');
    } finally {
      setGenerating(false);
    }
  };

  // Smooth real-time HTML5 Canvas animation loop
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !activeScene) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let phase = 0;
    let lastTs = performance.now();

    const draw = (now: number) => {
      const dt = Math.min(0.05, (now - lastTs) / 1000);
      lastTs = now;
      if (playing) phase += dt * speed;

      const W = canvas.width;
      const H = canvas.height;
      ctx.clearRect(0, 0, W, H);

      // Crisp clean educational canvas background
      const bg = ctx.createLinearGradient(0, 0, 0, H);
      if (activeScene.templateType === 'solar_system') {
        bg.addColorStop(0, '#0F172A');
        bg.addColorStop(1, '#1E293B');
      } else {
        bg.addColorStop(0, '#F8FAFC');
        bg.addColorStop(1, '#EFF6FF');
      }
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, W, H);

      // Subtle reference grid
      ctx.strokeStyle =
        activeScene.templateType === 'solar_system'
          ? 'rgba(148,163,184,0.1)'
          : 'rgba(148,163,184,0.22)';
      ctx.lineWidth = 1;
      for (let x = 40; x < W; x += 40) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, H);
        ctx.stroke();
      }
      for (let y = 40; y < H; y += 40) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(W, y);
        ctx.stroke();
      }

      // Template-specific ambient motion layer
      if (activeScene.templateType === 'solar_system') {
        const cx = W * 0.5;
        const cy = H * 0.5;
        // Glowing sun
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.arc(cx, cy, 26 + Math.sin(phase * 3) * 2, 0, Math.PI * 2);
        ctx.fill();

        const orbits = [75, 120, 165, 215];
        const colors = ['#94A3B8', '#3B82F6', '#EF4444', '#D97706'];
        orbits.forEach((r, idx) => {
          ctx.strokeStyle = 'rgba(226,232,240,0.25)';
          ctx.beginPath();
          ctx.ellipse(cx, cy, r, r * 0.62, 0, 0, Math.PI * 2);
          ctx.stroke();
          const ang = phase * (1.2 - idx * 0.22) + idx * 1.3;
          const px = cx + Math.cos(ang) * r;
          const py = cy + Math.sin(ang) * r * 0.62;
          ctx.fillStyle = colors[idx];
          ctx.beginPath();
          ctx.arc(px, py, 8 + idx, 0, Math.PI * 2);
          ctx.fill();
        });
      } else if (activeScene.templateType === 'water_cycle') {
        // Animated ocean wave + rising evaporation particles + rain drops
        ctx.fillStyle = 'rgba(37, 99, 235, 0.18)';
        ctx.fillRect(0, H - 64, W, 64);
        for (let i = 0; i < 12; i++) {
          const rx = 100 + i * 52;
          const evapY = H - 70 - ((phase * 45 + i * 27) % 190);
          ctx.fillStyle = 'rgba(59, 130, 246, 0.45)';
          ctx.beginPath();
          ctx.arc(rx, evapY, 3, 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (activeScene.templateType === 'physics_motion') {
        // Smooth harmonic wave / trajectory arc
        ctx.strokeStyle = 'rgba(37, 99, 235, 0.35)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        for (let x = 40; x <= W - 40; x += 6) {
          const y = H * 0.52 + Math.sin(x * 0.025 - phase * 2.5) * 48;
          if (x === 40) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      } else if (activeScene.templateType === 'human_heart') {
        // Gentle rhythmic cardiac pulse ring
        const pulse = 1 + Math.abs(Math.sin(phase * 2.6)) * 0.14;
        ctx.strokeStyle = 'rgba(220, 38, 38, 0.22)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(W * 0.5, H * 0.5, 95 * pulse, 0, Math.PI * 2);
        ctx.stroke();
      }

      // Draw structured AI scene links & moving flow particles
      const nodes = activeScene.nodes || [];
      const nodeById = new Map(nodes.map((n) => [n.id, n]));
      const activeStep = activeScene.steps?.[activeStepIdx];

      for (const lk of activeScene.links || []) {
        const a = nodeById.get(lk.from);
        const b = nodeById.get(lk.to);
        if (!a || !b) continue;
        const ax = Math.max(60, Math.min(W - 60, Number(a.x)));
        const ay = Math.max(55, Math.min(H - 55, Number(a.y)));
        const bx = Math.max(60, Math.min(W - 60, Number(b.x)));
        const by = Math.max(55, Math.min(H - 55, Number(b.y)));

        ctx.strokeStyle =
          activeScene.templateType === 'solar_system' ? '#60A5FA' : '#2563EB';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();

        // Moving animated particle along the flow edge
        const t = (phase * 0.55) % 1;
        const px = ax + (bx - ax) * t;
        const py = ay + (by - ay) * t;
        ctx.fillStyle = '#F59E0B';
        ctx.beginPath();
        ctx.arc(px, py, 5.5, 0, Math.PI * 2);
        ctx.fill();

        if (lk.label) {
          ctx.fillStyle =
            activeScene.templateType === 'solar_system' ? '#CBD5E1' : '#334155';
          ctx.font = '600 11px Inter, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(lk.label, (ax + bx) / 2, (ay + by) / 2 - 8);
        }
      }

      // Draw structured AI scene nodes
      for (const n of nodes) {
        const nx = Math.max(60, Math.min(W - 60, Number(n.x)));
        const ny = Math.max(55, Math.min(H - 55, Number(n.y)));
        const isHighlighted = activeStep?.highlightNodeId === n.id;
        const baseR = Math.max(20, Math.min(34, Number(n.radius || 24)));
        const r = isHighlighted ? baseR + Math.sin(phase * 5) * 3.5 : baseR;

        if (isHighlighted) {
          ctx.fillStyle = 'rgba(37, 99, 235, 0.22)';
          ctx.beginPath();
          ctx.arc(nx, ny, r + 10, 0, Math.PI * 2);
          ctx.fill();
        }

        ctx.fillStyle = n.color || (isHighlighted ? '#2563EB' : '#0F172A');
        ctx.beginPath();
        ctx.arc(nx, ny, r, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.5;
        ctx.stroke();

        ctx.fillStyle =
          activeScene.templateType === 'solar_system' ? '#F8FAFC' : '#0F172A';
        ctx.font = '700 12px Inter, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(n.label, nx, ny + r + 16);
      }

      rafId = requestAnimationFrame(draw);
    };

    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [activeScene, playing, speed, activeStepIdx]);

  const updateStepField = (idx: number, field: 'title' | 'explanation', val: string) => {
    setActiveScene((prev) => {
      if (!prev) return prev;
      const steps = [...prev.steps];
      steps[idx] = { ...steps[idx], [field]: val };
      return { ...prev, steps };
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white border border-slate-200 rounded-2xl shadow-2xl w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-3 bg-slate-50">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-blue-600 text-white flex items-center justify-center">
              <Film className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">Draw-to-Animation AI</h2>
              <p className="text-xs text-slate-500">
                Convert whiteboard sketches into interactive animated explanations without replacing your original drawing.
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {/* Safety Assurance */}
          <div className="p-3 rounded-xl bg-blue-50 border border-blue-200 text-xs text-blue-900 flex items-center gap-2">
            <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0" />
            <span>
              Your original whiteboard drawing remains 100% preserved and untouched on the classroom canvas.
            </span>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {/* Teacher Generator Bar */}
          {isInstructor && (
            <div className="flex flex-wrap items-center gap-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3.5">
              <input
                type="text"
                value={hint}
                onChange={(e) => setHint(e.target.value)}
                placeholder="Optional hint (e.g., Water Cycle, Solar System, Human Heart, Projectile Motion, Triangle Construction)..."
                className="flex-1 min-w-[240px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
              />
              <button
                onClick={handleGenerate}
                disabled={generating}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 disabled:opacity-50"
              >
                {generating ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" /> Animating Board Sketch...
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" /> Animate Current Board
                  </>
                )}
              </button>
            </div>
          )}

          {/* Saved Animations Picker */}
          {savedList.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-500">Classroom Animations:</span>
              {savedList.map((item) => (
                <button
                  key={item.id}
                  onClick={() => {
                    setActiveScene(item.scene);
                    setActiveStepIdx(0);
                  }}
                  className={`px-3 py-1 rounded-lg border text-xs font-semibold ${
                    activeScene?.title === item.scene.title
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  {item.title}
                </button>
              ))}
            </div>
          )}

          {loading && !activeScene ? (
            <div className="py-16 flex items-center justify-center text-slate-500 gap-2 text-sm">
              <Loader2 className="w-5 h-5 animate-spin text-blue-600" /> Loading animations...
            </div>
          ) : !activeScene ? (
            <div className="py-16 text-center text-sm text-slate-500 border border-dashed border-slate-300 rounded-xl">
              Draw any diagram on the whiteboard (like a water cycle, solar system, heart, or geometry proof) and click “Animate Current Board”.
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
              {/* Interactive Canvas Stage */}
              <div className="lg:col-span-2 space-y-3">
                <div className="rounded-xl overflow-hidden border border-slate-300 bg-slate-900">
                  <canvas ref={canvasRef} width={800} height={440} className="w-full h-auto block" />
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3">
                  <div className="flex items-center gap-2">
                    <button
                      onClick={() => setPlaying((p) => !p)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
                    >
                      {playing ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                      {playing ? 'Pause' : 'Play'}
                    </button>
                    <label className="flex items-center gap-2 text-xs text-slate-600 font-medium">
                      Speed: {speed.toFixed(1)}×
                      <input
                        type="range"
                        min={0.3}
                        max={2.5}
                        step={0.1}
                        value={speed}
                        onChange={(e) => setSpeed(Number(e.target.value))}
                        className="w-24 accent-blue-600"
                      />
                    </label>
                  </div>
                  <span className="text-xs font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2.5 py-1 rounded-md">
                    Engine: {activeScene.templateType.replace(/_/g, ' ')}
                  </span>
                </div>
              </div>

              {/* Editable Animated Steps */}
              <div className="space-y-3">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">{activeScene.title}</h3>
                  <p className="text-xs text-slate-600 mt-0.5">{activeScene.summary}</p>
                </div>
                <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                  {(activeScene.steps || []).map((st, idx) => {
                    const isActive = idx === activeStepIdx;
                    return (
                      <div
                        key={idx}
                        onClick={() => setActiveStepIdx(idx)}
                        className={`p-3 rounded-xl border cursor-pointer transition-colors space-y-1.5 ${
                          isActive
                            ? 'bg-blue-50 border-blue-400'
                            : 'bg-white border-slate-200 hover:bg-slate-50'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-blue-700 uppercase">
                            Step {idx + 1}
                          </span>
                        </div>
                        {isInstructor ? (
                          <>
                            <input
                              type="text"
                              value={st.title}
                              onChange={(e) => updateStepField(idx, 'title', e.target.value)}
                              className="w-full text-xs font-bold text-slate-900 bg-transparent border-b border-transparent focus:border-blue-400 focus:outline-none"
                            />
                            <textarea
                              rows={2}
                              value={st.explanation}
                              onChange={(e) => updateStepField(idx, 'explanation', e.target.value)}
                              className="w-full text-xs text-slate-700 bg-transparent resize-none focus:outline-none"
                            />
                          </>
                        ) : (
                          <>
                            <p className="text-xs font-bold text-slate-900">{st.title}</p>
                            <p className="text-xs text-slate-700">{st.explanation}</p>
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
