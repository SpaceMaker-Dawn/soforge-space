import type { CSSProperties, ReactNode } from 'react';
import { clamp, cx } from '../utils.js';

export type UiDescriptionsSize = 'small' | 'default' | 'large';
export type UiDescriptionsLayout = 'horizontal' | 'vertical';

export interface UiDescriptionItem {
  key: string;
  label: ReactNode;
  children: ReactNode;
  span?: number;
}

export interface UiDescriptionsProps {
  items: readonly UiDescriptionItem[];
  columns?: number;
  bordered?: boolean;
  size?: UiDescriptionsSize;
  layout?: UiDescriptionsLayout;
  title?: ReactNode;
  extra?: ReactNode;
  className?: string;
}

function hasContent(value: ReactNode) {
  return value !== undefined && value !== null && value !== false && value !== '';
}

export function UiDescriptions({
  items,
  columns = 3,
  bordered = false,
  size = 'default',
  layout = 'horizontal',
  title,
  extra,
  className
}: UiDescriptionsProps) {
  const normalizedColumns = Number.isNaN(columns) ? 3 : Math.floor(columns);
  const columnCount = clamp(normalizedColumns, 1, 4);
  const showHeader = hasContent(title) || hasContent(extra);
  const rootStyle = { '--ui-descriptions-columns': columnCount } as CSSProperties;

  return (
    <div
      className={cx(
        'ui-descriptions',
        bordered && 'ui-descriptions--bordered',
        `ui-descriptions--${size}`,
        layout === 'vertical' && 'ui-descriptions--vertical',
        className
      )}
      style={rootStyle}
    >
      {showHeader ? (
        <div className="ui-descriptions__header">
          {hasContent(title) ? <div className="ui-descriptions__title">{title}</div> : null}
          {hasContent(extra) ? <div className="ui-descriptions__extra">{extra}</div> : null}
        </div>
      ) : null}
      <dl className="ui-descriptions__list">
        {items.map((item) => {
          const normalizedSpan = item.span === undefined || Number.isNaN(item.span) ? 1 : Math.floor(item.span);
          const itemSpan = clamp(normalizedSpan, 1, columnCount);
          const itemStyle = { '--ui-description-span': itemSpan } as CSSProperties;

          return (
            <div key={item.key} className="ui-descriptions__item" style={itemStyle}>
              <dt className="ui-descriptions__label">{item.label}</dt>
              <dd className="ui-descriptions__content">{item.children}</dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

export default UiDescriptions;
