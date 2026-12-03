import {
  CircleCheck,
  CircleX,
  FileQuestion,
  Info,
  ServerCrash,
  ShieldX,
  TriangleAlert
} from 'lucide-react';
import type { ReactNode } from 'react';
import { cx } from '../utils.js';

export type UiResultStatus =
  | 'success'
  | 'error'
  | 'info'
  | 'warning'
  | '403'
  | '404'
  | '500';

export interface UiResultProps {
  status?: UiResultStatus;
  title?: ReactNode;
  description?: ReactNode;
  icon?: ReactNode;
  extra?: ReactNode;
  children?: ReactNode;
  className?: string;
}

const STATUS_TITLES: Record<UiResultStatus, string> = {
  success: '操作成功',
  error: '操作失败',
  info: '提示',
  warning: '警告',
  '403': '无权限访问',
  '404': '页面不存在',
  '500': '服务器错误'
};

const STATUS_ICONS = {
  success: CircleCheck,
  error: CircleX,
  info: Info,
  warning: TriangleAlert,
  '403': ShieldX,
  '404': FileQuestion,
  '500': ServerCrash
} as const;

export function UiResult({
  status = 'info',
  title,
  description,
  icon,
  extra,
  children,
  className
}: UiResultProps) {
  const StatusIcon = STATUS_ICONS[status];
  const resolvedTitle = title === undefined ? STATUS_TITLES[status] : title;

  return (
    <div className={cx('ui-result', `ui-result--${status}`, className)}>
      <div className="ui-result__icon" aria-hidden="true">
        {icon ?? <StatusIcon size={48} strokeWidth={1.5} />}
      </div>
      {resolvedTitle != null && <div className="ui-result__title">{resolvedTitle}</div>}
      {description != null && (
        <div className="ui-result__description">{description}</div>
      )}
      {children != null && <div className="ui-result__body">{children}</div>}
      {extra != null && <div className="ui-result__extra">{extra}</div>}
    </div>
  );
}

export default UiResult;
