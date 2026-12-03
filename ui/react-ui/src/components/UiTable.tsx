import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, ChevronsUpDown, Inbox } from 'lucide-react';
import { useId, useState } from 'react';
import type { CSSProperties, Key, ReactNode } from 'react';
import { cx, useControllableState } from '../utils.js';
import { UiCheckbox } from './UiCheckbox.js';

export type UiTableSortOrder = 'asc' | 'desc' | null;
export type UiTableColumnAlign = 'left' | 'center' | 'right';
export type UiTableSize = 'small' | 'default' | 'large';

export interface UiTableColumn<
  T extends Record<string, unknown> = Record<string, unknown>
> {
  key: string;
  title: ReactNode;
  width?: number | string;
  minWidth?: number | string;
  align?: UiTableColumnAlign;
  ellipsis?: boolean;
  sortable?: boolean;
  render?: (value: unknown, row: T, index: number) => ReactNode;
}

export interface UiTableRowSelection<
  T extends Record<string, unknown> = Record<string, unknown>
> {
  selectedRowKeys?: Key[];
  defaultSelectedRowKeys?: Key[];
  onChange?: (keys: Key[], rows: T[]) => void;
  getCheckboxProps?: (row: T) => { disabled?: boolean };
}

export interface UiTableExpandable<
  T extends Record<string, unknown> = Record<string, unknown>
> {
  expandedRowKeys?: Key[];
  defaultExpandedRowKeys?: Key[];
  onExpand?: (expanded: boolean, row: T) => void;
  onExpandedRowsChange?: (keys: Key[]) => void;
  expandedRowRender: (row: T) => ReactNode;
  rowExpandable?: (row: T) => boolean;
}

export interface UiTableProps<
  T extends Record<string, unknown> = Record<string, unknown>
> {
  columns: readonly UiTableColumn<T>[];
  data: readonly T[];
  rowKey: string | ((row: T) => Key);
  loading?: boolean;
  emptyText?: ReactNode;
  emptyContent?: ReactNode;
  size?: UiTableSize;
  striped?: boolean;
  hover?: boolean;
  bordered?: boolean;
  stickyHeader?: boolean;
  maxHeight?: number | string;
  minWidth?: number | string;
  sortKey?: string | null;
  sortOrder?: UiTableSortOrder;
  onSortChange?: (key: string | null, order: UiTableSortOrder) => void;
  rowSelection?: UiTableRowSelection<T>;
  expandable?: UiTableExpandable<T>;
  onRowClick?: (row: T, index: number) => void;
  className?: string;
}

function toCssSize(value: number | string | undefined) {
  if (value === undefined) return undefined;
  return typeof value === 'number' ? `${value}px` : value;
}

function headerStyle<T extends Record<string, unknown>>(
  column: UiTableColumn<T>,
  stickyHeader: boolean
): CSSProperties {
  return {
    width: toCssSize(column.width),
    minWidth: toCssSize(column.minWidth),
    position: stickyHeader ? 'sticky' : 'static',
    top: stickyHeader ? 0 : undefined
  };
}

function utilityHeaderStyle(stickyHeader: boolean): CSSProperties {
  return {
    width: '44px',
    minWidth: '44px',
    position: stickyHeader ? 'sticky' : 'static',
    top: stickyHeader ? 0 : undefined
  };
}

function cellStyle<T extends Record<string, unknown>>(
  column: UiTableColumn<T>
): CSSProperties {
  return {
    width: toCssSize(column.width),
    minWidth: toCssSize(column.minWidth)
  };
}

function scrollStyle(maxHeight: number | string | undefined): CSSProperties {
  const size = toCssSize(maxHeight);
  return {
    maxHeight: size,
    '--ui-table-max-height': size
  } as CSSProperties;
}

function tableStyle(minWidth: number | string | undefined): CSSProperties {
  const size = toCssSize(minWidth);
  return {
    minWidth: size,
    '--ui-table-min-width': size
  } as CSSProperties;
}

function rowKeyOf<T extends Record<string, unknown>>(
  row: T,
  index: number,
  rowKey: string | ((row: T) => Key)
): Key {
  const value = typeof rowKey === 'function' ? rowKey(row) : row[rowKey];
  return value === null || value === undefined ? `row-${index}` : String(value);
}

function formatCell(value: unknown) {
  if (value === null || value === undefined || value === '') return '—';
  if (typeof value === 'boolean') return value ? '是' : '否';
  return String(value);
}

export function UiTable<T extends Record<string, unknown>>({
  columns,
  data,
  rowKey,
  loading = false,
  emptyText = '暂无数据',
  emptyContent,
  size = 'default',
  striped = false,
  hover = true,
  bordered = false,
  stickyHeader = true,
  maxHeight,
  minWidth,
  sortKey,
  sortOrder,
  onSortChange,
  rowSelection,
  expandable,
  onRowClick,
  className
}: UiTableProps<T>) {
  const instanceId = useId();
  const [internalSortKey, setInternalSortKey] = useState<string | null>(null);
  const [internalSortOrder, setInternalSortOrder] = useState<UiTableSortOrder>(null);
  const currentSortKey = sortKey !== undefined ? sortKey : internalSortKey;
  const currentSortOrder = sortOrder !== undefined ? sortOrder : internalSortOrder;
  const [selectedRowKeys, setSelectedRowKeys] = useControllableState<Key[]>({
    value: rowSelection?.selectedRowKeys,
    defaultValue: rowSelection?.defaultSelectedRowKeys ?? [],
    onChange: (keys) => {
      const selected = new Set(keys.map(String));
      rowSelection?.onChange?.(keys, data.filter((row, index) => selected.has(String(rowKeyOf(row, index, rowKey)))));
    }
  });
  const [expandedRowKeys, setExpandedRowKeys] = useControllableState<Key[]>({
    value: expandable?.expandedRowKeys,
    defaultValue: expandable?.defaultExpandedRowKeys ?? [],
    onChange: expandable?.onExpandedRowsChange
  });
  const selectedKeys = new Set(selectedRowKeys.map(String));
  const expandedKeys = new Set(expandedRowKeys.map(String));
  const selectionEnabled = rowSelection !== undefined;
  const expansionEnabled = expandable !== undefined;
  const totalColumns = columns.length + Number(selectionEnabled) + Number(expansionEnabled);
  const selectableEntries = selectionEnabled
    ? data
        .map((row, index) => ({ row, key: String(rowKeyOf(row, index, rowKey)) }))
        .filter(({ row }) => rowSelection?.getCheckboxProps?.(row)?.disabled !== true)
    : [];
  const allSelected =
    selectableEntries.length > 0 &&
    selectableEntries.every(({ key }) => selectedKeys.has(key));
  const partiallySelected =
    !allSelected &&
    selectableEntries.some(({ key }) => selectedKeys.has(key));

  function toggleSort(column: UiTableColumn<T>) {
    if (!column.sortable) return;

    let nextKey: string | null = column.key;
    let nextOrder: UiTableSortOrder = 'asc';

    if (currentSortKey === column.key) {
      if (currentSortOrder === 'asc') nextOrder = 'desc';
      else if (currentSortOrder === 'desc') {
        nextKey = null;
        nextOrder = null;
      }
    }

    setInternalSortKey(nextKey);
    setInternalSortOrder(nextOrder);
    onSortChange?.(nextKey, nextOrder);
  }

  function toggleRowSelection(row: T, index: number) {
    if (!rowSelection || rowSelection.getCheckboxProps?.(row)?.disabled === true) return;
    const key = String(rowKeyOf(row, index, rowKey));
    const next = new Set(selectedKeys);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setSelectedRowKeys(Array.from(next));
  }

  function toggleAllSelection() {
    if (!rowSelection || selectableEntries.length === 0) return;
    const next = new Set(selectedKeys);
    for (const { key } of selectableEntries) {
      if (allSelected) next.delete(key);
      else next.add(key);
    }
    setSelectedRowKeys(Array.from(next));
  }

  function toggleRowExpansion(row: T, index: number) {
    if (!expandable || expandable.rowExpandable?.(row) === false) return;
    const key = String(rowKeyOf(row, index, rowKey));
    const next = new Set(expandedKeys);
    const willExpand = !next.has(key);
    if (willExpand) next.add(key);
    else next.delete(key);
    expandable.onExpand?.(willExpand, row);
    setExpandedRowKeys(Array.from(next));
  }

  return (
    <div
      className={cx(
        'ui-table',
        size !== 'default' && `ui-table--${size}`,
        striped && 'ui-table--striped',
        hover && 'ui-table--hover',
        bordered && 'ui-table--bordered',
        className
      )}
      aria-busy={loading}
    >
      <div className="ui-table__scroll" style={scrollStyle(maxHeight)}>
        <table className="ui-table__table" style={tableStyle(minWidth)}>
          <thead className="ui-table__header">
            <tr>
              {selectionEnabled && (
                <th
                  className="ui-table__header-cell ui-table__header-cell--utility"
                  style={utilityHeaderStyle(stickyHeader)}
                  scope="col"
                  data-align="center"
                >
                  <UiCheckbox
                    checked={allSelected}
                    indeterminate={partiallySelected}
                    disabled={selectableEntries.length === 0}
                    aria-label="选择全部"
                    onCheckedChange={toggleAllSelection}
                  />
                </th>
              )}
              {expansionEnabled && (
                <th
                  className="ui-table__header-cell ui-table__header-cell--utility"
                  style={utilityHeaderStyle(stickyHeader)}
                  scope="col"
                  data-align="center"
                >
                  <span className="ui-sr-only">展开</span>
                </th>
              )}
              {columns.map((column) => {
                const active = currentSortKey === column.key && currentSortOrder !== null;
                const ariaSort = !column.sortable
                  ? undefined
                  : currentSortKey !== column.key || currentSortOrder === null
                    ? 'none'
                    : currentSortOrder === 'asc'
                      ? 'ascending'
                      : 'descending';

                return (
                  <th
                    key={column.key}
                    className="ui-table__header-cell"
                    style={headerStyle(column, stickyHeader)}
                    data-align={column.align}
                    aria-sort={ariaSort}
                    scope="col"
                  >
                    {column.sortable ? (
                      <button
                        type="button"
                        className="ui-table__sort"
                        data-active={active}
                        onClick={() => toggleSort(column)}
                      >
                        <span>{column.title}</span>
                        {currentSortKey === column.key && currentSortOrder === 'asc' ? (
                          <ArrowUp size={12} aria-hidden="true" />
                        ) : currentSortKey === column.key && currentSortOrder === 'desc' ? (
                          <ArrowDown size={12} aria-hidden="true" />
                        ) : (
                          <ChevronsUpDown size={12} aria-hidden="true" />
                        )}
                      </button>
                    ) : (
                      column.title
                    )}
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody className="ui-table__body">
            {data.map((row, index) => {
              const key = rowKeyOf(row, index, rowKey);
              const keyValue = String(key);
              const selected = selectedKeys.has(keyValue);
              const canExpand = expandable?.rowExpandable?.(row) !== false;
              const expanded = expansionEnabled && canExpand && expandedKeys.has(keyValue);
              const expandButtonId = `${instanceId}-expand-${index}`;
              const expandedPanelId = `${instanceId}-expanded-${index}`;
              const selectionDisabled = rowSelection?.getCheckboxProps?.(row)?.disabled === true;

              return (
                <TableRows
                  key={keyValue}
                  row={row}
                  index={index}
                  columns={columns}
                  rowKey={rowKey}
                  selected={selected}
                  selectionEnabled={selectionEnabled}
                  selectionDisabled={selectionDisabled}
                  expansionEnabled={expansionEnabled}
                  canExpand={canExpand}
                  expanded={expanded}
                  expandButtonId={expandButtonId}
                  expandedPanelId={expandedPanelId}
                  expandedRowRender={expandable?.expandedRowRender}
                  totalColumns={totalColumns}
                  onRowClick={onRowClick}
                  onToggleSelection={() => toggleRowSelection(row, index)}
                  onToggleExpansion={() => toggleRowExpansion(row, index)}
                />
              );
            })}
            {!loading && data.length === 0 && (
              <tr>
                <td colSpan={Math.max(1, totalColumns)}>
                  {emptyContent !== undefined ? emptyContent : (
                    <div className="ui-table__empty">
                      <Inbox size={20} aria-hidden="true" />
                      <span>{emptyText}</span>
                    </div>
                  )}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {loading && (
        <div className="ui-table__loading" role="status" aria-live="polite">
          <span className="ui-spinner" aria-hidden="true" />
          <span>加载中…</span>
        </div>
      )}
    </div>
  );
}

interface TableRowsProps<T extends Record<string, unknown>> {
  row: T;
  index: number;
  columns: readonly UiTableColumn<T>[];
  rowKey: string | ((row: T) => Key);
  selected: boolean;
  selectionEnabled: boolean;
  selectionDisabled: boolean;
  expansionEnabled: boolean;
  canExpand: boolean;
  expanded: boolean;
  expandButtonId: string;
  expandedPanelId: string;
  expandedRowRender?: (row: T) => ReactNode;
  totalColumns: number;
  onRowClick?: (row: T, index: number) => void;
  onToggleSelection: () => void;
  onToggleExpansion: () => void;
}

function TableRows<T extends Record<string, unknown>>({
  row,
  index,
  columns,
  selected,
  selectionEnabled,
  selectionDisabled,
  expansionEnabled,
  canExpand,
  expanded,
  expandButtonId,
  expandedPanelId,
  expandedRowRender,
  totalColumns,
  onRowClick,
  onToggleSelection,
  onToggleExpansion
}: TableRowsProps<T>) {
  return (
    <>
      <tr
        className={cx('ui-table__row', selected && 'ui-table__row--selected', expanded && 'ui-table__row--expanded')}
        data-selected={selected || undefined}
        tabIndex={onRowClick ? 0 : undefined}
        onClick={onRowClick ? () => onRowClick(row, index) : undefined}
        onKeyDown={
          onRowClick
            ? (event) => {
                if (event.key !== 'Enter' && event.key !== ' ') return;
                event.preventDefault();
                onRowClick(row, index);
              }
            : undefined
        }
      >
        {selectionEnabled && (
          <td
            className="ui-table__cell ui-table__cell--utility"
            data-align="center"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          >
            <UiCheckbox
              checked={selected}
              disabled={selectionDisabled}
              aria-label={`选择第 ${index + 1} 行`}
              onCheckedChange={onToggleSelection}
            />
          </td>
        )}
        {expansionEnabled && (
          <td
            className="ui-table__cell ui-table__cell--utility"
            data-align="center"
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
          >
            {canExpand ? (
              <button
                type="button"
                id={expandButtonId}
                className="ui-table__expand"
                aria-label={expanded ? `收起第 ${index + 1} 行` : `展开第 ${index + 1} 行`}
                aria-expanded={expanded}
                aria-controls={expanded ? expandedPanelId : undefined}
                onClick={onToggleExpansion}
              >
                {expanded ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
              </button>
            ) : (
              <span className="ui-table__expand-placeholder" aria-hidden="true" />
            )}
          </td>
        )}
        {columns.map((column) => {
          const value = row[column.key];
          const content = column.render
            ? column.render(value, row, index)
            : formatCell(value);

          return (
            <td
              key={column.key}
              className={cx(
                'ui-table__cell',
                column.ellipsis && 'ui-table__cell--ellipsis'
              )}
              style={cellStyle(column)}
              data-align={column.align}
              title={!column.render && typeof content === 'string' ? content : undefined}
            >
              {content}
            </td>
          );
        })}
      </tr>
      {expanded && expandedRowRender && (
        <tr className="ui-table__expanded-row">
          <td className="ui-table__expanded-cell" colSpan={totalColumns}>
            <div id={expandedPanelId} role="region" aria-labelledby={expandButtonId}>
              {expandedRowRender(row)}
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
