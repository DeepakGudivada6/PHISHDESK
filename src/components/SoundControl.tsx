import React, { useState, useRef, useEffect } from 'react';
import { Volume2, VolumeX, Play, SlidersHorizontal } from 'lucide-react';
import { soundEngine, SOUND_CATALOG, SoundName } from '../lib/sounds';

interface SoundControlProps {
  soundEnabled: boolean;
  onToggleSound: () => void;
  volume: number;
  onVolumeChange: (v: number) => void;
}

export const SoundControl: React.FC<SoundControlProps> = ({
  soundEnabled,
  onToggleSound,
  volume,
  onVolumeChange,
}) => {
  const [open, setOpen] = useState(false);
  const [lastPlayed, setLastPlayed] = useState<SoundName | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [open]);

  const handlePreview = (id: SoundName) => {
    setLastPlayed(id);
    soundEngine.play(id, true);
    window.setTimeout(() => setLastPlayed((curr) => (curr === id ? null : curr)), 450);
  };

  return (
    <div ref={ref} className="relative flex items-center gap-1 shrink-0">
      <button
        type="button"
        onClick={onToggleSound}
        aria-label={soundEnabled ? 'Mute sound effects' : 'Unmute sound effects'}
        title={soundEnabled ? 'Sound effects on' : 'Sound effects muted'}
        className={`inline-flex items-center justify-center w-9 h-9 rounded border transition-colors whitespace-nowrap shrink-0 ${
          soundEnabled
            ? 'bg-surface-container-high border-outline-variant text-primary hover:bg-surface-bright'
            : 'bg-surface-container-low border-outline-variant text-on-surface-variant hover:text-on-surface'
        }`}
      >
        {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
      </button>

      <button
        type="button"
        onClick={() => {
          soundEngine.play('click');
          setOpen((v) => !v);
        }}
        aria-label="Open sound preview panel"
        aria-expanded={open}
        title="Preview sound effects"
        className={`inline-flex items-center justify-center w-9 h-9 rounded border transition-colors whitespace-nowrap shrink-0 ${
          open
            ? 'bg-primary text-on-primary border-primary'
            : 'bg-surface-container-high border-outline-variant text-on-surface-variant hover:text-on-surface hover:bg-surface-bright'
        }`}
      >
        <SlidersHorizontal className="w-4 h-4" />
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Sound Effects Controls"
          className="absolute right-0 top-11 z-50 w-80 max-w-[calc(100vw-2rem)] rounded-md bg-surface-container border border-outline-variant p-4 shadow-2xl"
        >
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-outline-variant">
            <div>
              <h3 className="font-title text-sm font-semibold text-on-surface">Audio Feedback</h3>
              <p className="text-xs text-on-surface-variant">Zero-delay trimmed Web Audio</p>
            </div>
            <button
              type="button"
              onClick={onToggleSound}
              className={`px-2.5 py-1 rounded text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                soundEnabled
                  ? 'bg-primary text-on-primary'
                  : 'bg-surface-container-high text-on-surface-variant border border-outline-variant'
              }`}
            >
              {soundEnabled ? 'Enabled' : 'Muted'}
            </button>
          </div>

          <div className="py-3 border-b border-outline-variant flex items-center gap-3">
            <span className="text-xs font-medium text-on-surface-variant shrink-0">Volume</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={volume}
              aria-label="Sound volume"
              onChange={(e) => onVolumeChange(Number(e.target.value))}
              className="w-full accent-[#4EDEA3] cursor-pointer"
            />
            <span className="font-mono text-xs text-on-surface tabular-nums w-9 text-right">
              {Math.round(volume * 100)}%
            </span>
          </div>

          <div className="pt-3 flex flex-col gap-1 max-h-64 overflow-y-auto">
            {SOUND_CATALOG.map((item) => {
              const active = lastPlayed === item.id;
              const accentClass =
                item.accent === 'error'
                  ? 'text-error'
                  : item.accent === 'secondary'
                    ? 'text-secondary'
                    : 'text-primary';
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handlePreview(item.id)}
                  className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded text-left transition-colors ${
                    active
                      ? 'bg-surface-bright'
                      : 'hover:bg-surface-container-high'
                  }`}
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-on-surface truncate">
                      {item.label}
                      {item.custom && (
                        <span className="ml-1.5 font-mono text-[10px] font-medium text-primary">
                          MP3
                        </span>
                      )}
                      {item.isNew && (
                        <span className="ml-1 font-mono text-[10px] font-medium text-secondary">
                          NEW
                        </span>
                      )}
                    </p>
                    <p className="text-[11px] text-on-surface-variant truncate">{item.description}</p>
                  </div>
                  <span
                    className={`inline-flex items-center justify-center w-7 h-7 rounded bg-surface-container-lowest border border-outline-variant shrink-0 ${accentClass}`}
                  >
                    <Play className="w-3 h-3 fill-current" />
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};
