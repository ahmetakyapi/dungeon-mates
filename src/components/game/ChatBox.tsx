'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { CLASS_STATS } from '../../../shared/types';
import type { PlayerClass } from '../../../shared/types';
import { Button, KeyHint, Panel, Icon, type IconName } from './ui';

const MAX_MESSAGES = 50;

export type ChatMessage = {
  id: string;
  playerId: string;
  name: string;
  text: string;
  timestamp: number;
  playerClass?: PlayerClass;
};

type ChatBoxProps = {
  messages: ChatMessage[];
  onSend: (text: string) => void;
  /** In-game: a folded button in the bottom-right corner that opens upward. */
  compact?: boolean;
};

const QUICK_CHAT: readonly { text: string; icon: IconName }[] = [
  { text: 'Buraya gel!', icon: 'target' },
  { text: 'Dikkat!', icon: 'trap' },
  { text: 'Yardım!', icon: 'heart' },
  { text: 'İyi oyun!', icon: 'star' },
];

const FALLBACK_COLORS = ['#ef8a6b', '#c9a0ff', '#5fd3a8', '#f5c04a', '#7fb4ff', '#f29ac0', '#6fd6e6', '#ffa25e'] as const;

function nameColor(playerId: string, playerClass?: PlayerClass): string {
  if (playerClass && CLASS_STATS[playerClass]) return CLASS_STATS[playerClass].color;
  let hash = 0;
  for (let i = 0; i < playerId.length; i++) hash = (hash * 31 + playerId.charCodeAt(i)) | 0;
  return FALLBACK_COLORS[Math.abs(hash) % FALLBACK_COLORS.length];
}

function isTyping(target: EventTarget | null): boolean {
  const el = target as HTMLElement | null;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable);
}

export function ChatBox({ messages, onSend, compact = false }: ChatBoxProps) {
  const [isOpen, setIsOpen] = useState(!compact);
  const [value, setValue] = useState('');
  const [unread, setUnread] = useState(0);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const seenRef = useRef(messages.length);
  const openRef = useRef(isOpen);
  openRef.current = isOpen;

  const shown = messages.length > MAX_MESSAGES ? messages.slice(-MAX_MESSAGES) : messages;

  // Keep the newest line in view; count what arrives while folded.
  useEffect(() => {
    const list = listRef.current;
    if (list) list.scrollTop = list.scrollHeight;
    if (messages.length > seenRef.current && !openRef.current) setUnread((n) => n + messages.length - seenRef.current);
    seenRef.current = messages.length;
  }, [messages.length, isOpen]);

  // In a run, Enter opens the chat and puts the cursor in it.
  useEffect(() => {
    if (!compact) return;
    const onKey = (e: KeyboardEvent) => {
      // defaultPrevented: an overlay (prologue, boss intro, tutorial) used this Enter to skip.
      if (e.key !== 'Enter' || e.repeat || e.defaultPrevented || isTyping(e.target) || document.querySelector('.gu-scrim')) return;
      e.preventDefault();
      setIsOpen(true);
      setUnread(0);
      window.setTimeout(() => inputRef.current?.focus(), 0);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [compact]);

  const send = useCallback((text: string) => {
    const trimmed = text.trim();
    if (trimmed.length === 0) return;
    onSend(trimmed.slice(0, 100));
  }, [onSend]);

  const handleSubmit = useCallback((e: React.FormEvent) => {
    e.preventDefault();
    send(value);
    setValue('');
  }, [send, value]);

  const toggle = useCallback(() => {
    setIsOpen((v) => !v);
    setUnread(0);
  }, []);

  const handleInputKey = useCallback((e: React.KeyboardEvent<HTMLInputElement>) => {
    // Typing must not move the hero or open the pause menu.
    e.stopPropagation();
    e.nativeEvent.stopImmediatePropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      inputRef.current?.blur();
      if (compact) setIsOpen(false);
    }
  }, [compact]);

  const body = (
    <>
      <div
        ref={listRef}
        className={`flex flex-col gap-1 overflow-y-auto px-3 py-2.5 ${compact ? 'max-h-44' : 'h-40 lg:h-48'}`}
        role="log"
        aria-live="polite"
        aria-label="Sohbet mesajları"
      >
        {shown.length === 0 && (
          <p className="gu-label">Henüz mesaj yok. İlk selamı sen ver.</p>
        )}
        {shown.map((msg) => (
          <p key={msg.id} className="break-words text-[14px] leading-snug text-[color:var(--gu-parch)]">
            <span className="font-semibold" style={{ color: nameColor(msg.playerId, msg.playerClass) }}>{msg.name}</span>
            <span className="text-[color:var(--gu-mute)]">: </span>
            {msg.text}
          </p>
        ))}
      </div>

      <div className="flex flex-wrap gap-0.5 px-2 pb-1.5">
        {QUICK_CHAT.map((preset) => (
          <button
            key={preset.text}
            type="button"
            className="gu-chip"
            onClick={() => send(preset.text)}
          >
            <Icon name={preset.icon} size={16} />
            {preset.text}
          </button>
        ))}
      </div>

      <form onSubmit={handleSubmit} className="flex items-center gap-2 px-2 pb-2.5">
        <input
          ref={inputRef}
          type="text"
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleInputKey}
          onKeyUp={(e) => e.stopPropagation()}
          maxLength={100}
          placeholder="Mesaj yaz"
          aria-label="Mesaj"
          className="gu-input flex-1"
          data-size="sm"
        />
        <Button type="submit" size="sm" variant="ember" disabled={value.trim().length === 0}>Gönder</Button>
      </form>
    </>
  );

  if (compact) {
    return (
      <div className="gu pointer-events-none fixed bottom-3 right-3 z-30 flex w-[320px] max-w-[calc(100vw-24px)] flex-col items-end gap-2">
        {isOpen && (
          <Panel hud className="pointer-events-auto w-full">
            {body}
          </Panel>
        )}
        <Button
          size="sm"
          variant={unread > 0 ? 'ember' : 'stone'}
          className="pointer-events-auto"
          onClick={toggle}
          aria-expanded={isOpen}
        >
          <Icon name="chat" size={16} />
          {isOpen ? 'Sohbeti Gizle' : unread > 0 ? `Sohbet (${unread} yeni)` : 'Sohbet'}
          {!isOpen && <KeyHint>Enter</KeyHint>}
        </Button>
      </div>
    );
  }

  // Lobby: always part of the page, foldable.
  return (
    <Panel className="w-full">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left focus-visible:outline focus-visible:outline-[3px] focus-visible:outline-[#ffd98a]"
      >
        <span className="flex items-center gap-2 text-[15px] font-semibold text-[color:var(--gu-parch)]">
          <Icon name="chat" size={16} color="var(--gu-torch)" />
          Sohbet
          {unread > 0 && !isOpen && <span className="gu-num text-[13px] text-[color:var(--gu-torch)]">{unread} yeni</span>}
        </span>
        <Icon name={isOpen ? 'up' : 'down'} size={16} color="var(--gu-dim)" />
      </button>
      {isOpen && <div className="gu-rule" />}
      {isOpen && body}
    </Panel>
  );
}
