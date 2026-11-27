import type { ReactNode } from 'react';
import { cx } from '../utils.js';

export type UiTimelineTone = 'default' | 'primary' | 'success' | 'warning' | 'danger' | 'info';
export type UiTimelineMode = 'left' | 'right' | 'alternate';

export interface UiTimelineItem {
  key: string;
  title?: ReactNode;
  label?: ReactNode;
  content?: ReactNode;
  tone?: UiTimelineTone;
  dot?: ReactNode;
  onClick?: () => void;
}

export interface UiTimelineProps {
  items: readonly UiTimelineItem[];
  mode?: UiTimelineMode;
  reverse?: boolean;
  pending?: ReactNode;
  className?: string;
}

function hasContent(value: ReactNode) {
  return value !== undefined && value !== null && value !== false && value !== '';
}

export function UiTimeline({
  items,
  mode = 'left',
  reverse = false,
  pending,
  className
}: UiTimelineProps) {
  const visibleItems = reverse ? [...items].reverse() : items;

  const renderContent = (item: UiTimelineItem) => {
    const content = (
      <>
        {hasContent(item.label) ? <span className="ui-timeline__label">{item.label}</span> : null}
        {hasContent(item.title) ? <span className="ui-timeline__title">{item.title}</span> : null}
        {hasContent(item.content) ? <span className="ui-timeline__body">{item.content}</span> : null}
      </>
    );

    return item.onClick ? (
      <button type="button" className="ui-timeline__button" onClick={item.onClick}>
        {content}
      </button>
    ) : (
      content
    );
  };

  return (
    <ol
      className={cx('ui-timeline', `ui-timeline--${mode}`, reverse && 'ui-timeline--reverse', className)}
    >
      {visibleItems.map((item) => (
        <li
          key={item.key}
          className={cx('ui-timeline__item', `ui-timeline__item--${item.tone ?? 'default'}`)}
        >
          <span className="ui-timeline__dot" aria-hidden="true">
            {item.dot}
          </span>
          <div className="ui-timeline__content">{renderContent(item)}</div>
        </li>
      ))}
      {pending !== undefined && pending !== null ? (
        <li className="ui-timeline__item ui-timeline__item--default ui-timeline__item--pending">
          <span className="ui-timeline__dot" aria-hidden="true" />
          <div className="ui-timeline__content">
            <span className="ui-timeline__body">{pending}</span>
          </div>
        </li>
      ) : null}
    </ol>
  );
}

export default UiTimeline;
