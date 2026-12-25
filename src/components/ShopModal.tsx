import React, { useState } from 'react';
import { Check, Lock, Sparkles, Shield, Zap, Users, Coins, X } from 'lucide-react';
import { getUpgradeCost, SaveData, SkinId, SKINS, UpgradeKey, UPGRADES } from '../game/types';
import { CoinIcon } from './GameIcons';

interface ShopModalProps {
  save: SaveData;
  onClose: () => void;
  onSelectSkin: (id: SkinId) => boolean;
  onBuyUpgrade: (key: UpgradeKey) => boolean;
}

const UPGRADE_ICONS: Record<UpgradeKey, React.ReactNode> = {
  startCrowd: <Users className="w-5 h-5 text-sky-400" />,
  moveSpeed: <Zap className="w-5 h-5 text-amber-400" />,
  attackPower: <Shield className="w-5 h-5 text-rose-400" />,
  coinBonus: <Coins className="w-5 h-5 text-yellow-400" />,
};

export function ShopModal({ save, onClose, onSelectSkin, onBuyUpgrade }: ShopModalProps) {
  const [tab, setTab] = useState<'upgrades' | 'skins'>('upgrades');

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#07111e]/75"
      role="dialog"
      aria-modal="true"
      aria-label="स्किन और अपग्रेड"
    >
      <div className="w-full max-w-lg rounded-2xl bg-[#0e1f36] border border-white/15 shadow-2xl overflow-hidden text-white">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <Sparkles className="w-5 h-5 text-amber-400" />
            <h2 className="font-display text-xl font-bold tracking-tight whitespace-nowrap">
              स्किन और अपग्रेड
            </h2>
          </div>

          <div className="flex items-center gap-4">
            <div className="flex items-center gap-1.5 text-amber-300 font-num font-bold text-base">
              <CoinIcon className="w-5 h-5" />
              <span>{save.coins}</span>
            </div>
            <button
              onClick={onClose}
              className="btn-tactile w-9 h-9 rounded-lg flex items-center justify-center bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              aria-label="बंद करें"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Interactive Tab Selector */}
        <div className="px-5 pt-4">
          <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#081526]">
            <button
              onClick={() => setTab('upgrades')}
              className={`btn-tactile py-2.5 px-4 rounded-lg text-sm font-bold cursor-pointer whitespace-nowrap ${
                tab === 'upgrades'
                  ? 'bg-blue-600 text-white shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              अपग्रेड (Upgrades)
            </button>
            <button
              onClick={() => setTab('skins')}
              className={`btn-tactile py-2.5 px-4 rounded-lg text-sm font-bold cursor-pointer whitespace-nowrap ${
                tab === 'skins'
                  ? 'bg-blue-600 text-white shadow'
                  : 'text-slate-300 hover:text-white'
              }`}
            >
              स्किन्स (Skins)
            </button>
          </div>
        </div>

        {/* Content */}
        <div className="p-5 max-h-[60vh] overflow-y-auto">
          {tab === 'upgrades' ? (
            <div className="flex flex-col gap-3">
              {UPGRADES.map((up) => {
                const cur = save.upgrades[up.key];
                const isMax = cur >= up.maxLevel;
                const cost = getUpgradeCost(up, cur);
                const canAfford = save.coins >= cost;

                return (
                  <div
                    key={up.key}
                    className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-white/5 border border-white/10"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 shrink-0 rounded-lg bg-[#081526] flex items-center justify-center">
                        {UPGRADE_ICONS[up.key]}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-baseline gap-2">
                          <span className="font-bold text-sm sm:text-base text-white truncate">
                            {up.nameHi}
                          </span>
                          <span className="font-num text-xs text-sky-300 shrink-0">
                            लेवल {cur}/{up.maxLevel}
                          </span>
                        </div>
                        <p className="text-xs text-slate-300 truncate">{up.descHi}</p>
                        {/* Level progress ticks */}
                        <div className="flex gap-1 mt-1.5">
                          {Array.from({ length: up.maxLevel }).map((_, i) => (
                            <span
                              key={i}
                              className={`h-1.5 flex-1 rounded-sm ${
                                i < cur ? 'bg-amber-400' : 'bg-white/15'
                              }`}
                            />
                          ))}
                        </div>
                      </div>
                    </div>

                    <button
                      onClick={() => onBuyUpgrade(up.key)}
                      disabled={isMax || !canAfford}
                      className={`btn-tactile shrink-0 min-w-[92px] py-2.5 px-3 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap ${
                        isMax
                          ? 'bg-emerald-700/60 text-emerald-100 cursor-default'
                          : canAfford
                            ? 'bg-amber-500 hover:bg-amber-400 text-slate-950 shadow'
                            : 'bg-white/10 text-slate-400 cursor-not-allowed'
                      }`}
                    >
                      {isMax ? (
                        <span>पूरा</span>
                      ) : (
                        <>
                          <CoinIcon className="w-4 h-4" />
                          <span className="font-num">{cost}</span>
                        </>
                      )}
                    </button>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {SKINS.map((skin) => {
                const unlocked = save.unlockedSkins.includes(skin.id);
                const selected = save.selectedSkin === skin.id;
                const canAfford = save.coins >= skin.cost;

                return (
                  <button
                    key={skin.id}
                    onClick={() => onSelectSkin(skin.id)}
                    disabled={!unlocked && !canAfford}
                    className={`btn-tactile p-3.5 rounded-xl border text-left flex flex-col items-center gap-2.5 cursor-pointer ${
                      selected
                        ? 'bg-blue-600/30 border-sky-400'
                        : 'bg-white/5 border-white/10 hover:bg-white/10'
                    } ${!unlocked && !canAfford ? 'opacity-65 cursor-not-allowed' : ''}`}
                  >
                    {/* 3D-inspired warrior color swatch */}
                    <div
                      className="relative w-14 h-14 rounded-xl flex items-center justify-center shadow-inner"
                      style={{
                        background: `linear-gradient(155deg, ${skin.swatchAccent} 0%, ${skin.swatchPrimary} 70%)`,
                      }}
                    >
                      <svg viewBox="0 0 36 36" className="w-10 h-10" aria-hidden="true">
                        <circle cx="18" cy="12" r="6" fill="rgba(255,255,255,0.92)" />
                        <rect x="13" y="10" width="10" height="3.2" rx="1.5" fill={skin.swatchPrimary} />
                        <path
                          d="M9 30C9 23.5 13 19.5 18 19.5C23 19.5 27 23.5 27 30"
                          fill="rgba(255,255,255,0.88)"
                        />
                      </svg>
                    </div>

                    <div className="text-center w-full">
                      <div className="text-xs font-bold text-white truncate">{skin.nameHi}</div>
                      <div className="mt-1 flex items-center justify-center gap-1 text-xs font-bold">
                        {selected ? (
                          <span className="text-sky-300 flex items-center gap-1">
                            <Check className="w-3.5 h-3.5" /> चुना गया
                          </span>
                        ) : unlocked ? (
                          <span className="text-emerald-300">इस्तेमाल करें</span>
                        ) : (
                          <span className="text-amber-300 font-num flex items-center gap-1">
                            <Lock className="w-3 h-3" /> {skin.cost}
                          </span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
