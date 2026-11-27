import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import {
  UiAlert,
  UiButton,
  UiCard,
  UiEmpty,
  UiMobileNav,
  UiPagination,
  UiProgress,
  UiTable,
  UiTag,
  UiTooltip
} from './index.js';

describe('display and feedback components', () => {
  it('closes an uncontrolled alert', () => {
    render(<UiAlert title="提示" description="内容" closable />);
    fireEvent.click(screen.getByRole('button', { name: '关闭提示' }));
    expect(screen.queryByText('提示')).not.toBeInTheDocument();
  });

  it('exposes determinate and indeterminate progress values', () => {
    const { rerender } = render(<UiProgress percent={140} showValue />);
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '100');
    expect(screen.getByText('100%')).toBeInTheDocument();

    rerender(<UiProgress />);
    expect(screen.getByRole('progressbar')).not.toHaveAttribute('aria-valuenow');
    expect(screen.getByRole('progressbar')).toHaveClass('ui-progress--indeterminate');
  });

  it('cycles table sorting through ascending, descending and cleared', () => {
    const onSortChange = vi.fn();
    render(
      <UiTable
        columns={[{ key: 'name', title: '名称', sortable: true }]}
        data={[{ name: '资产' }]}
        rowKey="name"
        sortKey="name"
        sortOrder="asc"
        onSortChange={onSortChange}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: '名称' }));
    expect(onSortChange).toHaveBeenLastCalledWith('name', 'desc');
  });

  it('retains uncontrolled sorting and activates rows from the keyboard', () => {
    const onRowClick = vi.fn();
    render(
      <UiTable
        columns={[{ key: 'name', title: '名称', sortable: true }]}
        data={[{ name: '资产' }]}
        rowKey="name"
        onRowClick={onRowClick}
      />
    );
    const sortButton = screen.getByRole('button', { name: '名称' });
    fireEvent.click(sortButton);
    expect(sortButton.closest('th')).toHaveAttribute('aria-sort', 'ascending');
    fireEvent.click(sortButton);
    expect(sortButton.closest('th')).toHaveAttribute('aria-sort', 'descending');
    fireEvent.click(sortButton);
    expect(sortButton.closest('th')).toHaveAttribute('aria-sort', 'none');

    const row = screen.getByText('资产').closest('tr');
    expect(row).toHaveAttribute('tabindex', '0');
    fireEvent.keyDown(row!, { key: 'Enter' });
    expect(onRowClick).toHaveBeenCalledWith({ name: '资产' }, 0);
  });

  it('resets to the first page when page size changes', () => {
    const onValueChange = vi.fn();
    render(<UiPagination total={100} currentPage={4} pageSize={10} onValueChange={onValueChange} />);
    fireEvent.change(screen.getByLabelText('每页条数'), { target: { value: '20' } });
    expect(onValueChange).toHaveBeenCalledWith({ page: 1, pageSize: 20 });
  });

  it('opens a tooltip on keyboard focus', () => {
    render(
      <UiTooltip content="只读状态检查">
        <UiButton>状态检查</UiButton>
      </UiTooltip>
    );
    fireEvent.focus(screen.getByRole('button', { name: '状态检查' }));
    expect(screen.getByRole('tooltip')).toHaveTextContent('只读状态检查');
  });

  it('marks the current mobile navigation item', () => {
    render(
      <UiMobileNav
        value="home"
        items={[
          { key: 'home', label: '首页', icon: <span /> },
          { key: 'assets', label: '资产', icon: <span /> }
        ]}
      />
    );
    expect(screen.getByRole('button', { name: '首页' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: '资产' })).not.toHaveAttribute('aria-current');
  });

  it('activates an interactive card from the keyboard', () => {
    const onClick = vi.fn();
    render(<UiCard interactive onClick={onClick}>资产</UiCard>);
    fireEvent.keyDown(screen.getByRole('button', { name: '资产' }), { key: 'Enter' });
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('keeps controlled tag visibility and blocks disabled closing', () => {
    const onVisibleChange = vi.fn();
    const onClose = vi.fn();
    const { rerender } = render(
      <UiTag visible closable onVisibleChange={onVisibleChange} onClose={onClose}>
        可关闭标签
      </UiTag>
    );

    fireEvent.click(screen.getByRole('button', { name: '关闭标签' }));
    expect(onVisibleChange).toHaveBeenCalledWith(false);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByText('可关闭标签')).toBeInTheDocument();

    rerender(
      <UiTag visible={false} closable onVisibleChange={onVisibleChange}>
        可关闭标签
      </UiTag>
    );
    expect(screen.queryByText('可关闭标签')).not.toBeInTheDocument();

    render(<UiTag disabled closable onClose={onClose}>锁定标签</UiTag>);
    const closeButton = screen.getByRole('button', { name: '关闭标签' });
    expect(closeButton).toBeDisabled();
    fireEvent.click(closeButton);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.getByText('锁定标签')).toBeInTheDocument();
  });

  it('uses empty presets while allowing explicit icon and title overrides', () => {
    const { rerender } = render(<UiEmpty preset="filter" />);
    expect(screen.getByText('暂无筛选结果')).toBeInTheDocument();

    rerender(<UiEmpty preset="search" icon={<span>自定义图标</span>} title={null} />);
    expect(screen.getByText('自定义图标')).toBeInTheDocument();
    expect(screen.queryByText('未找到匹配结果')).not.toBeInTheDocument();
  });

  it('selects only enabled table rows and expands without activating the row', () => {
    const onSelectionChange = vi.fn();
    const onExpand = vi.fn();
    const onRowClick = vi.fn();
    const data = [
      { id: '1', name: '资产一' },
      { id: '2', name: '资产二' },
      { id: '3', name: '锁定资产' }
    ];

    render(
      <UiTable
        columns={[{ key: 'name', title: '名称' }]}
        data={data}
        rowKey="id"
        rowSelection={{
          defaultSelectedRowKeys: ['1'],
          getCheckboxProps: (row) => ({ disabled: row.id === '3' }),
          onChange: onSelectionChange
        }}
        expandable={{
          defaultExpandedRowKeys: ['1'],
          onExpand,
          expandedRowRender: (row) => <div>详情：{row.name}</div>
        }}
        onRowClick={onRowClick}
      />
    );

    const selectAll = screen.getByRole('checkbox', { name: '选择全部' });
    expect(selectAll).toBePartiallyChecked();
    fireEvent.click(selectAll);
    expect(onSelectionChange).toHaveBeenLastCalledWith(['1', '2'], data.slice(0, 2));
    expect(screen.getByRole('checkbox', { name: '选择第 3 行' })).toBeDisabled();
    expect(screen.getByRole('region')).toHaveTextContent('详情：资产一');

    fireEvent.click(screen.getByRole('button', { name: '展开第 2 行' }));
    expect(onExpand).toHaveBeenLastCalledWith(true, data[1]);
    expect(screen.getAllByRole('region')).toHaveLength(2);
    expect(onRowClick).not.toHaveBeenCalled();
  });

  it('renders custom table empty content and preserves sticky headers', () => {
    render(
      <UiTable
        columns={[{ key: 'name', title: '名称' }]}
        data={[]}
        rowKey="id"
        emptyContent={<div>自定义空状态</div>}
      />
    );

    expect(screen.getByText('自定义空状态')).toBeInTheDocument();
    expect(screen.queryByText('暂无数据')).not.toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: '名称' })).toHaveStyle({ position: 'sticky' });
  });
});
