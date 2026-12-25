import { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX, Pause, Play, RotateCcw, Store, ArrowRight, Home, Hand } from 'lucide-react';
import { CrowdRushEngine } from './game/engine';
import { createDefaultSave } from './game/storage';
import { HudSnapshot, SaveData, SkinId, UpgradeKey } from './game/types';
import { CastleIcon, CoinIcon, CrowdIcon, TitleLockupSvg } from './components/GameIcons';
import { ShopModal } from './components/ShopModal';
import { PWAInstallButton } from './components/PWAInstallButton';

const INITIAL_HUD: HudSnapshot = {
  phase: 'title',
  level: 1,
  biomeNameHi: 'नीली घाटी',
  blueCount: 14,
  peakBlueCount: 14,
  redRemaining: 42,
  baseHp: 45,
  baseMaxHp: 45,
  progress: 0,
  coins: 0,
  levelCoinsEarned: 0,
  enemiesDefeated: 0,
  gateMultiplierHits: 0,
  muted: false,
  hasDragged: false,
  damageFlash: 0,
  lastGateText: '',
  lastGateSeq: 0,
};

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<CrowdRushEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [save, setSave] = useState<SaveData>(() => createDefaultSave());
  const [shopOpen, setShopOpen] = useState(false);
  const [gateFlashVisible, setGateFlashVisible] = useState(false);

  // Mount Three.js engine exactly once outside React render cycles
  useEffect(() => {
    const el = canvasMountRef.current;
    if (!el) return;

    const engine = new CrowdRushEngine(
      el,
      (nextHud) => setHud(nextHud),
      (nextSave) => setSave(nextSave),
    );
    engineRef.current = engine;

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  // Transient crisp gate pop callout (×2! / ×3! / ×5!)
  useEffect(() => {
    if (hud.lastGateSeq === 0 || !hud.lastGateText) return;
    setGateFlashVisible(true);
    const t = window.setTimeout(() => setGateFlashVisible(false), 680);
    return () => window.clearTimeout(t);
  }, [hud.lastGateSeq, hud.lastGateText]);

  const handleStart = () => {
    setShopOpen(false);
    engineRef.current?.startGame();
  };

  const handleNextLevel = () => {
    setShopOpen(false);
    engineRef.current?.nextLevel();
  };

  const handleRetry = () => {
    setShopOpen(false);
    engineRef.current?.retryLevel();
  };

  const handleTogglePause = () => engineRef.current?.togglePause();
  const handleToggleMute = () => engineRef.current?.toggleMute();
  const handleHome = () => {
    setShopOpen(false);
    engineRef.current?.returnToTitle();
  };
  const handleSelectSkin = (id: SkinId) => engineRef.current?.selectOrBuySkin(id) ?? false;
  const handleBuyUpgrade = (key: UpgradeKey) => engineRef.current?.buyUpgrade(key) ?? false;

  const baseHpPct = Math.max(0, Math.min(100, (hud.baseHp / Math.max(1, hud.baseMaxHp)) * 100));

  return (
    <div className="relative w-full h-full overflow-hidden bg-[#102033]">
      {/* Isolated Full-Viewport WebGL Canvas Container */}
      <div
        ref={canvasMountRef}
        className="absolute inset-0 w-full h-full cursor-grab active:cursor-grabbing"
      />

      {/* Active Gameplay HUD (pointer-events-none wrapper, >=85% unobstructed playfield, NO backdrop-filter) */}
      {(hud.phase === 'playing' || hud.phase === 'paused') && (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col justify-between p-3 sm:p-5">
          {/* Top Perimeter Bar */}
          <div className="flex items-start justify-between gap-2">
            {/* Top-Left: Level + Blue Crowd Counter */}
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-white/95 drop-shadow-[0_1px_4px_rgba(0,0,0,0.65)]">
                <span>लेवल {hud.level}</span>
                <span aria-hidden="true">·</span>
                <span className="text-sky-100">{hud.biomeNameHi}</span>
              </div>
              <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#0b192c]/85 border border-sky-400/35 text-white shadow-md">
                <CrowdIcon className="w-5 h-5" />
                <span className="font-num font-bold text-lg leading-none">{hud.blueCount}</span>
              </div>
            </div>

            {/* Top-Center: Enemy Citadel Base HP Bar */}
            <div className="flex flex-col items-center gap-1 flex-1 max-w-[200px] sm:max-w-[260px] mt-0.5">
              <div className="flex items-center justify-between w-full text-[11px] sm:text-xs font-bold text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.75)]">
                <span className="flex items-center gap-1">
                  <CastleIcon className="w-3.5 h-3.5" /> दुश्मन बेस
                </span>
                <span className="font-num">{hud.baseHp}</span>
              </div>
              <div className="w-full h-3 rounded-md bg-[#0b192c]/85 border border-white/25 overflow-hidden p-[2px]">
                <div
                  className="h-full w-full rounded-sm transition-transform duration-150 origin-left"
                  style={{
                    transform: `scaleX(${baseHpPct / 100})`,
                    background: 'linear-gradient(90deg, #ef4444 0%, #f97316 100%)',
                  }}
                />
              </div>
              {/* Thin distance progress hairline */}
              <div className="w-3/4 h-1 rounded-full bg-white/25 overflow-hidden mt-0.5">
                <div
                  className="h-full bg-sky-300"
                  style={{ width: `${Math.round(hud.progress * 100)}%` }}
                />
              </div>
            </div>

            {/* Top-Right: Coins + Audio + Pause */}
            <div className="flex items-center gap-2 pointer-events-auto">
              <div className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-xl bg-[#0b192c]/85 border border-amber-400/35 text-amber-200 shadow-md">
                <CoinIcon className="w-4 h-4 sm:w-5 sm:h-5" />
                <span className="font-num font-bold text-sm sm:text-base leading-none">{hud.coins}</span>
              </div>
              <button
                onClick={handleToggleMute}
                className="btn-tactile w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#0b192c]/85 border border-white/20 flex items-center justify-center text-white hover:bg-[#152d4d] cursor-pointer"
                aria-label={hud.muted ? 'आवाज़ चालू करें' : 'आवाज़ बंद करें'}
              >
                {hud.muted ? <VolumeX className="w-4 h-4 sm:w-5 sm:h-5" /> : <Volume2 className="w-4 h-4 sm:w-5 sm:h-5" />}
              </button>
              <button
                onClick={handleTogglePause}
                className="btn-tactile w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-[#0b192c]/85 border border-white/20 flex items-center justify-center text-white hover:bg-[#152d4d] cursor-pointer"
                aria-label="रोकें"
              >
                {hud.phase === 'paused' ? <Play className="w-4 h-4 sm:w-5 sm:h-5" /> : <Pause className="w-4 h-4 sm:w-5 sm:h-5" />}
              </button>
            </div>
          </div>

          {/* Floating multiplier callout (e.g. ×5!) */}
          <div
            className={`self-center mt-6 font-display font-extrabold text-5xl sm:text-6xl tracking-tight transition-all duration-200 ${
              gateFlashVisible ? 'opacity-100 scale-110' : 'opacity-0 scale-90'
            } ${hud.lastGateText.startsWith('×') || hud.lastGateText.startsWith('+') ? 'text-amber-300' : 'text-rose-400'}`}
            style={{ textShadow: '0 4px 16px rgba(15, 23, 42, 0.7)' }}
            aria-live="polite"
          >
            {hud.lastGateText}
          </div>

          {/* Bottom Drag Guide (fades out after first drag) */}
          <div className="relative h-14 flex items-end justify-center pb-1">
            {!hud.hasDragged && hud.phase === 'playing' && (
              <div className="drag-hint-float absolute bottom-1 left-1/2 flex flex-col items-center gap-1.5">
                <div className="w-40 h-2 rounded-full bg-[#0b192c]/65 border border-white/30 relative flex items-center justify-center">
                  <div className="drag-thumb-anim w-8 h-8 rounded-full bg-amber-400 border-2 border-white shadow-lg flex items-center justify-center text-slate-950">
                    <Hand className="w-4 h-4" />
                  </div>
                </div>
                <span
                  className="text-xs font-bold text-white whitespace-nowrap"
                  style={{ textShadow: '0 2px 6px rgba(15,23,42,0.8)' }}
                >
                  उंगली से खींचकर गेट की दिशा बदलें
                </span>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Title Screen Overlay over Live 3D World */}
      {hud.phase === 'title' && !shopOpen && (
        <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between p-5 sm:p-8">
          {/* Quiet top-right coin + audio */}
          <div className="flex items-center justify-between">
            <div className="text-xs sm:text-sm font-bold text-white/95 drop-shadow-[0_2px_6px_rgba(15,23,42,0.75)]">
              लेवल {save.level}
              {save.bestCrowd > 0 && (
                <>
                  <span className="mx-1.5" aria-hidden="true">·</span>
                  <span>सर्वश्रेष्ठ भीड़ {save.bestCrowd}</span>
                </>
              )}
            </div>
            <div className="flex items-center gap-2 pointer-events-auto">
              <div className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#0b192c]/85 border border-amber-400/35 text-amber-200 shadow">
                <CoinIcon className="w-4 h-4" />
                <span className="font-num font-bold text-sm">{save.coins}</span>
              </div>
              <button
                onClick={handleToggleMute}
                className="btn-tactile w-9 h-9 rounded-xl bg-[#0b192c]/85 border border-white/20 flex items-center justify-center text-white hover:bg-[#152d4d] cursor-pointer"
                aria-label={hud.muted ? 'आवाज़ चालू करें' : 'आवाज़ बंद करें'}
              >
                {hud.muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Upper calm sky title lockup */}
          <div className="self-center -mt-4 sm:-mt-8">
            <TitleLockupSvg />
          </div>

          {/* Lower action cluster leaving center 3D bridge completely visible */}
          <div className="flex flex-col items-center gap-3 pb-2 pointer-events-auto">
            <button
              onClick={handleStart}
              className="btn-tactile px-10 py-4 rounded-2xl bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950 font-display font-extrabold text-2xl shadow-[0_6px_0_#92400e,0_14px_30px_rgba(15,23,42,0.45)] flex items-center gap-2.5 cursor-pointer whitespace-nowrap"
            >
              <Play className="w-6 h-6 fill-slate-950" />
              <span>खेल शुरू करें</span>
            </button>

            <div className="flex items-center justify-center gap-2.5 flex-wrap">
              <button
                onClick={() => setShopOpen(true)}
                className="btn-tactile px-5 py-2.5 rounded-xl bg-[#0b192c]/90 hover:bg-[#152d4d] border border-white/25 text-white text-sm font-bold flex items-center gap-2 shadow-lg cursor-pointer whitespace-nowrap"
              >
                <Store className="w-4 h-4 text-amber-300" />
                <span>स्किन और अपग्रेड</span>
              </button>
              <PWAInstallButton />
            </div>

            <p
              className="text-xs font-semibold text-white/90 text-center"
              style={{ textShadow: '0 2px 6px rgba(15,23,42,0.85)' }}
            >
              उंगली से खींचकर दिशा बदलें · ← → / A D · Space शुरू
            </p>
          </div>
        </div>
      )}

      {/* Pause Modal */}
      {hud.phase === 'paused' && !shopOpen && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#07111e]/70">
          <div className="w-full max-w-xs rounded-2xl bg-[#0e1f36] border border-white/15 p-6 text-white shadow-2xl flex flex-col items-center gap-3">
            <h2 className="font-display text-3xl font-extrabold mb-1">खेल रुका है</h2>
            <button
              onClick={handleTogglePause}
              className="btn-tactile w-full py-3 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-bold text-base flex items-center justify-center gap-2 cursor-pointer"
            >
              <Play className="w-5 h-5 fill-slate-950" /> जारी रखें
            </button>
            <button
              onClick={handleRetry}
              className="btn-tactile w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" /> फिर से खेलें
            </button>
            <button
              onClick={() => setShopOpen(true)}
              className="btn-tactile w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Store className="w-4 h-4 text-amber-300" /> स्किन और अपग्रेड
            </button>
            <PWAInstallButton compact />
            <button
              onClick={handleHome}
              className="btn-tactile w-full py-2.5 rounded-xl bg-transparent hover:bg-white/10 text-slate-300 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer"
            >
              <Home className="w-4 h-4" /> मुख्य मेनू
            </button>
          </div>
        </div>
      )}

      {/* Victory Modal */}
      {hud.phase === 'victory' && !shopOpen && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#07111e]/72">
          <div className="w-full max-w-sm rounded-2xl bg-[#0e1f36] border border-amber-400/40 p-6 text-white shadow-2xl flex flex-col items-center gap-4">
            <div className="text-center">
              <div className="text-xs font-bold text-amber-300">दुश्मन का किला ध्वस्त!</div>
              <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-white mt-0.5">
                लेवल {hud.level} जीत लिया!
              </h2>
            </div>

            <div className="w-full grid grid-cols-3 gap-2 text-center py-3 border-y border-white/10">
              <div>
                <div className="text-[11px] text-slate-300">सिक्के मिले</div>
                <div className="mt-1 font-num font-bold text-lg text-amber-300 flex items-center justify-center gap-1">
                  <CoinIcon className="w-4 h-4" />+{hud.levelCoinsEarned}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-300">सबसे बड़ी भीड़</div>
                <div className="mt-1 font-num font-bold text-lg text-sky-300">{hud.peakBlueCount}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-300">दुश्मन हारे</div>
                <div className="mt-1 font-num font-bold text-lg text-rose-300">{hud.enemiesDefeated}</div>
              </div>
            </div>

            <div className="w-full flex flex-col gap-2.5">
              <button
                onClick={handleNextLevel}
                className="btn-tactile w-full py-3.5 rounded-xl bg-gradient-to-b from-amber-300 to-amber-500 text-slate-950 font-display font-extrabold text-xl shadow-[0_4px_0_#92400e] flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>अगला लेवल {hud.level + 1}</span>
                <ArrowRight className="w-5 h-5" />
              </button>
              <button
                onClick={() => setShopOpen(true)}
                className="btn-tactile w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Store className="w-4 h-4 text-amber-300" />
                <span>स्किन और अपग्रेड ({save.coins} सिक्के)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Defeat Modal */}
      {hud.phase === 'defeat' && !shopOpen && (
        <div className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#07111e]/75">
          <div className="w-full max-w-sm rounded-2xl bg-[#0e1f36] border border-rose-500/40 p-6 text-white shadow-2xl flex flex-col items-center gap-4">
            <div className="text-center">
              <div className="text-xs font-bold text-rose-300">भीड़ खत्म हो गई</div>
              <h2 className="font-display text-3xl font-extrabold text-white mt-0.5">
                लेवल {hud.level} — हार
              </h2>
            </div>

            <div className="w-full grid grid-cols-3 gap-2 text-center py-3 border-y border-white/10">
              <div>
                <div className="text-[11px] text-slate-300">सिक्के मिले</div>
                <div className="mt-1 font-num font-bold text-lg text-amber-300 flex items-center justify-center gap-1">
                  <CoinIcon className="w-4 h-4" />+{hud.levelCoinsEarned}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-slate-300">सबसे बड़ी भीड़</div>
                <div className="mt-1 font-num font-bold text-lg text-sky-300">{hud.peakBlueCount}</div>
              </div>
              <div>
                <div className="text-[11px] text-slate-300">दुश्मन हारे</div>
                <div className="mt-1 font-num font-bold text-lg text-rose-300">{hud.enemiesDefeated}</div>
              </div>
            </div>

            <div className="w-full flex flex-col gap-2.5">
              <button
                onClick={handleRetry}
                className="btn-tactile w-full py-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-white font-display font-extrabold text-xl shadow flex items-center justify-center gap-2 cursor-pointer"
              >
                <RotateCcw className="w-5 h-5" />
                <span>फिर से कोशिश करें</span>
              </button>
              <button
                onClick={() => setShopOpen(true)}
                className="btn-tactile w-full py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-white font-bold text-sm flex items-center justify-center gap-2 cursor-pointer"
              >
                <Store className="w-4 h-4 text-amber-300" />
                <span>ताकत बढ़ाएँ (अपग्रेड)</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Skins & Upgrades Modal */}
      {shopOpen && (
        <ShopModal
          save={save}
          onClose={() => setShopOpen(false)}
          onSelectSkin={handleSelectSkin}
          onBuyUpgrade={handleBuyUpgrade}
        />
      )}
    </div>
  );
}
