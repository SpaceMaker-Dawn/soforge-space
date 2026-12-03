import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode, SyntheticEvent } from 'react';
import { cx } from '../utils.js';

export type UiAvatarSize = 'small' | 'default' | 'large' | number;
export type UiAvatarShape = 'circle' | 'square' | 'rounded';
export type UiAvatarStatus = 'online' | 'away' | 'busy' | 'offline';

export interface UiAvatarProps {
  src?: string;
  alt?: string;
  fallback?: ReactNode;
  icon?: ReactNode;
  size?: UiAvatarSize;
  shape?: UiAvatarShape;
  status?: UiAvatarStatus;
  statusLabel?: string;
  className?: string;
  onError?: (event: SyntheticEvent<HTMLImageElement>) => void;
}

const STATUS_LABELS: Record<UiAvatarStatus, string> = {
  online: '在线',
  away: '离开',
  busy: '忙碌',
  offline: '离线'
};

function getInitials(name?: string) {
  const words = name?.trim().split(/\s+/).filter(Boolean) ?? [];
  return words
    .slice(0, 2)
    .map((word) => Array.from(word)[0] ?? '')
    .join('')
    .toUpperCase();
}

export function UiAvatar({
  src,
  alt,
  fallback,
  icon,
  size = 'default',
  shape = 'circle',
  status,
  statusLabel,
  className,
  onError
}: UiAvatarProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const reportedFailureSrc = useRef<string | null>(null);
  const showImage = Boolean(src) && failedSrc !== src;
  useEffect(() => {
    reportedFailureSrc.current = null;
  }, [src]);
  const customSize =
    typeof size === 'number' && Number.isFinite(size) ? `${size}px` : undefined;
  const style = customSize
    ? ({ '--ui-avatar-size': customSize } as CSSProperties)
    : undefined;
  const fallbackText =
    (typeof fallback === 'string' || typeof fallback === 'number') &&
    String(fallback).trim()
      ? String(fallback).trim()
      : undefined;
  const accessibleName = alt?.trim() || fallbackText || '用户头像';
  const fallbackContent = fallback ?? icon ?? getInitials(alt);

  function handleError(event: SyntheticEvent<HTMLImageElement>) {
    if (!src || reportedFailureSrc.current === src) return;
    reportedFailureSrc.current = src;
    setFailedSrc(src);
    onError?.(event);
  }

  return (
    <span
      className={cx(
        'ui-avatar',
        `ui-avatar--${shape}`,
        typeof size === 'number' ? 'ui-avatar--custom' : `ui-avatar--${size}`,
        className
      )}
      style={style}
    >
      {showImage ? (
        <img
          className="ui-avatar__image"
          src={src}
          alt={accessibleName}
          onError={handleError}
        />
      ) : (
        <span
          className="ui-avatar__fallback"
          role="img"
          aria-label={accessibleName}
        >
          {fallbackContent}
        </span>
      )}
      {status && (
        <span
          className={cx('ui-avatar__status', `ui-avatar__status--${status}`)}
          role="status"
          aria-label={statusLabel ?? STATUS_LABELS[status]}
          title={statusLabel ?? STATUS_LABELS[status]}
        />
      )}
    </span>
  );
}

export default UiAvatar;
