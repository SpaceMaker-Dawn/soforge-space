import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  AlertTriangle,
  Bell,
  Boxes,
  Check,
  ChevronRight,
  CircleUserRound,
  Cpu,
  FileText,
  FolderKanban,
  Home,
  Layers3,
  Plus,
  Rocket,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  Wifi
} from 'lucide-react';
import {
  ThemeProvider,
  UiAlert,
  UiAvatar,
  UiBadge,
  UiBreadcrumb,
  UiButton,
  UiCard,
  UiCheckbox,
  UiCheckboxGroup,
  UiCollapse,
  UiDatePicker,
  UiDescriptions,
  UiDivider,
  UiDrawer,
  UiDropdown,
  UiEmpty,
  UiField,
  UiInput,
  UiMenu,
  UiMessageHost,
  UiMobileNav,
  UiModal,
  UiPagination,
  UiPopconfirm,
  UiProgress,
  UiRadioGroup,
  UiResult,
  UiSegmented,
  UiSelect,
  UiSkeleton,
  UiSpace,
  UiSpin,
  UiSteps,
  UiSwitch,
  UiTable,
  UiTabs,
  UiTag,
  UiTextarea,
  UiTimeline,
  UiTooltip,
  message,
  useTheme
} from '../../src/index.js';
import type { UiTableColumn, UiTableSortOrder, UiTheme } from '../../src/index.js';
import '../../src/styles/styles.css';
import './playground.css';

type AssetRow = {
  id: string;
  name: string;
  type: string;
  status: string;
  size: string;
};

const rows: AssetRow[] = [
  { id: 'AST-0142', name: '轨道维修站', type: '场景', status: '已发布', size: '128 MB' },
  { id: 'AST-0143', name: '边境哨兵', type: '角色', status: '处理中', size: '64 MB' },
  { id: 'AST-0144', name: '晨曦材质组', type: '材质', status: '草稿', size: '18 MB' }
];

const columns: UiTableColumn<AssetRow>[] = [
  { key: 'name', title: '资产名称', minWidth: 180, sortable: true },
  { key: 'type', title: '类型', width: 92 },
  { key: 'status', title: '状态', width: 100 },
  { key: 'size', title: '大小', width: 92, align: 'right' }
];

const themes: Array<{ key: UiTheme; label: string }> = [
  { key: 'ironcore', label: 'IRONCORE' },
  { key: 'nexus', label: 'NEXUS' },
  { key: 'daylight', label: 'DAYLIGHT' }
];

function DemoField({
  label,
  children,
  error
}: {
  label: string;
  children: React.ReactNode;
  error?: string;
}) {
  return (
    <UiField label={label} error={error} wide>
      {children}
    </UiField>
  );
}

function Playground() {
  const { theme, setTheme, mode, setMode } = useTheme();
  const [loading, setLoading] = useState(false);
  const [checked, setChecked] = useState(['notify']);
  const [enabled, setEnabled] = useState(true);
  const [selectValue, setSelectValue] = useState<string | number | null>('scene');
  const [dateValue, setDateValue] = useState<number | null>(Date.now());
  const [tab, setTab] = useState('overview');
  const [modalOpen, setModalOpen] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [sortKey, setSortKey] = useState<string | null>('name');
  const [sortOrder, setSortOrder] = useState<UiTableSortOrder>('asc');
  const [radioValue, setRadioValue] = useState<string | number>('workspace');
  const [viewValue, setViewValue] = useState<string | number>('grid');
  const [menuSelected, setMenuSelected] = useState('assets');
  const [menuOpenKeys, setMenuOpenKeys] = useState<string[]>(['workspace']);
  const [collapseKeys, setCollapseKeys] = useState<string[]>(['details']);
  const [selectedRows, setSelectedRows] = useState<string[]>([]);
  const [expandedRows, setExpandedRows] = useState<string[]>([]);
  const [tagVisible, setTagVisible] = useState(true);

  return (
    <div className="playground">
      <header className="playground__header">
        <div className="playground__brand">
          <span className="playground__mark"><Cpu size={18} /></span>
          <div>
            <strong>SPACEFORGE / REACT UI</strong>
            <span>三主题通用组件框架 · v0.1.0</span>
          </div>
        </div>
        <div className="playground__theme-switch" aria-label="主题选择">
          {themes.map((item) => (
            <button
              key={item.key}
              type="button"
              data-active={theme === item.key}
              onClick={() => {
                setTheme(item.key);
                setMode(item.key === 'daylight' ? 'light' : 'dark');
              }}
            >
              {item.label}
            </button>
          ))}
          <button
            type="button"
            className="playground__mode"
            disabled={theme === 'daylight'}
            title={theme === 'daylight' ? 'DAYLIGHT 仅支持浅色模式' : undefined}
            onClick={() => setMode(mode === 'dark' ? 'light' : 'dark')}
          >
            {mode === 'dark' ? '深色' : '浅色'}
          </button>
        </div>
      </header>

      <main className="playground__main">
        <section className="playground__hero">
          <div>
            <UiTag tone="primary" dot>REACT 18 / 19</UiTag>
            <h1>为创作工作流而生的界面原语</h1>
            <p>统一令牌、紧凑密度、键盘可达与三套品牌皮肤。安装后导入样式即可组合业务页面。</p>
            <div className="playground__install">npm install @spaceforge/react-ui</div>
          </div>
          <UiCard className="playground__system-card" title="SYSTEM ONLINE" description="主题、组件、类型与打包状态">
            <div className="playground__system-row"><span><ShieldCheck size={14} /> ACCESSIBLE</span><UiTag tone="success">READY</UiTag></div>
            <div className="playground__system-row"><span><Layers3 size={14} /> SEMANTIC TOKENS</span><b>--ui-*</b></div>
            <div className="playground__system-row"><span><Boxes size={14} /> COMPONENTS</span><b>40</b></div>
          </UiCard>
        </section>

        <section className="playground__section">
          <div className="playground__section-title"><span>01</span><h2>按钮与操作状态</h2></div>
          <UiCard>
            <div className="playground__row playground__row--wrap">
              <UiButton variant="primary" leftIcon={<Plus size={15} />}>新建资产</UiButton>
              <UiButton variant="secondary">次级操作</UiButton>
              <UiButton variant="ghost">文字按钮</UiButton>
              <UiButton variant="danger">危险操作</UiButton>
              <UiButton size="small">小尺寸</UiButton>
              <UiButton size="large">大尺寸</UiButton>
              <UiButton
                variant="primary"
                loading={loading}
                onClick={() => {
                  setLoading(true);
                  window.setTimeout(() => setLoading(false), 900);
                }}
              >
                提交任务
              </UiButton>
              <UiButton disabled>不可用</UiButton>
              <UiTooltip content="执行一次只读状态检查">
                <UiButton variant="secondary" leftIcon={<Wifi size={14} />}>状态检查</UiButton>
              </UiTooltip>
            </div>
          </UiCard>
        </section>

        <section className="playground__section">
          <div className="playground__section-title"><span>02</span><h2>表单与输入</h2></div>
          <div className="playground__grid">
            <UiCard title="资产信息" description="外置标签、错误关联、受控值与键盘操作">
              <div className="playground__form-grid">
                <DemoField label="资产名称">
                  <UiInput placeholder="例如：轨道维修站" clearable defaultValue="轨道维修站" />
                </DemoField>
                <DemoField label="资产类型">
                  <UiSelect
                    value={selectValue}
                    onValueChange={setSelectValue}
                    options={[
                      { label: '场景', value: 'scene', description: '可编辑的三维空间' },
                      { label: '角色', value: 'character' },
                      { label: '材质', value: 'material' }
                    ]}
                    searchable
                    clearable
                  />
                </DemoField>
                <DemoField label="目标日期">
                  <UiDatePicker value={dateValue} onValueChange={setDateValue} />
                </DemoField>
                <DemoField label="版本号" error="版本号格式应为 major.minor.patch">
                  <UiInput defaultValue="1.0" invalid aria-invalid />
                </DemoField>
                <div className="playground__span-2">
                  <UiField label="任务说明" hint="描述资产用途、依赖与验收要求" wide>
                    <UiTextarea rows={3} showCount maxLength={160} placeholder="补充任务上下文…" />
                  </UiField>
                </div>
              </div>
              <div className="playground__form-footer">
                <UiCheckboxGroup
                  value={checked}
                  onValueChange={setChecked}
                  options={[
                    { label: '完成通知', value: 'notify' },
                    { label: '公开资产', value: 'public' }
                  ]}
                />
                <div className="playground__switch-row">
                  <span>自动同步</span>
                  <UiSwitch checked={enabled} onCheckedChange={setEnabled} label="自动同步" />
                </div>
              </div>
              <UiDivider />
              <div className="playground__form-footer">
                <UiRadioGroup
                  ariaLabel="资产可见范围"
                  value={radioValue}
                  onValueChange={setRadioValue}
                  options={[
                    { label: '工作区', value: 'workspace', description: '仅成员可见' },
                    { label: '公开', value: 'public', description: '所有人可查看' },
                    { label: '私密', value: 'private', disabled: true }
                  ]}
                />
                <UiSegmented
                  ariaLabel="资产视图"
                  value={viewValue}
                  onValueChange={setViewValue}
                  options={[
                    { label: '网格', value: 'grid' },
                    { label: '列表', value: 'list' }
                  ]}
                />
              </div>
            </UiCard>

            <UiCard title="选择与状态" description="复选、开关、加载与可关闭提示">
              <div className="playground__stack">
                <div className="playground__inline-controls"><UiCheckbox checked label="生成预览" /><UiCheckbox indeterminate label="部分选中" /></div>
                <UiSpin spinning label="正在同步资产…"><div className="playground__sync-box"><Rocket size={24} /><span>READY TO SYNC</span></div></UiSpin>
                <UiAlert type="warning" title="存储空间即将用尽" description="当前已使用 82%，请清理未使用的预览文件。" />
                <UiAlert type="success" title="令牌校验通过" description="所有组件仅消费语义颜色变量。" closable />
              </div>
            </UiCard>
          </div>
        </section>

        <section className="playground__section">
          <div className="playground__section-title"><span>03</span><h2>导航与数据</h2></div>
          <UiCard>
            <UiBreadcrumb
              ariaLabel="当前位置"
              items={[
                { key: 'home', title: '工作区', href: '#home' },
                { key: 'assets', title: '资产库', href: '#assets' },
                { key: 'current', title: '全部资产' }
              ]}
            />
            <UiTabs value={tab} onValueChange={setTab} items={[
              { key: 'overview', title: '资产总览', badge: 3 },
              { key: 'activity', title: '最近活动' },
              { key: 'settings', title: '工作区设置', disabled: true }
            ]}>
              {(activeTab) => <div className="playground__tab-panel">当前面板：{activeTab}</div>}
            </UiTabs>
            <UiSteps
              current={2}
              items={[
                { title: '创建', description: '填写资产信息' },
                { title: '处理', description: '生成与校验' },
                { title: '发布', description: '开放给使用者' }
              ]}
            />
            <div className="playground__row playground__row--between">
              <UiDropdown
                label="资产操作"
                items={[
                  { key: 'edit', label: '编辑资产', icon: <Settings2 size={14} /> },
                  { key: 'duplicate', label: '创建副本' },
                  { key: 'delete', label: '删除资产', danger: true, divider: true }
                ]}
                onSelect={(item) => message.info(`已选择：${item.key}`)}
              />
              <div className="playground__row">
                <UiTag tone="primary" dot>场景</UiTag>
                <UiTag tone="success">已发布</UiTag>
                <UiTag tone="warning">处理中</UiTag>
                <UiTag tone="danger">失败</UiTag>
                <UiTag mono>AST-0142</UiTag>
                <UiTag
                  tone="info"
                  visible={tagVisible}
                  onVisibleChange={setTagVisible}
                  onClose={() => message.info('标签已关闭')}
                  closable
                >
                  可关闭
                </UiTag>
                <UiTag tone="success" icon={<Check size={12} />} bordered>带边框</UiTag>
                <UiTag disabled closable>已锁定</UiTag>
              </div>
            </div>
            <div className="playground__table-wrap">
              <UiTable
                columns={columns}
                data={rows}
                rowKey="id"
                sortKey={sortKey}
                sortOrder={sortOrder}
                onSortChange={(key, order) => {
                  setSortKey(key);
                  setSortOrder(order);
                }}
                rowSelection={{
                  selectedRowKeys: selectedRows,
                  onChange: (keys) => setSelectedRows(keys.map(String)),
                  getCheckboxProps: (row) => ({ disabled: row.id === 'AST-0144' })
                }}
                expandable={{
                  expandedRowKeys: expandedRows,
                  onExpandedRowsChange: (keys) => setExpandedRows(keys.map(String)),
                  expandedRowRender: (row) => (
                    <UiSpace size="small" wrap>
                      <UiTag tone="primary" icon={<FileText size={12} />}>ID {row.id}</UiTag>
                      <span>负责人：SpaceMaker</span>
                      <span>最近更新：今天 09:30</span>
                    </UiSpace>
                  )
                }}
                striped
                hover
                maxHeight={260}
              />
            </div>
            <div className="playground__pagination">
              <UiPagination
                total={128}
                currentPage={page}
                pageSize={pageSize}
                onValueChange={({ page: nextPage, pageSize: nextSize }) => {
                  setPage(nextPage);
                  setPageSize(nextSize);
                }}
                align="right"
              />
            </div>
          </UiCard>
        </section>

        <section className="playground__section">
          <div className="playground__section-title"><span>04</span><h2>反馈与浮层</h2></div>
          <div className="playground__grid">
            <UiCard title="进度与占位" description="确定态、不确定态、空结果与骨架保持布局稳定">
              <div className="playground__stack">
                <UiProgress percent={72} showValue />
                <UiProgress percent={42} tone="success" showValue />
                <UiProgress showValue={false} label="不确定进度" />
                <UiEmpty
                  icon={<FolderKanban size={22} />}
                  title="还没有资产"
                  description="创建第一个资产后，可在这里查看处理与发布状态。"
                  action={<UiButton size="small" variant="secondary">创建资产</UiButton>}
                />
                <UiSkeleton lines={3} />
              </div>
            </UiCard>
            <UiCard title="弹窗、抽屉与消息" description="焦点陷阱、Escape、滚动锁与消息上限">
              <div className="playground__row playground__row--wrap">
                <UiButton variant="primary" onClick={() => setModalOpen(true)}>打开弹窗</UiButton>
                <UiButton variant="secondary" onClick={() => setDrawerOpen(true)}>打开抽屉</UiButton>
                <UiButton variant="ghost" onClick={() => message.success('资产发布成功')}>成功消息</UiButton>
                <UiButton variant="ghost" onClick={() => message.error('发布失败，请重试')}>错误消息</UiButton>
                <UiButton variant="ghost" onClick={() => message.loading('正在生成预览')}>加载消息</UiButton>
                <UiPopconfirm
                  title="确认发布资产？"
                  description="发布后工作区成员可以查看，本次操作会记录到活动日志。"
                  okText="确认发布"
                  placement="top"
                  onConfirm={async () => {
                    await new Promise<void>((resolve) => window.setTimeout(resolve, 800));
                    message.success('资产发布成功');
                  }}
                  onCancel={() => message.info('已取消发布')}
                >
                  <UiButton variant="danger" leftIcon={<Rocket size={14} />}>发布资产</UiButton>
                </UiPopconfirm>
              </div>
              <div className="playground__hint"><Check size={14} /> Tab 焦点不会离开浮层，关闭后归还触发按钮。</div>
            </UiCard>
          </div>
        </section>

        <section className="playground__section">
          <div className="playground__section-title"><span>06</span><h2>扩展组件总览</h2></div>
          <div className="playground__grid">
            <UiCard title="菜单与气泡确认" description="递归导航、受控展开、键盘移动与非模态确认">
              <div className="playground__stack">
                <UiMenu
                  mode="vertical"
                  ariaLabel="工作区菜单"
                  selectedKey={menuSelected}
                  onSelect={(item) => {
                    setMenuSelected(item.key);
                    message.info(`已选择：${String(item.label)}`);
                  }}
                  openKeys={menuOpenKeys}
                  onOpenChange={setMenuOpenKeys}
                  items={[
                    {
                      key: 'workspace',
                      label: '工作区',
                      icon: <FolderKanban size={15} />,
                      children: [
                        { key: 'assets', label: '资产库', badge: '128' },
                        { key: 'members', label: '成员管理' },
                        { key: 'archive', label: '已归档', disabled: true }
                      ]
                    },
                    { key: 'settings', label: '工作区设置', icon: <Settings2 size={15} /> },
                    { key: 'divider', label: '', divider: true },
                    { key: 'delete', label: '删除工作区', icon: <Trash2 size={15} />, danger: true }
                  ]}
                />
                <UiDivider orientation="left">水平菜单</UiDivider>
                <UiMenu
                  mode="horizontal"
                  ariaLabel="水平菜单"
                  defaultSelectedKey="overview"
                  items={[
                    { key: 'overview', label: '总览' },
                    { key: 'reports', label: '报表' },
                    {
                      key: 'admin',
                      label: '管理',
                      children: [
                        { key: 'permissions', label: '权限设置' },
                        { key: 'audit', label: '审计日志' }
                      ]
                    }
                  ]}
                />
                <UiSpace wrap>
                  <UiPopconfirm title="移除该成员？" description="移除后对方将无法访问此工作区。" okText="移除" okVariant="danger" placement="bottom">
                    <UiButton variant="secondary" size="small">移除成员</UiButton>
                  </UiPopconfirm>
                  <UiPopconfirm title="重新同步资产？" description="只会刷新元数据，不会覆盖本地修改。" okText="开始同步" placement="bottom">
                    <UiButton variant="ghost" size="small">重新同步</UiButton>
                  </UiPopconfirm>
                </UiSpace>
              </div>
            </UiCard>

            <UiCard title="折叠面板与时间线" description="手风琴、销毁内容、反向排序与进行中状态">
              <div className="playground__stack">
                <UiCollapse
                  ariaLabel="资产详情"
                  activeKey={collapseKeys}
                  onChange={setCollapseKeys}
                  items={[
                    { key: 'details', title: '基础信息', label: '3 项', children: '资产编号 AST-0142，当前版本 v1.4.0，所有者为 SpaceMaker。' },
                    { key: 'history', title: '版本记录', children: 'v1.4.0 修复材质引用；v1.3.2 更新碰撞体。' },
                    { key: 'locked', title: '权限设置', disabled: true, children: '仅管理员可修改。' }
                  ]}
                />
                <UiTimeline
                  items={[
                    { key: 'created', title: '创建资产', label: '11 月 25 日 10:20', tone: 'success' },
                    { key: 'reviewed', title: '完成审核', label: '11 月 26 日 16:40', content: '技术审核与内容审核均已通过。', tone: 'primary' },
                    { key: 'published', title: '发布到工作区', label: '等待执行', tone: 'default' }
                  ]}
                  pending="正在等待下一次发布窗口"
                  reverse
                />
              </div>
            </UiCard>
          </div>

          <div className="playground__grid playground__grid--secondary">
            <UiCard title="描述列表" description="跨列、边框与移动端单列布局">
              <UiDescriptions
                columns={2}
                bordered
                title="资产元数据"
                extra={<UiTag tone="primary">v1.4.0</UiTag>}
                items={[
                  { key: 'id', label: '资产编号', children: 'AST-0142' },
                  { key: 'type', label: '资产类型', children: '场景' },
                  { key: 'owner', label: '所有者', children: 'SpaceMaker' },
                  { key: 'status', label: '状态', children: <UiTag tone="success">已发布</UiTag> },
                  { key: 'description', label: '描述', span: 2, children: '用于轨道设施巡检与维修训练的交互式三维场景。' }
                ]}
              />
            </UiCard>

            <UiCard title="身份、标记与结果" description="头像回退、徽标、间距、标签、空态与结果页">
              <div className="playground__stack">
                <UiSpace size="small">
                  <UiAvatar size="large" shape="rounded" icon={<CircleUserRound size={22} />} status="online" statusLabel="在线" />
                  <UiAvatar size="default" fallback="SF" status="away" />
                  <UiAvatar size="small" fallback="杨" shape="square" status="busy" />
                  <UiBadge count={128} max={99} tone="danger"><UiButton variant="ghost" size="small" leftIcon={<Bell size={14} />}>通知</UiButton></UiBadge>
                  <UiBadge dot tone="primary" ariaLabel="有新动态"><Sparkles size={18} /></UiBadge>
                </UiSpace>
                <UiDivider dashed />
                <UiSpace wrap split={<span>·</span>}>
                  <UiTag tone="primary" dot>进行中</UiTag>
                  <UiTag tone="info" bordered>高优先级</UiTag>
                  <UiTag tone="default" mono>SF-1064</UiTag>
                </UiSpace>
                <UiEmpty preset="filter" size="small" description="调整筛选条件后再试。" action={<UiButton variant="ghost" size="small">清空筛选</UiButton>} />
                <UiResult status="404" title="没有找到该资产" description="资产可能已移动或归档，请返回资产库重新选择。" extra={<UiButton variant="secondary" size="small">返回资产库</UiButton>} />
              </div>
            </UiCard>
          </div>
        </section>

        <section className="playground__section playground__mobile-section">
          <div className="playground__section-title"><span>05</span><h2>移动触控</h2></div>
          <div className="playground__mobile-preview">
            <div className="playground__mobile-top"><span>09:41</span><span><Wifi size={13} /> 100%</span></div>
            <div className="playground__mobile-body">
              <UiTag tone="primary">工作区</UiTag>
              <h3>下午好，创作者</h3>
              <UiInput placeholder="搜索资产" />
              <UiSegmented
                block
                ariaLabel="移动端资产视图"
                defaultValue="recent"
                options={[
                  { label: '最近使用', value: 'recent' },
                  { label: '我的收藏', value: 'favorites' },
                  { label: '全部资产', value: 'all' }
                ]}
              />
              <UiButton variant="primary" block leftIcon={<Sparkles size={16} />}>开始创作</UiButton>
              <UiCard title="继续处理" description="边境哨兵 · 角色">
                <UiProgress percent={64} showValue />
              </UiCard>
              <UiAlert type="info" title="同步完成" description="3 个资产已更新。" />
            </div>
            <UiMobileNav
              value="home"
              items={[
                { key: 'home', label: '首页', icon: <Home size={19} /> },
                { key: 'projects', label: '项目', icon: <FolderKanban size={19} /> },
                { key: 'assets', label: '资产', icon: <Layers3 size={19} /> },
                { key: 'profile', label: '我的', icon: <CircleUserRound size={19} /> }
              ]}
            />
          </div>
        </section>
      </main>

      <footer className="playground__footer"><span>@spaceforge/react-ui</span><span>语义令牌 · 可访问交互 · npm ready</span></footer>

      <UiModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        title="发布资产"
        description="发布后工作区成员可以查看并使用该资产。"
        confirmText="发布"
        onConfirm={() => {
          message.success('发布成功');
          setModalOpen(false);
        }}
      >
        <div className="playground__confirm-row"><AlertTriangle size={18} /><span>请确认资产不包含未授权的第三方内容。</span></div>
      </UiModal>
      <UiDrawer open={drawerOpen} onOpenChange={setDrawerOpen} title="发布设置" size="large">
        <div className="playground__stack">
          <UiField label="可见范围"><UiSelect defaultValue="workspace" options={[{ label: '工作区成员', value: 'workspace' }, { label: '公开', value: 'public' }]} /></UiField>
          <UiField label="版本说明"><UiTextarea rows={4} placeholder="记录本次发布内容" /></UiField>
          <UiButton leftIcon={<ChevronRight size={14} />}>保存设置</UiButton>
        </div>
      </UiDrawer>
      <UiMessageHost />
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider defaultTheme="ironcore">
      <Playground />
    </ThemeProvider>
  );
}

createRoot(document.getElementById('root')!).render(<App />);
