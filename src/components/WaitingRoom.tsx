import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, Copy, LogOut, Send, Play, ShieldCheck, Globe, Lock } from 'lucide-react';
import type { RoomState } from '../shared/types';

interface WaitingRoomProps {
  room: RoomState;
  clientId: string;
  onSetReady: (ready: boolean) => void;
  onStart: () => void;
  onLeave: () => void;
  onSendChat: (text: string) => void;
}

export function WaitingRoom({
  room,
  clientId,
  onSetReady,
  onStart,
  onLeave,
  onSendChat,
}: WaitingRoomProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [chatInput, setChatInput] = useState('');
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const me = room.players.find((p) => p.id === clientId);
  const isHost = room.hostId === clientId;
  const isFull = room.players.length >= 2;

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [room.chat.length]);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1500);
    } catch {
      // ignore
    }
  };

  const copyInviteLink = async () => {
    try {
      const url = `${window.location.origin}${window.location.pathname}?room=${room.code}`;
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 1500);
    } catch {
      // ignore
    }
  };

  const handleChatSubmit = (e: FormEvent) => {
    e.preventDefault();
    const cleaned = chatInput.trim();
    if (!cleaned) return;
    onSendChat(cleaned);
    setChatInput('');
  };

  const quickMessages = ['よろしく！', '準備OKです', 'もう一回いこう！', 'いい試合でした'];

  return (
    <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-6 px-6 py-10">
      {/* Room Header */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
        <div className="space-y-1.5">
          <div className="flex items-center gap-2 text-xs text-slate-400">
            {room.isPrivate ? (
              <>
                <Lock className="h-3.5 w-3.5" />
                <span>プライベートルーム</span>
              </>
            ) : (
              <>
                <Globe className="h-3.5 w-3.5" />
                <span>公開ルーム</span>
              </>
            )}
            <span aria-hidden="true">·</span>
            <span className="font-mono-num">{room.players.length}/2人</span>
          </div>
          <h1 className="font-display text-2xl font-bold text-white">{room.name}</h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={copyCode}
            className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-white/12 bg-[#181B22] px-3.5 text-xs font-medium text-slate-200 transition-colors hover:border-white/25 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="text-slate-400">コード</span>
            <span className="font-mono-num text-sm font-bold tracking-widest text-amber-400">{room.code}</span>
            {copiedCode ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5 text-slate-400" />}
          </button>

          <button
            type="button"
            onClick={copyInviteLink}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-white/12 bg-[#181B22] px-3.5 text-xs font-medium text-slate-200 transition-colors hover:border-white/25 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedLink ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5 text-slate-400" />}
            {copiedLink ? 'コピーしました' : '招待リンクをコピー'}
          </button>

          <button
            type="button"
            onClick={onLeave}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-slate-400 transition-colors hover:text-rose-300 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            退室
          </button>
        </div>
      </div>

      {/* Main Content Split */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Player Slots & Actions */}
        <div className="flex flex-col gap-5 lg:col-span-7">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {[0, 1].map((slotIdx) => {
              const p = room.players[slotIdx];
              if (!p) {
                return (
                  <div
                    key={slotIdx}
                    className="flex min-h-[160px] flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-white/12 bg-[#181B22]/40 p-5 text-center"
                  >
                    <p className="text-sm font-medium text-slate-400">対戦相手を待っています</p>
                    <p className="text-xs text-slate-500">ルームコード「{room.code}」を共有してください</p>
                  </div>
                );
              }

              const isMe = p.id === clientId;
              const isSlotHost = p.id === room.hostId;

              return (
                <div
                  key={p.id}
                  className={`flex min-h-[160px] flex-col justify-between rounded-xl border p-5 transition-colors ${
                    p.ready
                      ? 'border-emerald-500/40 bg-[#181B22]'
                      : 'border-white/10 bg-[#181B22]'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-xs text-slate-400">
                      <span>{isSlotHost ? 'ホスト' : 'ゲスト'}</span>
                      {isMe && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-amber-300">あなた</span>
                        </>
                      )}
                    </div>
                    <p className="truncate text-lg font-semibold text-white">{p.name}</p>
                    <p className="font-mono-num text-xs text-slate-400">勝利数 {p.wins}</p>
                  </div>

                  <div className="flex items-center justify-between border-t border-white/8 pt-3 text-xs">
                    <span className={p.connected ? 'text-slate-400' : 'text-rose-400'}>
                      {p.connected ? '接続中' : '再接続待ち'}
                    </span>
                    <span className={`font-semibold ${p.ready ? 'text-emerald-400' : 'text-slate-400'}`}>
                      {p.ready ? '準備完了' : '待機中'}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Ready / Start Controls */}
          <div className="flex flex-wrap items-center gap-3 pt-1">
            {me && (
              <button
                type="button"
                onClick={() => onSetReady(!me.ready)}
                className={`inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-lg px-5 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  me.ready
                    ? 'bg-emerald-500/18 text-emerald-300 border border-emerald-500/40 hover:bg-emerald-500/25'
                    : 'bg-white/10 text-white hover:bg-white/16'
                }`}
              >
                <ShieldCheck className="h-4 w-4" />
                {me.ready ? '準備完了を解除' : '準備OKにする'}
              </button>
            )}

            {isHost && (
              <button
                type="button"
                disabled={!isFull}
                onClick={onStart}
                className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-lg bg-amber-500 px-6 text-sm font-semibold text-[#111318] transition-colors hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-40 whitespace-nowrap cursor-pointer"
              >
                <Play className="h-4 w-4" />
                対戦を開始する
              </button>
            )}
          </div>

          <p className="text-xs text-slate-500">
            両プレイヤーが「準備OK」にすると自動でカウントダウンが始まります。ホストは相手が入室していればいつでも開始できます。
          </p>
        </div>

        {/* Room Chat */}
        <div className="flex h-[340px] flex-col rounded-xl border border-white/10 bg-[#181B22] lg:col-span-5">
          <div className="border-b border-white/8 px-4 py-3 text-xs font-medium text-slate-300">
            ルームチャット
          </div>

          <div className="flex-1 space-y-2.5 overflow-y-auto px-4 py-3 text-sm">
            {room.chat.length === 0 ? (
              <p className="py-8 text-center text-xs text-slate-500">メッセージを送って挨拶しましょう</p>
            ) : (
              room.chat.map((msg) => (
                <div key={msg.id} className="space-y-0.5">
                  {msg.system ? (
                    <p className="text-xs text-slate-500">{msg.text}</p>
                  ) : (
                    <div className="flex flex-col">
                      <span className="text-[11px] font-medium text-slate-400">
                        {msg.senderName}
                      </span>
                      <p className="break-words text-sm text-slate-100">{msg.text}</p>
                    </div>
                  )}
                </div>
              ))
            )}
            <div ref={chatEndRef} />
          </div>

          <div className="border-t border-white/8 p-3 space-y-2">
            <div className="flex flex-wrap gap-1.5">
              {quickMessages.map((qm) => (
                <button
                  key={qm}
                  type="button"
                  onClick={() => onSendChat(qm)}
                  className="rounded-md bg-white/5 px-2 py-1 text-[11px] text-slate-300 transition-colors hover:bg-white/12 hover:text-white cursor-pointer"
                >
                  {qm}
                </button>
              ))}
            </div>
            <form onSubmit={handleChatSubmit} className="flex items-center gap-2">
              <input
                type="text"
                maxLength={140}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="メッセージを入力…"
                className="min-h-[38px] w-full rounded-lg border border-white/10 bg-[#0C0E12] px-3 text-xs text-white placeholder:text-slate-600 focus:border-amber-500/60 focus:outline-none"
              />
              <button
                type="submit"
                aria-label="送信"
                className="inline-flex h-[38px] w-[38px] items-center justify-center rounded-lg bg-amber-500 text-[#111318] transition-colors hover:bg-amber-400 shrink-0 cursor-pointer"
              >
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
