import { X } from 'lucide-react';
import type { GameSettings } from '../shared/types';

interface ControlsModalProps {
  open: boolean;
  settings: GameSettings;
  onUpdateSettings: (next: GameSettings) => void;
  onClose: () => void;
}

const KEY_ROWS: Array<{ action: string; keys: string[] }> = [
  { action: '左右移動', keys: ['←', '→'] },
  { action: 'ソフトドロップ', keys: ['↓'] },
  { action: 'ハードドロップ', keys: ['Space'] },
  { action: '右回転（時計回り）', keys: ['↑', 'X'] },
  { action: '左回転（反時計回り）', keys: ['Z'] },
  { action: '180°回転', keys: ['A'] },
  { action: 'ホールド', keys: ['C', 'Shift'] },
  { action: '一時停止（ソロのみ）', keys: ['P', 'Esc'] },
];

export function ControlsModal({ open, settings, onUpdateSettings, onClose }: ControlsModalProps) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-xl border border-white/12 bg-[#181B22] p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-white/8 pb-4">
          <h2 className="text-lg font-semibold text-white">操作方法・設定</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-white/8 hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mt-5 grid grid-cols-1 gap-6 sm:grid-cols-2">
          <div className="space-y-2.5">
            <h3 className="text-xs font-medium text-slate-400">キーボード操作</h3>
            <div className="divide-y divide-white/6">
              {KEY_ROWS.map((row) => (
                <div key={row.action} className="flex items-center justify-between py-2 text-xs">
                  <span className="text-slate-300">{row.action}</span>
                  <div className="flex items-center gap-1">
                    {row.keys.map((k) => (
                      <kbd
                        key={k}
                        className="font-mono-num rounded border border-white/15 bg-[#0C0E12] px-1.5 py-0.5 text-[11px] font-medium text-slate-100"
                      >
                        {k}
                      </kbd>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-4">
            <h3 className="text-xs font-medium text-slate-400">プレイ設定</h3>

            <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer">
              <span>ゴーストピース表示</span>
              <input
                type="checkbox"
                checked={settings.showGhost}
                onChange={(e) => onUpdateSettings({ ...settings, showGhost: e.target.checked })}
                className="h-4 w-4 accent-amber-500 cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between text-xs text-slate-200 cursor-pointer">
              <span>効果音</span>
              <input
                type="checkbox"
                checked={settings.soundEnabled}
                onChange={(e) => onUpdateSettings({ ...settings, soundEnabled: e.target.checked })}
                className="h-4 w-4 accent-amber-500 cursor-pointer"
              />
            </label>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>音量</span>
                <span className="font-mono-num text-slate-400">{Math.round(settings.volume * 100)}%</span>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(settings.volume * 100)}
                onChange={(e) =>
                  onUpdateSettings({ ...settings, volume: Number(e.target.value) / 100 })
                }
                className="w-full accent-amber-500"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>横移動ディレイ (DAS)</span>
                <span className="font-mono-num text-slate-400">{settings.das}ms</span>
              </div>
              <input
                type="range"
                min={80}
                max={250}
                step={5}
                value={settings.das}
                onChange={(e) => onUpdateSettings({ ...settings, das: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs text-slate-300">
                <span>横移動速度 (ARR)</span>
                <span className="font-mono-num text-slate-400">{settings.arr}ms</span>
              </div>
              <input
                type="range"
                min={10}
                max={80}
                step={5}
                value={settings.arr}
                onChange={(e) => onUpdateSettings({ ...settings, arr: Number(e.target.value) })}
                className="w-full accent-amber-500"
              />
            </div>
          </div>
        </div>

        <div className="mt-6 flex justify-end border-t border-white/8 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] rounded-lg bg-amber-500 px-5 text-xs font-semibold text-[#111318] transition-colors hover:bg-amber-400 cursor-pointer"
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
