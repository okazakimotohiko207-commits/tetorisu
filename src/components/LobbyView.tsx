import { useState, type FormEvent } from 'react';
import { ArrowRight, Check, Globe, Lock, Plus, Users, Loader2, Play } from 'lucide-react';
import type { PublicRoomSummary } from '../shared/types';
import type { ConnectionStatus } from '../lib/useMultiplayer';

interface LobbyViewProps {
  playerName: string;
  onChangePlayerName: (name: string) => void;
  status: ConnectionStatus;
  onlineCount: number;
  queueCount: number;
  queued: boolean;
  pingMs: number | null;
  publicRooms: PublicRoomSummary[];
  errorMessage: string | null;
  onClearError: () => void;
  onJoinMatchmaking: () => void;
  onLeaveMatchmaking: () => void;
  onCreateRoom: (roomName: string, isPrivate: boolean) => void;
  onJoinRoom: (code: string) => void;
  onStartSolo: () => void;
}

export function LobbyView({
  playerName,
  onChangePlayerName,
  status,
  onlineCount,
  queueCount,
  queued,
  pingMs,
  publicRooms,
  errorMessage,
  onClearError,
  onJoinMatchmaking,
  onLeaveMatchmaking,
  onCreateRoom,
  onJoinRoom,
  onStartSolo,
}: LobbyViewProps) {
  const [nameInput, setNameInput] = useState(playerName);
  const [roomCodeInput, setRoomCodeInput] = useState('');
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [newRoomName, setNewRoomName] = useState(`${playerName}のルーム`);
  const [isPrivate, setIsPrivate] = useState(false);
  const [savedNameFlash, setSavedNameFlash] = useState(false);

  const isConnected = status === 'CONNECTED';

  const handleSaveName = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = nameInput.trim();
    if (!cleaned) return;
    onChangePlayerName(cleaned);
    setNewRoomName(`${cleaned}のルーム`);
    setSavedNameFlash(true);
    window.setTimeout(() => setSavedNameFlash(false), 1200);
  };

  const handleJoinByCode = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = roomCodeInput.trim().toUpperCase();
    if (!cleaned) return;
    onJoinRoom(cleaned);
  };

  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    onCreateRoom(newRoomName.trim() || `${playerName}のルーム`, isPrivate);
    setCreateModalOpen(false);
  };

  const statusLabel =
    status === 'CONNECTED'
      ? `接続中${pingMs !== null ? ` · ${pingMs}ms` : ''}`
      : status === 'CONNECTING'
      ? '接続しています…'
      : status === 'RECONNECTING'
      ? '再接続しています…'
      : '切断されています';

  return (
    <div className="mx-auto flex w-full max-w-[1080px] flex-col gap-10 px-6 py-10 md:py-14">
      {/* Main Hero Split */}
      <section className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
        <div className="flex flex-col justify-between gap-8 lg:col-span-7">
          <div className="space-y-5">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
              <span className="inline-flex items-center gap-1.5 text-slate-300">
                <span
                  className={`h-2 w-2 rounded-full ${
                    status === 'CONNECTED'
                      ? 'bg-emerald-400'
                      : status === 'CONNECTING' || status === 'RECONNECTING'
                      ? 'bg-amber-400'
                      : 'bg-rose-400'
                  }`}
                  aria-hidden="true"
                />
                {statusLabel}
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">オンライン {onlineCount}人</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono-num">待機中 {queueCount}人</span>
            </div>

            <h1 className="font-display text-balance text-4xl font-bold tracking-tight text-white md:text-5xl md:leading-[1.12]">
              瞬間の判断で競う、
              <br />
              オンライン対戦テトリス。
            </h1>

            <p className="max-w-xl text-sm leading-relaxed text-slate-400 md:text-[15px]">
              同じミノ順の7種バッグとSRS回転、T-SpinやBack-to-Backの火力計算に対応。
              クイックマッチですぐに対戦するか、ルームコードを発行してフレンドと遊べます。
            </p>
          </div>

          {/* Primary Actions */}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            {queued ? (
              <button
                type="button"
                onClick={onLeaveMatchmaking}
                className="inline-flex min-h-[46px] items-center justify-center gap-2.5 rounded-lg bg-slate-800 px-6 py-3 text-sm font-semibold text-white transition-colors hover:bg-slate-700 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Loader2 className="h-4 w-4 animate-spin text-amber-400" />
                対戦相手を探しています（キャンセル）
              </button>
            ) : (
              <button
                type="button"
                disabled={!isConnected}
                onClick={onJoinMatchmaking}
                className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg bg-amber-500 px-6 py-3 text-sm font-semibold text-[#111318] transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
              >
                クイックマッチで対戦
                <ArrowRight className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              disabled={!isConnected}
              onClick={() => {
                setNewRoomName(`${playerName}のルーム`);
                setCreateModalOpen(true);
              }}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg border border-white/12 bg-[#181B22] px-5 py-3 text-sm font-medium text-slate-100 transition-colors hover:border-white/25 hover:bg-[#1E222B] disabled:cursor-not-allowed disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              ルームを作成
            </button>

            <button
              type="button"
              onClick={onStartSolo}
              className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg px-4 py-3 text-sm font-medium text-slate-300 transition-colors hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="h-4 w-4" />
              ソロ練習
            </button>
          </div>

          {errorMessage && (
            <div className="flex items-center justify-between gap-3 rounded-lg border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-sm text-rose-200">
              <span>{errorMessage}</span>
              <button
                type="button"
                onClick={onClearError}
                className="text-xs font-medium text-rose-300 hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                閉じる
              </button>
            </div>
          )}
        </div>

        {/* Right Panel: Player Profile & Join by Code */}
        <div className="flex flex-col justify-between gap-6 rounded-xl border border-white/10 bg-[#181B22] p-6 lg:col-span-5">
          <form onSubmit={handleSaveName} className="space-y-2.5">
            <label htmlFor="player-name-input" className="block text-xs font-medium text-slate-400">
              表示名
            </label>
            <div className="flex items-center gap-2">
              <input
                id="player-name-input"
                type="text"
                maxLength={16}
                value={nameInput}
                onChange={(e) => setNameInput(e.target.value)}
                placeholder="ニックネームを入力"
                className="min-h-[42px] w-full rounded-lg border border-white/10 bg-[#0C0E12] px-3.5 text-sm text-white placeholder:text-slate-600 focus:border-amber-500/60 focus:outline-none"
              />
              <button
                type="submit"
                className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-lg bg-white/8 px-4 text-xs font-medium text-slate-100 transition-colors hover:bg-white/14 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {savedNameFlash ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-emerald-400" />
                    保存済み
                  </>
                ) : (
                  '変更'
                )}
              </button>
            </div>
          </form>

          <div className="h-px bg-white/8" />

          <form onSubmit={handleJoinByCode} className="space-y-2.5">
            <label htmlFor="room-code-input" className="block text-xs font-medium text-slate-400">
              ルームコードで参加
            </label>
            <div className="flex items-center gap-2">
              <input
                id="room-code-input"
                type="text"
                maxLength={5}
                value={roomCodeInput}
                onChange={(e) => setRoomCodeInput(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                placeholder="例: AB3K7"
                className="font-mono-num min-h-[42px] w-full rounded-lg border border-white/10 bg-[#0C0E12] px-3.5 text-sm uppercase tracking-widest text-white placeholder:font-sans placeholder:tracking-normal placeholder:text-slate-600 focus:border-amber-500/60 focus:outline-none"
              />
              <button
                type="submit"
                disabled={!isConnected || roomCodeInput.trim().length < 3}
                className="inline-flex min-h-[42px] items-center justify-center rounded-lg bg-white/10 px-4 text-xs font-medium text-white transition-colors hover:bg-white/18 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
              >
                参加する
              </button>
            </div>
          </form>

          <p className="text-xs leading-relaxed text-slate-500">
            同じルームコードを持つリンクを共有すると、フレンドがそのまま入室できます。
          </p>
        </div>
      </section>

      {/* Open Public Rooms */}
      <section className="space-y-4">
        <div className="flex items-center justify-between border-b border-white/8 pb-3">
          <div className="flex items-baseline gap-3">
            <h2 className="text-base font-semibold text-white">公開ルーム一覧</h2>
            <span className="font-mono-num text-xs text-slate-400">{publicRooms.length}件</span>
          </div>
          <span className="text-xs text-slate-500">クリックして参加</span>
        </div>

        {publicRooms.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-white/10 bg-[#181B22]/50 py-12 text-center">
            <Users className="h-5 w-5 text-slate-500" />
            <div className="space-y-1">
              <p className="text-sm font-medium text-slate-300">現在待機中の公開ルームはありません</p>
              <p className="text-xs text-slate-500">ルームを作成して相手を待つか、クイックマッチをお試しください</p>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-white/8 rounded-xl border border-white/10 bg-[#181B22]">
            {publicRooms.map((item) => (
              <div
                key={item.code}
                className="flex flex-wrap items-center justify-between gap-4 px-5 py-4 transition-colors hover:bg-white/[0.02]"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-2.5">
                    <span className="truncate text-sm font-semibold text-white">{item.name}</span>
                    <span className="font-mono-num text-xs text-slate-400">{item.code}</span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-400">
                    <span>ホスト: {item.hostName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono-num">
                      {item.playerCount}/{item.maxPlayers}人
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={!isConnected}
                  onClick={() => onJoinRoom(item.code)}
                  className="inline-flex min-h-[38px] items-center justify-center rounded-lg bg-amber-500/15 px-4 text-xs font-semibold text-amber-300 transition-colors hover:bg-amber-500 hover:text-[#111318] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  入室する
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Create Room Modal */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-xs">
          <div className="w-full max-w-md rounded-xl border border-white/12 bg-[#181B22] p-6 shadow-2xl">
            <h3 className="text-lg font-semibold text-white">ルームを作成</h3>
            <p className="mt-1 text-xs text-slate-400">
              公開ルームは一覧に表示され、プライベートはコードを知っている人のみ参加できます。
            </p>

            <form onSubmit={handleCreateSubmit} className="mt-5 space-y-5">
              <div className="space-y-1.5">
                <label htmlFor="new-room-name" className="block text-xs font-medium text-slate-300">
                  ルーム名
                </label>
                <input
                  id="new-room-name"
                  type="text"
                  maxLength={24}
                  value={newRoomName}
                  onChange={(e) => setNewRoomName(e.target.value)}
                  className="min-h-[42px] w-full rounded-lg border border-white/10 bg-[#0C0E12] px-3.5 text-sm text-white focus:border-amber-500/60 focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setIsPrivate(false)}
                  className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                    !isPrivate
                      ? 'border-amber-500/60 bg-amber-500/12 text-amber-200'
                      : 'border-white/10 bg-[#0C0E12] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" />
                  公開ルーム
                </button>
                <button
                  type="button"
                  onClick={() => setIsPrivate(true)}
                  className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2.5 text-xs font-medium transition-colors cursor-pointer ${
                    isPrivate
                      ? 'border-amber-500/60 bg-amber-500/12 text-amber-200'
                      : 'border-white/10 bg-[#0C0E12] text-slate-400 hover:text-slate-200'
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" />
                  プライベート
                </button>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateModalOpen(false)}
                  className="min-h-[40px] rounded-lg px-4 text-xs font-medium text-slate-400 transition-colors hover:text-white cursor-pointer"
                >
                  キャンセル
                </button>
                <button
                  type="submit"
                  className="inline-flex min-h-[40px] items-center justify-center gap-1.5 rounded-lg bg-amber-500 px-5 text-xs font-semibold text-[#111318] transition-colors hover:bg-amber-400 cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5" />
                  作成して入室
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
