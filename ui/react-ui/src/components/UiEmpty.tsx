import { CircleAlert, FilterX, Inbox, Search } from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from '../utils.js';

export type UiEmptyPreset = 'data' | 'search' | 'filter' | 'error';
export type UiEmptySize = 'small' | 'default' | 'large';

export interface UiEmptyProps {
  icon?: ReactNode;
  preset?: UiEmptyPreset;
  size?: UiEmptySize;
  showIcon?: boolean;
  title?: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
}

const PRESET_ICONS = {
  data: Inbox,
  search: Search,
  filter: FilterX,
  error: CircleAlert
} as const;

const PRESET_TITLES = {
  data: '暂无数据',
  search: '未找到匹配结果',
  filter: '暂无筛选结果',
  error: '加载失败'
} as const;

export function UiEmpty({
  icon,
  preset = 'data',
  size = 'default',
  showIcon = true,
  title,
  description,
  action,
  className
}: UiEmptyProps) {
  const PresetIcon = PRESET_ICONS[preset];
  const iconContent = icon !== undefined ? icon : <PresetIcon size={22} aria-hidden="true" />;
  const titleContent = title !== undefined ? title : PRESET_TITLES[preset];
  const showIconContent = showIcon && iconContent != null && iconContent !== false;

  return (
    <div className={cx('ui-empty', `ui-empty--${size}`, `ui-empty--${preset}`, className)}>
      {showIconContent && <div className="ui-empty__icon">{iconContent}</div>}
      {titleContent != null && <div className="ui-empty__title">{titleContent}</div>}
      {description != null && (
        <div className="ui-empty__description">{description}</div>
      )}
      {action != null && <div className="ui-empty__action">{action}</div>}
    </div>
  );
}
