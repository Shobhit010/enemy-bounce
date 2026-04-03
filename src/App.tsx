import { useEffect, useRef, useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Play, RotateCcw, Activity, Trophy } from 'lucide-react';

// --- Constants & Types ---

const GRAVITY = 0.4;
const BOUNCE_FORCE = -12;
const FORWARD_SPEED = 5;
const COMBO_TIMEOUT = 2000;
const ENEMY_SPAWN_INTERVAL = 1500;
const CANVAS_WIDTH = 800;
const CANVAS_HEIGHT = 600;

type EnemyType = 'static' | 'moving' | 'jumping' | 'timed';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  color: string;
  size: number;
}

interface Enemy {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
  type: EnemyType;
  color: string;
  phase: number;
  isHit: boolean;
  hitTime: number;
}

interface Player {
  x: number;
  y: number;
  vy: number;
  vx: number;
  width: number;
  height: number;
  isJumping: boolean;
  stretch: number;
  trail: { x: number; y: number }[];
}

// --- Utils ---

const randomRange = (min: number, max: number) => Math.random() * (max - min) + min;

const COLORS = {
  player: '#00f2ff',
  playerGlow: 'rgba(0, 242, 255, 0.5)',
  enemy: '#ff0055',
  enemyGlow: 'rgba(255, 0, 85, 0.4)',
  background: '#0a0a12',
  accent: '#7000ff',
};

// --- Audio System ---

const audioCtx = typeof window !== 'undefined' ? new (window.AudioContext || (window as any).webkitAudioContext)() : null;

const playSound = (freq: number, type: OscillatorType = 'sine', duration = 0.1, volume = 0.1) => {
  if (!audioCtx) return;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  
  osc.type = type;
  osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
  osc.frequency.exponentialRampToValueAtTime(freq * 0.5, audioCtx.currentTime + duration);
  
  gain.gain.setValueAtTime(volume, audioCtx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.01, audioCtx.currentTime + duration);
  
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  
  osc.start();
  osc.stop(audioCtx.currentTime + duration);
};

// --- Main Component ---

export default function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [gameState, setGameState] = useState<'idle' | 'playing' | 'gameover'>('idle');
  const [score, setScore] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);
  const [highScore, setHighScore] = useState(() => {
    const saved = localStorage.getItem('enemy-bounce-highscore');
    return saved ? parseInt(saved, 10) : 0;
  });
  const [distance, setDistance] = useState(0);
  const level = Math.floor(distance / 50) + 1;
  const [lastLevel, setLastLevel] = useState(1);
  const [showLevelUp, setShowLevelUp] = useState(false);
  const [shake, setShake] = useState(0);

  useEffect(() => {
    if (shake > 0) {
      const timer = setTimeout(() => setShake(0), 100);
      return () => clearTimeout(timer);
    }
  }, [shake]);

  useEffect(() => {
    if (level > lastLevel) {
      setLastLevel(level);
      setShowLevelUp(true);
      playSound(440, 'sine', 0.5, 0.1);
      setTimeout(() => setShowLevelUp(false), 2000);
    }
  }, [level, lastLevel]);
  
  const gameRef = useRef({
    player: {
      x: 100,
      y: 300,
      vy: 0,
      vx: FORWARD_SPEED,
      width: 40,
      height: 40,
      isJumping: false,
      stretch: 1,
      trail: [],
    } as Player,
    enemies: [] as Enemy[],
    particles: [] as Particle[],
    lastSpawnTime: 0,
    lastComboTime: 0,
    cameraX: 0,
    frameCount: 0,
  });

  const resetGame = useCallback(() => {
    gameRef.current = {
      player: {
        x: 100,
        y: 300,
        vy: 0,
        vx: FORWARD_SPEED,
        width: 40,
        height: 40,
        isJumping: false,
        stretch: 1,
        trail: [],
      },
      enemies: [
        { id: 'start', x: 100, y: 450, width: 60, height: 20, type: 'static', color: COLORS.enemy, phase: 0, isHit: false, hitTime: 0 },
        { id: '1', x: 400, y: 400, width: 60, height: 20, type: 'static', color: COLORS.enemy, phase: 0, isHit: false, hitTime: 0 },
        { id: '2', x: 700, y: 350, width: 60, height: 20, type: 'moving', color: COLORS.enemy, phase: 0, isHit: false, hitTime: 0 },
      ],
      particles: [],
      lastSpawnTime: Date.now(),
      lastComboTime: Date.now(),
      cameraX: 0,
      frameCount: 0,
    };
    setScore(0);
    setCombo(0);
    setDistance(0);
    setGameState('playing');
    playSound(600, 'sine', 0.2, 0.1);
  }, []);

  const spawnEnemy = useCallback((cameraX: number) => {
    const types: EnemyType[] = ['static', 'moving', 'jumping'];
    const type = types[Math.floor(Math.random() * types.length)];
    const x = cameraX + CANVAS_WIDTH + randomRange(50, 200);
    const y = randomRange(200, 500);
    
    const newEnemy: Enemy = {
      id: Math.random().toString(36).substr(2, 9),
      x,
      y,
      width: 60,
      height: 20,
      type,
      color: COLORS.enemy,
      phase: Math.random() * Math.PI * 2,
      isHit: false,
      hitTime: 0,
    };
    
    gameRef.current.enemies.push(newEnemy);
  }, []);

  const createParticles = (x: number, y: number, color: string, count: number) => {
    for (let i = 0; i < count; i++) {
      gameRef.current.particles.push({
        x,
        y,
        vx: randomRange(-5, 5),
        vy: randomRange(-5, 5),
        life: 1,
        color,
        size: randomRange(2, 6),
      });
    }
  };

  const update = useCallback(() => {
    if (gameState !== 'playing') return;

    const { player, enemies, particles } = gameRef.current;
    gameRef.current.frameCount++;

    // Player Physics
    player.vy += GRAVITY;
    player.y += player.vy;
    
    // Dynamic speed based on distance
    const currentSpeed = FORWARD_SPEED + (distance / 100);
    player.vx = currentSpeed;
    player.x += player.vx;

    // Camera follow
    gameRef.current.cameraX = player.x - 150;

    // Trail
    if (gameRef.current.frameCount % 2 === 0) {
      player.trail.push({ x: player.x, y: player.y });
      if (player.trail.length > 20) player.trail.shift();
    }

    // Squash & Stretch
    const targetStretch = 1 + Math.abs(player.vy) * 0.05;
    player.stretch += (targetStretch - player.stretch) * 0.2;

    // Enemy Updates & Collision
    enemies.forEach((enemy) => {
      // Movement logic
      const speedMult = 1 + (level * 0.1);
      if (enemy.type === 'moving') {
        enemy.y += Math.sin(gameRef.current.frameCount * 0.05 * speedMult + enemy.phase) * 2 * speedMult;
      } else if (enemy.type === 'jumping') {
        enemy.y += Math.sin(gameRef.current.frameCount * 0.1 * speedMult + enemy.phase) * 5 * speedMult;
      }

      // Collision detection (top of enemy)
      const isColliding = 
        player.x + player.width/2 > enemy.x - enemy.width/2 &&
        player.x - player.width/2 < enemy.x + enemy.width/2 &&
        player.y + player.height/2 > enemy.y - enemy.height/2 &&
        player.y - player.height/2 < enemy.y + enemy.height/2 &&
        player.vy > 0;

      if (isColliding) {
        player.vy = BOUNCE_FORCE;
        player.y = enemy.y - enemy.height/2 - player.height/2;
        
        enemy.isHit = true;
        enemy.hitTime = Date.now();
        
        // Combo logic
        setCombo(prev => {
          const next = prev + 1;
          if (next > maxCombo) setMaxCombo(next);
          return next;
        });
        setScore(prev => prev + 100 * (combo + 1));
        gameRef.current.lastComboTime = Date.now();
        
        // Effects
        setShake(10);
        playSound(200 + combo * 50, 'square', 0.15, 0.05);
        createParticles(player.x, player.y + player.height/2, COLORS.player, 15);
        createParticles(enemy.x, enemy.y, COLORS.enemy, 10);
      }
    });

    // Combo timeout
    if (Date.now() - gameRef.current.lastComboTime > COMBO_TIMEOUT && combo > 0) {
      setCombo(0);
    }

    // Particle updates
    gameRef.current.particles = particles.filter(p => {
      p.x += p.vx;
      p.y += p.vy;
      p.life -= 0.02;
      return p.life > 0;
    });

    // Spawning
    if (Date.now() - gameRef.current.lastSpawnTime > ENEMY_SPAWN_INTERVAL) {
      spawnEnemy(gameRef.current.cameraX);
      gameRef.current.lastSpawnTime = Date.now();
    }

    // Cleanup off-screen enemies
    gameRef.current.enemies = enemies.filter(e => e.x > gameRef.current.cameraX - 100);

    // Game Over
    if (player.y > CANVAS_HEIGHT + 100) {
      setGameState('gameover');
      playSound(100, 'sawtooth', 0.5, 0.1);
      setHighScore(prev => {
        const next = Math.max(prev, score);
        localStorage.setItem('enemy-bounce-highscore', next.toString());
        return next;
      });
    }

    setDistance(Math.floor(player.x / 100));
  }, [gameState, combo, maxCombo, spawnEnemy]);

  const draw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const { player, enemies, particles, cameraX } = gameRef.current;

    // Clear
    ctx.fillStyle = COLORS.background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Grid/Background details
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.lineWidth = 1;
    const gridSize = 50;
    const offsetX = -(cameraX % gridSize);
    for (let x = offsetX; x < canvas.width; x += gridSize) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, canvas.height);
      ctx.stroke();
    }

    // Draw Trail
    if (player.trail.length > 1) {
      ctx.beginPath();
      ctx.moveTo(player.trail[0].x - cameraX, player.trail[0].y);
      for (let i = 1; i < player.trail.length; i++) {
        const alpha = i / player.trail.length;
        ctx.strokeStyle = `rgba(0, 242, 255, ${alpha * 0.5})`;
        ctx.lineWidth = 4 * alpha * (1 + combo * 0.1);
        ctx.lineTo(player.trail[i].x - cameraX, player.trail[i].y);
      }
      ctx.stroke();
    }

    // Draw Particles
    particles.forEach(p => {
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x - cameraX, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;

    // Draw Enemies
    enemies.forEach(enemy => {
      const x = enemy.x - cameraX;
      const y = enemy.y;
      
      // Glow
      ctx.fillStyle = COLORS.enemyGlow;
      ctx.beginPath();
      ctx.ellipse(x, y, enemy.width * 0.8, enemy.height * 2, 0, 0, Math.PI * 2);
      ctx.fill();

      // Body
      ctx.fillStyle = enemy.color;
      ctx.beginPath();
      ctx.roundRect(x - enemy.width/2, y - enemy.height/2, enemy.width, enemy.height, 5);
      ctx.fill();
      
      // Inner glow
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.stroke();
    });

    // Draw Player
    const px = player.x - cameraX;
    const py = player.y;
    const s = player.stretch;
    const w = player.width / s;
    const h = player.height * s;

    // Player Glow
    ctx.fillStyle = COLORS.playerGlow;
    ctx.beginPath();
    ctx.arc(px, py, player.width * (1 + combo * 0.2), 0, Math.PI * 2);
    ctx.fill();

    // Player Body
    ctx.fillStyle = COLORS.player;
    ctx.beginPath();
    ctx.roundRect(px - w/2, py - h/2, w, h, 10);
    ctx.fill();
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Eyes
    ctx.fillStyle = '#000';
    const eyeOffset = 8;
    const eyeSize = 4;
    ctx.beginPath();
    ctx.arc(px - eyeOffset, py - 5, eyeSize, 0, Math.PI * 2);
    ctx.arc(px + eyeOffset, py - 5, eyeSize, 0, Math.PI * 2);
    ctx.fill();

  }, [combo]);

  useEffect(() => {
    let animationFrameId: number;
    const loop = () => {
      update();
      draw();
      animationFrameId = requestAnimationFrame(loop);
    };
    animationFrameId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(animationFrameId);
  }, [update, draw]);

  const handleJump = () => {
    if (gameState === 'idle') {
      resetGame();
    } else if (gameState === 'playing') {
      // Slam mechanic: if in air, propel downwards
      if (gameRef.current.player.vy < 10) {
        gameRef.current.player.vy = 15; // Fast downward force
        setShake(5);
        playSound(150, 'sine', 0.1, 0.05);
        createParticles(gameRef.current.player.x, gameRef.current.player.y, COLORS.player, 5);
      }
    } else if (gameState === 'gameover') {
      resetGame();
    }
  };

  return (
    <div 
      className="relative w-full h-screen bg-[#050508] flex flex-col items-center justify-center overflow-hidden font-sans text-white"
      onMouseDown={handleJump}
      onTouchStart={handleJump}
    >
      {/* Background Ambient Glow */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-purple-900/20 blur-[120px] rounded-full" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-blue-900/20 blur-[120px] rounded-full" />
      </div>

      {/* Game Canvas Container */}
      <motion.div 
        animate={shake > 0 ? {
          x: [0, -shake, shake, -shake, 0],
          y: [0, shake, -shake, shake, 0]
        } : {}}
        transition={{ duration: 0.1 }}
        className="relative z-10 w-full max-w-4xl aspect-[4/3] bg-black/40 rounded-2xl border border-white/10 shadow-2xl overflow-hidden backdrop-blur-sm"
      >
        <canvas
          ref={canvasRef}
          width={CANVAS_WIDTH}
          height={CANVAS_HEIGHT}
          className="w-full h-full object-contain"
        />

        {/* HUD */}
        <div className="absolute top-0 left-0 w-full p-6 flex justify-between items-start pointer-events-none">
          <div className="flex flex-col gap-1">
            <div className="text-xs font-mono text-white/40 uppercase tracking-widest">Score</div>
            <div className="text-3xl font-bold tabular-nums tracking-tighter">{score.toLocaleString()}</div>
          </div>

          <div className="flex flex-col items-center gap-1">
            <div className="text-xs font-mono text-white/40 uppercase tracking-widest">Level</div>
            <div className="text-xl font-bold tabular-nums">{level}</div>
          </div>
          
          <div className="flex flex-col items-end gap-1">
            <div className="text-xs font-mono text-white/40 uppercase tracking-widest">Speed</div>
            <div className="text-xl font-bold tabular-nums">{(gameRef.current.player.vx * 10).toFixed(0)}</div>
          </div>
          
          <div className="flex flex-col items-end gap-1">
            <div className="text-xs font-mono text-white/40 uppercase tracking-widest">Distance</div>
            <div className="text-xl font-bold tabular-nums">{distance}m</div>
          </div>
        </div>

        {/* Combo Counter */}
        <AnimatePresence>
          {combo > 1 && (
            <motion.div
              initial={{ scale: 0.5, opacity: 0, x: -20 }}
              animate={{ scale: 1, opacity: 1, x: 0 }}
              exit={{ scale: 1.5, opacity: 0 }}
              key={combo}
              className="absolute top-1/2 left-10 -translate-y-1/2 pointer-events-none"
            >
              <div className="flex flex-col items-center">
                <div className="text-6xl font-black italic text-cyan-400 drop-shadow-[0_0_20px_rgba(34,211,238,0.8)]">
                  {combo}x
                </div>
                <div className="text-xs font-mono text-cyan-400/60 uppercase tracking-[0.3em] -mt-2">
                  Combo
                </div>
                <motion.div 
                  initial={{ width: '100%' }}
                  animate={{ width: '0%' }}
                  transition={{ duration: COMBO_TIMEOUT / 1000, ease: 'linear' }}
                  className="h-1 bg-cyan-400 mt-2 rounded-full"
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Level Up Notification */}
        <AnimatePresence>
          {showLevelUp && (
            <motion.div
              initial={{ scale: 0.5, opacity: 0, y: 20 }}
              animate={{ scale: 1, opacity: 1, y: 0 }}
              exit={{ scale: 1.5, opacity: 0 }}
              className="absolute top-1/3 left-1/2 -translate-x-1/2 flex flex-col items-center pointer-events-none"
            >
              <div className="text-4xl font-black text-yellow-400 drop-shadow-2xl uppercase tracking-tighter">
                Level {level}
              </div>
              <div className="text-xs font-mono text-yellow-400/60 uppercase tracking-[0.5em]">
                Speed Increased
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Overlay States */}
        <AnimatePresence>
          {gameState === 'idle' && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 flex flex-col items-center justify-center bg-black/60 backdrop-blur-md"
            >
              <motion.div
                animate={{ y: [0, -10, 0] }}
                transition={{ duration: 2, repeat: Infinity, ease: "easeInOut" }}
                className="mb-8"
              >
                <div className="w-20 h-20 bg-cyan-500 rounded-2xl flex items-center justify-center shadow-[0_0_40px_rgba(6,182,212,0.5)] border-2 border-white/20">
                  <Activity className="w-10 h-10 text-white" />
                </div>
              </motion.div>
              <h1 className="text-5xl font-black tracking-tighter mb-2 text-transparent bg-clip-text bg-gradient-to-b from-white to-white/60">
                ENEMY BOUNCE
              </h1>
              {highScore > 0 && (
                <div className="flex items-center gap-2 mb-4 px-3 py-1 bg-yellow-400/10 border border-yellow-400/20 rounded-full">
                  <Trophy className="w-3 h-3 text-yellow-400" />
                  <span className="text-[10px] font-mono text-yellow-400 uppercase tracking-widest">Best: {highScore.toLocaleString()}</span>
                </div>
              )}
              <p className="text-white/40 font-mono text-sm tracking-widest mb-8 uppercase">
                Jump on enemies to maintain flow
              </p>
              <button 
                onClick={resetGame}
                className="group relative px-8 py-4 bg-white text-black font-bold rounded-full overflow-hidden transition-transform hover:scale-105 active:scale-95"
              >
                <div className="relative z-10 flex items-center gap-2">
                  <Play className="w-5 h-5 fill-current" />
                  START EXPERIENCE
                </div>
                <div className="absolute inset-0 bg-gradient-to-r from-cyan-400 to-blue-500 opacity-0 group-hover:opacity-100 transition-opacity" />
              </button>
            </motion.div>
          )}

          {gameState === 'gameover' && (
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 flex flex-col items-center justify-center bg-red-950/40 backdrop-blur-xl"
            >
              <h2 className="text-6xl font-black tracking-tighter mb-2 text-white">GAME OVER</h2>
              <div className="flex gap-8 mb-8">
                <div className="text-center">
                  <div className="text-xs font-mono text-white/40 uppercase mb-1">Final Score</div>
                  <div className="text-3xl font-bold">{score.toLocaleString()}</div>
                </div>
                <div className="text-center">
                  <div className="text-xs font-mono text-white/40 uppercase mb-1">High Score</div>
                  <div className="text-3xl font-bold text-yellow-400">{highScore.toLocaleString()}</div>
                </div>
                <div className="text-center">
                  <div className="text-xs font-mono text-white/40 uppercase mb-1">Max Combo</div>
                  <div className="text-3xl font-bold text-cyan-400">{maxCombo}x</div>
                </div>
              </div>
              <button 
                onClick={resetGame}
                className="flex items-center gap-2 px-8 py-4 bg-white text-black font-bold rounded-full transition-transform hover:scale-105 active:scale-95"
              >
                <RotateCcw className="w-5 h-5" />
                RETRY
              </button>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* Instructions Footer */}
      <div className="mt-8 flex gap-12 text-white/20 font-mono text-[10px] uppercase tracking-[0.4em]">
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-cyan-500 shadow-[0_0_10px_rgba(6,182,212,1)]" />
          Click to Start
        </div>
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-blue-400 shadow-[0_0_10px_rgba(96,165,250,1)]" />
          Air Click to Slam
        </div>
        <div className="flex items-center gap-2">
          <div className="w-2 h-2 rounded-full bg-pink-500 shadow-[0_0_10px_rgba(236,72,153,1)]" />
          Bounce to Chain
        </div>
      </div>

      {/* Decorative Elements */}
      <div className="fixed top-10 right-10 flex items-center gap-4 text-white/10">
        <Activity className="w-4 h-4" />
        <div className="h-[1px] w-20 bg-white/10" />
        <span className="text-[10px] font-mono tracking-widest uppercase">System Active</span>
      </div>
    </div>
  );
}
