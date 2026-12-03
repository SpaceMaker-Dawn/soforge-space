import { createContext, useContext, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import { AlertTriangle, CheckCircle, Info, X, XCircle } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { cx, Portal } from '../utils.js';

export type UiMessageType = 'success' | 'error' | 'warning' | 'info' | 'loading';

export interface UiMessageOptions {
  title?: ReactNode;
  description?: ReactNode;
  duration?: number;
}

export interface UiMessageItem extends UiMessageOptions {
  type: UiMessageType;
  content: ReactNode | string;
  key: number;
  duration: number;
  closed: boolean;
}

const MAX_MESSAGES = 5;
const DEFAULT_DURATION = 3200;
const EMPTY_MESSAGES: UiMessageItem[] = [];
const STATUS_ICONS: Record<Exclude<UiMessageType, 'loading'>, LucideIcon> = {
  success: CheckCircle,
  error: XCircle,
  warning: AlertTriangle,
  info: Info
};

let messages = EMPTY_MESSAGES;
let seed = 0;
const listeners = new Set<() => void>();
const timers = new Map<number, ReturnType<typeof setTimeout>>();

function isBrowser() {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

function emitChange() {
  for (const listener of listeners) listener();
}

function clearTimer(key: number) {
  const timer = timers.get(key);
  if (timer === undefined) return;
  clearTimeout(timer);
  timers.delete(key);
}

function closeMessage(key: number) {
  clearTimer(key);
  if (!messages.some((item) => item.key === key)) return;
  messages = messages.filter((item) => item.key !== key);
  emitChange();
}

function pushMessage(
  type: UiMessageType,
  content: ReactNode | string,
  options: UiMessageOptions = {}
): number {
  if (!isBrowser()) return -1;

  const key = (seed += 1);
  const duration = type === 'loading' ? 0 : (options.duration ?? DEFAULT_DURATION);
  const item: UiMessageItem = {
    type,
    content,
    key,
    duration,
    closed: false,
    title: options.title,
    description: options.description
  };
  const nextMessages = [...messages, item];
  const removed =
    nextMessages.length > MAX_MESSAGES
      ? nextMessages.splice(0, nextMessages.length - MAX_MESSAGES)
      : [];

  for (const removedItem of removed) clearTimer(removedItem.key);

  messages = nextMessages;
  emitChange();

  if (duration > 0 && messages.some((messageItem) => messageItem.key === key)) {
    timers.set(
      key,
      setTimeout(() => closeMessage(key), duration)
    );
  }

  return key;
}

export const message = {
  success: (content: ReactNode | string, options?: UiMessageOptions) =>
    pushMessage('success', content, options),
  error: (content: ReactNode | string, options?: UiMessageOptions) =>
    pushMessage('error', content, options),
  warning: (content: ReactNode | string, options?: UiMessageOptions) =>
    pushMessage('warning', content, options),
  info: (content: ReactNode | string, options?: UiMessageOptions) =>
    pushMessage('info', content, options),
  loading: (content: ReactNode | string, options?: UiMessageOptions) =>
    pushMessage('loading', content, options),
  close: closeMessage,
  clear: () => {
    for (const timer of timers.values()) clearTimeout(timer);
    timers.clear();
    if (messages.length === 0) return;
    messages = EMPTY_MESSAGES;
    emitChange();
  }
};

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function getSnapshot() {
  return messages;
}

function getServerSnapshot() {
  return EMPTY_MESSAGES;
}

const MessageContext = createContext<typeof message | null>(null);

export interface MessageProviderProps {
  children: ReactNode;
}

export function MessageProvider({ children }: MessageProviderProps) {
  return <MessageContext.Provider value={message}>{children}</MessageContext.Provider>;
}

export function useMessage() {
  return useContext(MessageContext) ?? message;
}

export function UiMessageHost() {
  const items = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);

  return (
    <Portal>
      <div className="ui-message-host" aria-live="polite" aria-atomic="false">
        {items.map((item) => {
          if (item.closed) return null;

          const title = item.title ?? item.content;
          const description =
            item.description ??
            (item.title !== undefined && item.title !== null ? item.content : null);
          const StatusIcon = item.type === 'loading' ? null : STATUS_ICONS[item.type];

          return (
            <div
              key={item.key}
              className={cx('ui-message', `ui-message--${item.type}`)}
              role={item.type === 'error' ? 'alert' : 'status'}
            >
              {item.type === 'loading' ? (
                <span className="ui-message__icon ui-spinner" aria-hidden="true" />
              ) : (
                StatusIcon && (
                  <StatusIcon className="ui-message__icon" size={16} aria-hidden="true" />
                )
              )}

              <div className="ui-message__content">
                <p className="ui-message__title">{title}</p>
                {description !== undefined && description !== null && (
                  <p className="ui-message__description">{description}</p>
                )}
              </div>

              <button
                type="button"
                className="ui-icon-button ui-message__close"
                aria-label="关闭通知"
                onClick={() => message.close(item.key)}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          );
        })}
      </div>
    </Portal>
  );
}
