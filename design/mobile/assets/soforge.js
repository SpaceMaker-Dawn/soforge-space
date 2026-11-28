(() => {
  const screens = [...document.querySelectorAll('.app-screen')];
  const screenSelect = document.getElementById('screenSelect');
  const phone = document.getElementById('phone');
  const previewSection = document.getElementById('previewSection');
  const boardSection = document.getElementById('boardSection');
  const specSection = document.getElementById('specSection');
  const screenBoard = document.getElementById('screenBoard');
  const toast = document.getElementById('prototypeToast');
  const modeButtons = [...document.querySelectorAll('[data-mode]')];
  const themeButtons = [...document.querySelectorAll('[data-theme-target]')];
  const themeOrder = ['ironcore', 'nexus', 'daylight'];
  const themeLabels = { ironcore: '机甲军事', nexus: '赛博游戏', daylight: '晨曦' };
  const groupNames = { core: '核心链路', adapt: '桌面能力适配', state: '状态与边界' };
  let currentId = location.hash.replace('#', '') || 'home';
  let currentMode = 'single';
  let toastTimer = null;

  const notes = {
    splash: {
      points: ['品牌启动页用“你的工作区，随身而行”直接传达产品价值。', '安全身份恢复先于业务数据加载，避免同步前出现空工作区。', '保留本地加密与设备级授权的信任提示。'],
      mapping: ['BootScreen', 'authLoad', 'safe storage']
    },
    connect: {
      points: ['扫码、附近设备与配对码覆盖有摄像头、无摄像头和跨网络场景。', '电脑与手机的关系图让“连接”而非“登录”成为第一视觉焦点。', '默认不开放电脑控制权，权限边界在连接前说明。'],
      mapping: ['DesktopBridge', 'WorkspaceRecord', 'device pairing']
    },
    pairing: {
      points: ['动态二维码与一次性配对码同时展示，降低配对失败成本。', '设备版本、系统与倒计时用于确认目标电脑身份。', '加密通道和设备身份分开表达，避免模糊的“安全连接”。'],
      mapping: ['appInfo', 'device identity', 'secure channel']
    },
    permissions: {
      points: ['工作区、任务状态、资产下载三项权限可独立授权。', '远程终端与系统控制明确锁定，不随同步能力意外开放。', '授权说明使用“可随时撤销”降低首次连接的心理成本。'],
      mapping: ['PluginPermission', 'workspace.read', 'notify']
    },
    paircode: {
      points: ['为无法使用摄像头的设备提供等价配对路径。', '8 位分组输入适配手机键盘与桌面端展示。', '最近设备快捷选择减少重复输入。'],
      mapping: ['pair code', 'trusted devices']
    },
    syncing: {
      points: ['同步拆成连接、索引、文件资产、偏好技能四个可理解阶段。', '实时速度、数量和剩余时间同时出现，避免无信息等待。', '允许转到后台，符合移动端任务生命周期。'],
      mapping: ['workspace snapshot', 'session index', 'asset sync']
    },
    synced: {
      points: ['完成页明确工作区、会话和资产数量。', '离线副本占用与保留策略在首次同步后立即告知。', '提供进入首页和继续浏览工作区两条路径。'],
      mapping: ['workspaceList', 'sessionListAll', 'offline cache']
    },
    home: {
      points: ['设备在线状态固定在首屏，随时可进入同步中心。', '运行任务使用真实缩略图与阶段进度，不使用空泛 loading。', '最近工作区与新建生成构成两条最短操作路径。'],
      mapping: ['WindowBar 引擎状态', 'WorkspaceRail 工作区', 'WorkspaceThread 任务', 'Composer 快速入口']
    },
    workspaces: {
      points: ['桌面端树状工作区转为移动端卡片，减少展开层级。', '同步中、已同步和已封存使用不同颜色与状态文案。', '搜索和筛选覆盖高频查找，长按承载低频管理操作。'],
      mapping: ['WorkspaceRail', 'workspace archive', 'workspace pin']
    },
    'workspace-detail': {
      points: ['概览、文件、会话、动态四个 Tab 聚合桌面端分散入口。', '顶部统计同时呈现会话、资产、技能与离线体积。', '最近资产和当前任务优先于文件系统细节。'],
      mapping: ['WorkspaceView', 'WorkspaceStageHeader', 'WorkspaceThread']
    },
    'sync-center': {
      points: ['同步健康、传输队列、网络策略和冲突集中处理。', '文件级进度让用户知道具体哪些内容尚未到达。', 'Wi-Fi 与后台同步作为默认可见策略，而非埋在二级设置。'],
      mapping: ['workspace sync', 'sync queue', 'conflict handling']
    },
    conflict: {
      points: ['冲突被视为正常状态，不使用“同步失败”等恐吓性文案。', '并排版本对比突出真实差异。', '“保留两个版本”作为安全默认项，避免误覆盖。'],
      mapping: ['revision', 'last-write-wins', 'manual resolve']
    },
    sessions: {
      points: ['按今天、本周、更早分组，延续桌面端时间线。', '运行中会话直接显示进度和结果缩略图。', '工作区归属放在标题下方，避免跨项目误操作。'],
      mapping: ['WorkspaceSessionGroup', 'session search', 'running count']
    },
    chat: {
      points: ['固定底部创作器保证提示词、附件和生成按钮始终可达。', '技能、比例、张量和高级参数保留桌面端核心能力。', '消息结果直接支持复制、查看、下载与迭代。'],
      mapping: ['WorkspaceComposer', 'WorkspaceThread', 'ComposerAdvancedDrawer']
    },
    running: {
      points: ['远程任务明确标注执行设备，避免用户误以为手机在本地生成。', '角色档案按阶段展示，当前阶段提供步骤和预计时间。', '停止任务保持明确可见，离开页面不会中断执行。'],
      mapping: ['runProgress', 'runStage', 'comfy queue']
    },
    result: {
      points: ['双列结果网格适合手机浏览与多选。', '单图查看、批量下载、归档与迭代形成完整结果消费闭环。', '提示词和模型信息保留在结果页，便于复现。'],
      mapping: ['WorkspaceGenerationCard', 'ImageLightbox', 'save images']
    },
    archive: {
      points: ['主视觉、三视图、解构图通过顶部阶段切换。', '横向图纸使用独立容器高度，不强行裁切。', '每阶段都可下载或迭代，延续桌面端档案工作流。'],
      mapping: ['ArchiveStage', 'archive upload', 'stage sampling']
    },
    assets: {
      points: ['把分散在会话和下载中的资产汇聚成统一资产库。', '图片、档案与提示词使用不同卡片预览。', '资产保留工作区与时间归属，支持快速返回上下文。'],
      mapping: ['workspace output', 'archive', 'download all']
    },
    skills: {
      points: ['内置技能优先展示启停与默认生成参数。', '自定义技能保留工作流来源与节点数量。', '复杂工作流编辑提示回到桌面端，避免手机端半成品编辑器。'],
      mapping: ['SettingsSkillsPanel', 'SkillConfig', 'workflow import']
    },
    engine: {
      points: ['托管引擎状态、显存、队列和日志适合远程监控。', '模型目录只读，防止手机端误改电脑文件系统。', '停止引擎作为高影响操作使用红色描边按钮。'],
      mapping: ['engineStatus', 'engineStart', 'engineStop']
    },
    tasks: {
      points: ['跨工作区汇总运行、完成与失败任务。', '失败任务保留原因、重试和连接诊断入口。', '通知与任务同页，减少“收到通知却找不到任务”的断层。'],
      mapping: ['runningIds', 'queue state', 'toast / notification']
    },
    plugins: {
      points: ['移动端仅同步扩展状态与权限摘要，不执行桌面扩展代码。', '安全模式使用独立高可见卡片。', '复杂扩展目录管理明确引导回桌面端。'],
      mapping: ['PluginsPanel', 'PluginDescriptor', 'safe mode']
    },
    profile: {
      points: ['账号、会员、设备、存储和外观集中到个人中心。', '会员许可与创作统计形成清晰的账号价值反馈。', '高频设备与备份入口直接暴露，不藏在关于页。'],
      mapping: ['RailAccountCard', 'SettingsProfilePanel', 'license status']
    },
    account: {
      points: ['许可有效性、设备数和到期时间直接可见。', '二次验证与恢复码延续桌面端账号安全能力。', '明确本地不保存令牌明文。'],
      mapping: ['AuthSession', 'WorkbenchLicenseStatus', 'MFA']
    },
    devices: {
      points: ['当前手机与桌面设备使用不同图标和状态。', '撤销授权说明影响范围，避免静默解除连接。', '已撤销设备保留审计记录。'],
      mapping: ['device trust', 'session revocation']
    },
    settings: {
      points: ['桌面端八个设置分区重组为连接同步、创作数据、通用三组。', '每行副标题展示当前值，减少进入详情才能确认状态。', '主题外观、语言、字号与通知保留完整设置能力。'],
      mapping: ['SettingsScreen', 'SettingsGeneralPanel', 'SettingsAppearancePanel']
    },
    storage: {
      points: ['区分设备总存储与离线副本占用。', '导出、还原、整理归档延续桌面端数据能力。', '新增副本保留策略与原始质量开关，适配移动网络。'],
      mapping: ['dataExport', 'dataImport', 'dataTidy']
    },
    offline: {
      points: ['断线后明确可用与不可用能力，避免伪离线。', '待同步草稿和设置变更按队列展示。', '重新连接作为唯一主操作，恢复路径短。'],
      mapping: ['offline cache', 'pending sync', 'reconnect']
    },
    community: {
      points: ['社区是手机端独立界面，包含广场、档案、通知、我的四个 Tab。', '广场聚合贴吧讨论、社区精选与创作者动态，档案聚焦角色 IP 资产。', '通知与社区个人资料沿用移动端列表和个人中心视觉，全部使用主题语义令牌。'],
      mapping: ['MobileCommunity', 'CharacterArchive', 'CommunityInbox', 'CreatorProfile']
    },
    'ai-workspace': {
      points: ['首页按移动参考图重排品牌欢迎区与底部输入胶囊，右上角社区按钮进入手机端社区。', '首页、输入区与会话抽屉消费三主题语义令牌，中央 SVG 标志随主题切换颜色。', '左侧抽屉复用桌面 WorkspaceRail 的工作区树、会话状态、搜索和账号卡。', '深度思考、智能搜索、附件、语音演示与停止生成均可直接交互演示。'],
      mapping: ['IRONCORE / NEXUS / DAYLIGHT theme', 'WorkspaceRail', 'RailAccountCard', 'MobileComposer', 'MobileCommunity']
    }
  };

  function indexOf(id) {
    return screens.findIndex((screen) => screen.dataset.screen === id);
  }

  function formatIndex(index) {
    return String(index).padStart(2, '0');
  }

  function updateInspector(screen) {
    const index = indexOf(screen.dataset.screen);
    const screenNotes = notes[screen.dataset.screen] || { points: [], mapping: [] };
    document.getElementById('screenCount').textContent = `${formatIndex(index)} / ${screens.length - 1}`;
    document.getElementById('inspectorIndex').textContent = formatIndex(index);
    document.getElementById('inspectorTitle').textContent = screen.dataset.title;
    document.getElementById('inspectorDesc').textContent = screen.dataset.desc;
    const group = document.getElementById('inspectorGroup');
    group.className = `inspector-group ${screen.dataset.group}`;
    group.textContent = groupNames[screen.dataset.group];
    document.getElementById('inspectorPoints').replaceChildren(...screenNotes.points.map((point) => {
      const li = document.createElement('li');
      li.textContent = point;
      return li;
    }));
    document.getElementById('inspectorMapping').replaceChildren(...screenNotes.mapping.map((item) => {
      const span = document.createElement('span');
      span.textContent = item;
      return span;
    }));
    const flowLabels = screen.dataset.group === 'core'
      ? ['连接电脑', '同步工作区', screen.dataset.title]
      : screen.dataset.group === 'adapt'
        ? ['电脑工作台', '移动端适配', screen.dataset.title]
        : ['正常状态', '边界状态', screen.dataset.title];
    const flow = document.getElementById('inspectorFlow');
    flow.replaceChildren();
    flowLabels.forEach((label, flowIndex) => {
      if (flowIndex > 0) {
        const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
        icon.setAttribute('class', 'icon');
        const use = document.createElementNS('http://www.w3.org/2000/svg', 'use');
        use.setAttribute('href', '#i-chevron-right');
        icon.append(use);
        flow.append(icon);
      }
      const span = document.createElement('span');
      span.textContent = label;
      if (flowIndex === flowLabels.length - 1) span.className = 'is-active';
      flow.append(span);
    });
  }

  function closeScreenOverlays(screen) {
    screen.querySelectorAll('.sheet-backdrop, .lightbox').forEach((overlay) => {
      overlay.hidden = true;
      if (overlay.matches('[data-ai-drawer]')) {
        screen.querySelector('[data-action="ai-history"]')?.setAttribute('aria-expanded', 'false');
        closeAIAccountMenu(screen);
      }
    });
  }

  function showScreen(id, options = {}) {
    const target = screens.find((screen) => screen.dataset.screen === id) || screens.find((screen) => screen.dataset.screen === 'home');
    screens.forEach((screen) => {
      const active = screen === target;
      screen.classList.toggle('is-active', active);
      if (!active) closeScreenOverlays(screen);
    });
    currentId = target.dataset.screen;
    screenSelect.value = currentId;
    const scroller = target.querySelector('.screen-scroll');
    if (scroller) scroller.scrollTop = 0;
    updateInspector(target);
    if (options.hash !== false) history.replaceState(null, '', `#${currentId}`);
  }

  function populateScreens() {
    screens.forEach((screen, index) => {
      const option = document.createElement('option');
      option.value = screen.dataset.screen;
      option.textContent = `${formatIndex(index)} · ${screen.dataset.title}`;
      screenSelect.append(option);
    });
    document.querySelector('.design-spec').textContent = `390 × 844 · ${screens.length} SCREENS`;
    document.querySelector('[data-board-filter="all"]').textContent = `全部 ${screens.length}`;
  }

  function buildBoard() {
    screens.forEach((screen, index) => {
      const card = document.createElement('article');
      card.className = 'board-card';
      card.dataset.group = screen.dataset.group;
      card.dataset.screen = screen.dataset.screen;
      const label = document.createElement('div');
      label.className = 'board-label';
      const number = document.createElement('span');
      number.textContent = formatIndex(index);
      const title = document.createElement('b');
      title.textContent = screen.dataset.title;
      const open = document.createElement('button');
      open.type = 'button';
      open.dataset.go = screen.dataset.screen;
      open.dataset.boardOpen = 'true';
      open.setAttribute('aria-label', `打开${screen.dataset.title}`);
      open.innerHTML = '<svg class="icon"><use href="#i-arrow-right"/></svg>';
      label.append(number, title, open);

      const device = document.createElement('div');
      device.className = 'mini-device';
      const clone = phone.cloneNode(true);
      clone.removeAttribute('id');
      clone.classList.add('mini-phone');
      clone.querySelectorAll('.app-screen').forEach((cloneScreen) => {
        const active = cloneScreen.dataset.screen === screen.dataset.screen;
        cloneScreen.classList.toggle('is-active', active);
        if (!active) closeScreenOverlays(cloneScreen);
      });
      device.append(clone);
      card.append(label, device);
      screenBoard.append(card);
    });
  }

  function setMode(mode) {
    currentMode = mode;
    modeButtons.forEach((button) => button.classList.toggle('is-active', button.dataset.mode === mode));
    previewSection.hidden = mode !== 'single';
    boardSection.hidden = mode !== 'board';
    specSection.hidden = mode !== 'spec';
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function setTheme(theme) {
    const next = themeOrder.includes(theme) ? theme : 'ironcore';
    document.documentElement.dataset.themeStyle = next;
    document.documentElement.dataset.theme = next === 'daylight' ? 'light' : 'dark';
    themeButtons.forEach((button) => {
      const active = button.dataset.themeTarget === next;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-checked', String(active));
    });
    document.querySelectorAll('[data-appearance-theme]').forEach((button) => {
      const active = button.dataset.appearanceTheme === next;
      button.classList.toggle('is-active', active);
      button.setAttribute('aria-checked', String(active));
    });
    const summary = document.getElementById('themeSummary');
    if (summary) summary.textContent = `${themeLabels[next]} · 中文 · 标准字号`;
    const rootStyle = getComputedStyle(document.documentElement);
    const tokenMap = [
      ['tokenPrimary', '--cyan'],
      ['tokenSecondary', '--violet'],
      ['tokenAccent', '--pink'],
      ['tokenSurface', '--page'],
    ];
    tokenMap.forEach(([id, token]) => {
      const element = document.getElementById(id);
      if (element) element.textContent = rootStyle.getPropertyValue(token).trim().toUpperCase();
    });
    const themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.content = rootStyle.getPropertyValue('--page-2').trim();
  }

  function showToast(message) {
    toast.querySelector('span').textContent = message;
    toast.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 2200);
  }

  function activeScreenFrom(target) {
    return target.closest('.app-screen');
  }

  function openSheet(screen, name) {
    const sheet = screen.querySelector(`[data-sheet="${name}"]`);
    if (sheet) sheet.hidden = false;
  }

  function openLightbox(screen) {
    const lightbox = screen.querySelector('.lightbox');
    if (lightbox) lightbox.hidden = false;
  }

  function setAIView(screen, view) {
    screen.querySelectorAll('[data-ai-view]').forEach((panel) => {
      panel.hidden = panel.dataset.aiView !== view;
    });
  }

  function updateAISendState(screen) {
    const input = screen.querySelector('[data-ai-input]');
    const send = screen.querySelector('[data-action="ai-send"]');
    const voice = screen.querySelector('[data-action="ai-voice"]');
    if (!input || !send || !voice) return;
    const hasText = Boolean(input.value.trim()) || Boolean(screen._aiGenerating);
    send.hidden = !hasText;
    voice.hidden = hasText;
    send.classList.toggle('is-empty', !input.value.trim() && !screen._aiGenerating);
  }

  function updateAICount(screen, value) {
    const output = screen.querySelector('[data-ai-count]');
    const decrease = screen.querySelector('[data-action="ai-count-down"]');
    const increase = screen.querySelector('[data-action="ai-count-up"]');
    const count = Math.max(1, Math.min(4, Number(value) || 1));
    output.value = String(count);
    output.textContent = String(count);
    decrease.disabled = count <= 1;
    increase.disabled = count >= 4;
  }

  function setAIAdvanced(screen, open) {
    const panel = screen.querySelector('[data-ai-advanced]');
    const toggle = screen.querySelector('[data-action="ai-advanced"]');
    panel.hidden = !open;
    toggle.classList.toggle('is-active', open);
    toggle.setAttribute('aria-expanded', String(open));
  }

  function resetAIComposerControls(screen) {
    screen.querySelector('[data-ai-skill]').value = 't2i';
    screen.querySelector('[data-ai-ratio]').value = '3:4';
    updateAICount(screen, 4);
    setAIAdvanced(screen, false);
    screen.querySelector('[data-ai-seed]').value = '824619037';
    screen.querySelector('[data-ai-steps]').value = '28';
    screen.querySelector('[data-ai-cfg]').value = '6.5';
    screen.querySelector('[data-ai-negative]').value = '';
  }

  function resetAISendButton(screen) {
    const send = screen.querySelector('[data-action="ai-send"]');
    if (!send) return;
    send.classList.remove('is-generating');
    send.setAttribute('aria-label', '发送消息');
    const sendIcon = send.querySelector('.ai-send-icon');
    const stopIcon = send.querySelector('.ai-stop-icon');
    if (sendIcon) sendIcon.toggleAttribute('hidden', false);
    if (stopIcon) stopIcon.toggleAttribute('hidden', true);
    updateAISendState(screen);
  }

  function closeAIAccountMenu(screen) {
    const menu = screen.querySelector('[data-ai-account-menu]');
    const user = screen.querySelector('.rail-user');
    if (menu) menu.hidden = true;
    if (user) user.classList.remove('is-open');
    screen.querySelectorAll('[data-action="ai-account"]').forEach((button) => button.setAttribute('aria-expanded', 'false'));
  }

  function openAIDrawer(screen, trigger) {
    const drawer = screen.querySelector('[data-ai-drawer]');
    const menuButton = screen.querySelector('[data-action="ai-history"]');
    screen._aiDrawerReturnFocus = trigger || menuButton;
    drawer.hidden = false;
    menuButton?.setAttribute('aria-expanded', 'true');
    requestAnimationFrame(() => screen.querySelector('[data-ai-session-search]')?.focus());
  }

  function closeAIDrawer(screen, restoreFocus = true) {
    const drawer = screen.querySelector('[data-ai-drawer]');
    if (!drawer || drawer.hidden) return;
    drawer.hidden = true;
    screen.querySelector('[data-action="ai-history"]')?.setAttribute('aria-expanded', 'false');
    closeAIAccountMenu(screen);
    if (restoreFocus && screen._aiDrawerReturnFocus instanceof HTMLElement) screen._aiDrawerReturnFocus.focus();
    screen._aiDrawerReturnFocus = null;
  }

  function filterAISessions(screen) {
    const search = screen.querySelector('[data-ai-session-search]');
    const query = search.value.trim().toLowerCase();
    const nodes = [...screen.querySelectorAll('[data-ai-workspace]')];
    let visibleNodes = 0;

    nodes.forEach((node) => {
      if (!query) {
        if (node._aiWasExpanded !== undefined) {
          node.classList.toggle('is-expanded', node._aiWasExpanded);
          const list = node.querySelector('[data-ai-session-list]');
          const toggle = node.querySelector('[data-action="ai-toggle-workspace"]');
          if (list) list.hidden = !node._aiWasExpanded;
          if (toggle) {
            toggle.setAttribute('aria-expanded', String(node._aiWasExpanded));
            toggle.setAttribute('aria-label', node._aiWasExpanded ? '折叠工作区' : '展开工作区');
            toggle.querySelector('use')?.setAttribute('href', node._aiWasExpanded ? '#i-chevron-down' : '#i-chevron-right');
          }
        }
      } else if (node._aiWasExpanded === undefined) {
        node._aiWasExpanded = node.classList.contains('is-expanded');
      }

      const workspaceTitle = node.querySelector('.ws-select span')?.textContent.toLowerCase() || '';
      const rows = [...node.querySelectorAll('.ws-session-row')];
      let visibleRows = 0;
      rows.forEach((row) => {
        const visible = !query || row.textContent.toLowerCase().includes(query);
        row.hidden = !visible;
        if (visible) visibleRows += 1;
      });
      const visible = !query || workspaceTitle.includes(query) || visibleRows > 0;
      node.hidden = !visible;
      if (visible) visibleNodes += 1;
      const empty = node.querySelector('[data-ai-session-empty]');
      if (empty) empty.hidden = !query || visibleRows > 0;
      if (query && visible) {
        node.classList.add('is-expanded');
        const list = node.querySelector('[data-ai-session-list]');
        const toggle = node.querySelector('[data-action="ai-toggle-workspace]');
        if (list) list.hidden = false;
        if (toggle) {
          toggle.setAttribute('aria-expanded', 'true');
          toggle.setAttribute('aria-label', '折叠工作区');
          toggle.querySelector('use')?.setAttribute('href', '#i-chevron-down');
        }
      }
    });

    const searchEmpty = screen.querySelector('[data-ai-search-empty]');
    if (searchEmpty) searchEmpty.hidden = !query || visibleNodes > 0;
    if (!query) nodes.forEach((node) => { delete node._aiWasExpanded; });
  }

  function resetAIWorkspace(screen) {
    clearTimeout(screen._aiResponseTimer);
    screen._aiGenerating = false;
    setAIView(screen, 'welcome');
    const title = screen.querySelector('[data-ai-title]');
    if (title) title.textContent = 'AI 工作区';
    const conversation = screen.querySelector('[data-ai-conversation]');
    conversation.querySelectorAll('.ai-dynamic-turn').forEach((turn) => turn.remove());
    const demoTurn = conversation.querySelector('.ai-demo-turn');
    if (demoTurn) demoTurn.hidden = false;
    conversation.scrollTop = 0;
    const input = screen.querySelector('[data-ai-input]');
    input.value = '';
    input.style.height = 'auto';
    screen.querySelectorAll('[data-ai-mode]').forEach((button) => {
      button.classList.remove('is-active');
      button.setAttribute('aria-pressed', 'false');
    });
    const attachment = screen.querySelector('[data-ai-attachment]');
    attachment.hidden = true;
    resetAIComposerControls(screen);
    const drawer = screen.querySelector('[data-ai-drawer]');
    if (!drawer.hidden) closeAIDrawer(screen);
    const search = screen.querySelector('[data-ai-session-search]');
    if (search) search.value = '';
    screen.querySelectorAll('.ws-session-row').forEach((row) => row.classList.remove('is-active'));
    filterAISessions(screen);
    resetAISendButton(screen);
  }

  function scrollAIToLatest(screen) {
    requestAnimationFrame(() => {
      const panel = screen.querySelector('[data-ai-view="conversation"]');
      if (panel) panel.scrollTop = panel.scrollHeight;
    });
  }

  function finishAIResponse(screen, turn, stopped = false) {
    const status = turn.querySelector('.ai-status');
    const answer = turn.querySelector('.ai-answer');
    const send = screen.querySelector('[data-action="ai-send"]');
    const statusText = status.querySelector('span');
    const statusIcon = status.querySelector('use');
    const assistantState = turn.querySelector('[data-ai-assistant-state]');
    const resultNote = turn.querySelector('[data-ai-result-note]');
    status.classList.remove('is-thinking');
    statusIcon.setAttribute('href', stopped ? '#i-clock' : '#i-check-circle');
    statusText.textContent = stopped ? '已停止生成' : '回答已生成';
    assistantState.textContent = stopped ? '已停止 · 等待继续输入' : '已回答 · 工作区上下文已应用';
    resultNote.textContent = stopped ? 'WORKSPACE CONTEXT · 已停止' : 'WORKSPACE CONTEXT · 已应用';
    const paragraph = document.createElement('p');
    paragraph.textContent = stopped
      ? '已停止。你可以继续补充信息后重新发送。'
      : '我会把这个目标拆成三个阶段：先确认现状，再列出关键依赖，最后形成可执行的下一步清单。如果你补充期望的交付形式和时间范围，我可以继续细化。';
    answer.replaceChildren(paragraph);
    screen._aiGenerating = false;
    resetAISendButton(screen);
    scrollAIToLatest(screen);
  }

  function sendAIMessage(screen) {
    const input = screen.querySelector('[data-ai-input]');
    const text = input.value.trim();
    if (screen._aiGenerating) {
      clearTimeout(screen._aiResponseTimer);
      const turn = screen.querySelector('.ai-dynamic-turn:last-of-type');
      if (turn) finishAIResponse(screen, turn, true);
      return;
    }
    if (!text) {
      showToast('先输入一条消息，再发送给 SoForge');
      input.focus();
      return;
    }

    const deep = screen.querySelector('[data-ai-mode="deep"]').classList.contains('is-active');
    const search = screen.querySelector('[data-ai-mode="search"]').classList.contains('is-active');
    const skillSelect = screen.querySelector('[data-ai-skill]');
    const ratioSelect = screen.querySelector('[data-ai-ratio]');
    const count = screen.querySelector('[data-ai-count]').textContent;
    const conversation = screen.querySelector('[data-ai-conversation]');
    const demoTurn = conversation.querySelector('.ai-demo-turn');
    if (demoTurn) demoTurn.hidden = true;

    const turn = document.createElement('div');
    turn.className = 'ai-dynamic-turn';
    const user = screen.querySelector('[data-ai-user-template]').content.firstElementChild.cloneNode(true);
    user.querySelector('[data-ai-user-text]').textContent = text;
    user.querySelector('[data-ai-user-time]').textContent = new Intl.DateTimeFormat('zh-CN', {
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    }).format(new Date());

    const assistant = screen.querySelector('[data-ai-assistant-template]').content.firstElementChild.cloneNode(true);
    assistant.querySelector('[data-ai-skill-param]').textContent = skillSelect.selectedOptions[0]?.textContent || '文生图';
    assistant.querySelector('[data-ai-ratio-param]').textContent = ratioSelect.value;
    assistant.querySelector('[data-ai-count-param]').textContent = `${count} 张`;
    const thinkingText = deep && search ? '深度思考并搜索工作区…' : deep ? '深度思考中…' : search ? '正在搜索工作区资料…' : '正在组织回答…';
    assistant.querySelector('[data-ai-assistant-state]').textContent = thinkingText;
    assistant.querySelector('[data-ai-status-text]').textContent = thinkingText;
    assistant.querySelector('.ai-status use').setAttribute('href', deep ? '#i-sparkles' : '#i-sync');
    turn.append(user, assistant);
    conversation.append(turn);

    setAIView(screen, 'conversation');
    const title = screen.querySelector('[data-ai-title]');
    title.textContent = text.length > 14 ? `${text.slice(0, 14)}…` : text;
    input.value = '';
    input.style.height = 'auto';
    screen._aiGenerating = true;
    const send = screen.querySelector('[data-action="ai-send"]');
    send.classList.remove('is-empty');
    send.classList.add('is-generating');
    send.setAttribute('aria-label', '停止生成');
    send.querySelector('.ai-send-icon').toggleAttribute('hidden', true);
    send.querySelector('.ai-stop-icon').toggleAttribute('hidden', false);
    scrollAIToLatest(screen);
    screen._aiResponseTimer = setTimeout(() => finishAIResponse(screen, turn), 1200);
  }

  function handleAction(action, target) {
    const screen = activeScreenFrom(target);
    if (!screen) return;
    if (action === 'simulate-scan') {
      showToast('正在识别电脑二维码…');
      setTimeout(() => {
        if (currentMode !== 'single') setMode('single');
        showScreen('pairing');
      }, 700);
      return;
    }
    if (action === 'refresh-sync') {
      showToast('正在刷新设备与工作区状态…');
      return;
    }
    if (action === 'sync-now') {
      showToast('已开始同步最新工作区');
      setTimeout(() => {
        if (currentMode !== 'single') setMode('single');
        showScreen('syncing');
      }, 500);
      return;
    }
    if (action === 'resolve-conflict') {
      showToast('冲突已解决，两个版本均已保留');
      setTimeout(() => showScreen('sync-center'), 650);
      return;
    }
    if (action === 'open-advanced') {
      openSheet(screen, 'advanced');
      return;
    }
    if (action === 'open-appearance') {
      openSheet(screen, 'appearance');
      return;
    }
    if (action === 'open-lightbox') {
      openLightbox(screen);
      return;
    }
    if (action === 'ai-history') {
      openAIDrawer(screen, target);
      return;
    }
    if (action === 'ai-close-history') {
      closeAIDrawer(screen);
      return;
    }
    if (action === 'ai-new') {
      resetAIWorkspace(screen);
      showToast('已开启新对话');
      return;
    }
    if (action === 'ai-count-down' || action === 'ai-count-up') {
      const current = Number(screen.querySelector('[data-ai-count]').textContent);
      updateAICount(screen, current + (action === 'ai-count-up' ? 1 : -1));
      return;
    }
    if (action === 'ai-advanced') {
      const panel = screen.querySelector('[data-ai-advanced]');
      setAIAdvanced(screen, panel.hidden);
      return;
    }
    if (action === 'ai-copy-user') {
      showToast('提示词已复制');
      return;
    }
    if (action === 'ai-session') {
      const drawer = screen.querySelector('[data-ai-drawer]');
      drawer.querySelectorAll('.ws-session-row').forEach((row) => row.classList.toggle('is-active', row === target.closest('.ws-session-row')));
      const title = screen.querySelector('[data-ai-title]');
      if (title) title.textContent = target.dataset.aiSessionTitle;
      setAIView(screen, target.dataset.aiSessionView);
      closeAIDrawer(screen);
      scrollAIToLatest(screen);
      return;
    }
    if (action === 'ai-toggle-workspace') {
      const node = target.closest('[data-ai-workspace]');
      const expanded = !node.classList.contains('is-expanded');
      node.classList.toggle('is-expanded', expanded);
      node.querySelector('[data-ai-session-list]').hidden = !expanded;
      target.setAttribute('aria-expanded', String(expanded));
      target.setAttribute('aria-label', expanded ? '折叠工作区' : '展开工作区');
      target.querySelector('use')?.setAttribute('href', expanded ? '#i-chevron-down' : '#i-chevron-right');
      return;
    }
    if (action === 'ai-select-workspace') {
      screen.querySelectorAll('.ws-node').forEach((node) => node.classList.toggle('is-selected', node === target.closest('.ws-node')));
      showToast(`已切换工作区 · ${target.querySelector('span')?.textContent || ''}`);
      return;
    }
    if (action === 'ai-add-workspace') {
      showToast('添加工作区入口已就绪');
      return;
    }
    if (action === 'ai-workspace-menu' || action === 'ai-session-menu') {
      showToast(action === 'ai-workspace-menu' ? '工作区更多操作' : '会话更多操作');
      return;
    }
    if (action === 'ai-archive') {
      showToast('归档会话 · 3 项');
      return;
    }
    if (action === 'ai-account') {
      const menu = screen.querySelector('[data-ai-account-menu]');
      const open = menu.hidden;
      closeAIAccountMenu(screen);
      menu.hidden = !open;
      screen.querySelector('.rail-user')?.classList.toggle('is-open', open);
      screen.querySelectorAll('[data-action="ai-account"]').forEach((button) => button.setAttribute('aria-expanded', String(open)));
      return;
    }
    if (action === 'ai-account-profile' || action === 'ai-account-theme' || action === 'ai-account-settings') {
      closeAIAccountMenu(screen);
      showToast(action === 'ai-account-profile' ? '个人资料入口' : action === 'ai-account-theme' ? '外观主题入口' : '通用设置入口');
      return;
    }
    if (action === 'ai-logout') {
      closeAIAccountMenu(screen);
      showToast('退出登录为设计演示');
      return;
    }
    if (action === 'ai-voice') {
      return;
    }
    if (action === 'ai-suggestion') {
      const input = screen.querySelector('[data-ai-input]');
      input.value = target.dataset.aiPrompt;
      input.style.height = 'auto';
      input.style.height = `${Math.min(input.scrollHeight, 104)}px`;
      updateAISendState(screen);
      input.focus();
      return;
    }
    if (action === 'ai-attach') {
      screen.querySelector('[data-ai-attachment]').hidden = false;
      showToast('已添加参考图 · hero_final.png');
      return;
    }
    if (action === 'ai-remove-attachment') {
      screen.querySelector('[data-ai-attachment]').hidden = true;
      return;
    }
    if (action === 'ai-send') {
      sendAIMessage(screen);
      return;
    }
    if (action === 'ai-copy') {
      showToast('回答已复制');
      return;
    }
    if (action === 'ai-retry') {
      showToast('正在重新生成回答…');
      setTimeout(() => showToast('已更新回答'), 700);
      return;
    }
    if (action === 'ai-feedback') {
      const active = target.classList.toggle('is-active');
      target.setAttribute('aria-pressed', String(active));
      if (active) showToast('感谢反馈');
      return;
    }
    if (action === 'select-all') {
      showToast('已选择 4 张生成结果');
      return;
    }
    if (action === 'toast') {
      showToast(target.dataset.message || '操作已完成');
    }
  }

  document.addEventListener('click', (event) => {
    const target = event.target.closest('button, a[data-action], [data-toggle], [data-tab], [data-archive-stage], [data-task-filter], [data-board-filter], [data-choice], [data-close-sheet], [data-close-lightbox]');
    if (!target) return;

    if (target.dataset.aiMode) {
      const active = target.classList.toggle('is-active');
      target.setAttribute('aria-pressed', String(active));
      return;
    }
    if (target.dataset.go) {
      if (currentMode !== 'single') setMode('single');
      showScreen(target.dataset.go);
      return;
    }
    if (target.dataset.goSpec) {
      setMode('single');
      showScreen(target.dataset.goSpec);
      return;
    }
    if (target.dataset.mode) {
      setMode(target.dataset.mode);
      return;
    }
    if (target.dataset.themeTarget) {
      setTheme(target.dataset.themeTarget);
      return;
    }
    if (target.dataset.appearanceTheme) {
      setTheme(target.dataset.appearanceTheme);
      return;
    }
    if (target.hasAttribute('data-toggle')) {
      const enabled = !target.classList.contains('is-on');
      target.classList.toggle('is-on', enabled);
      target.setAttribute('aria-checked', String(enabled));
      return;
    }
    if (target.hasAttribute('data-close-sheet')) {
      const backdrop = target.closest('.sheet-backdrop');
      if (backdrop) backdrop.hidden = true;
      return;
    }
    if (target.hasAttribute('data-close-lightbox')) {
      const lightbox = target.closest('.lightbox');
      if (lightbox) lightbox.hidden = true;
      return;
    }
    if (target.dataset.action) {
      handleAction(target.dataset.action, target);
      return;
    }
    if (target.dataset.tab) {
      const screen = activeScreenFrom(target);
      screen.querySelectorAll('[data-tab]').forEach((button) => {
        const active = button === target;
        button.classList.toggle('is-active', active);
        if (button.getAttribute('role') === 'tab') button.setAttribute('aria-selected', String(active));
      });
      screen.querySelectorAll('[data-panel]').forEach((panel) => {
        const active = panel.dataset.panel === target.dataset.tab;
        panel.classList.toggle('is-active', active);
        panel.hidden = !active;
      });
      if (target.closest('.community-nav')) screen.querySelector('.community-scroll')?.scrollTo({ top: 0 });
      return;
    }
    if (target.dataset.archiveStage) {
      const screen = activeScreenFrom(target);
      screen.querySelectorAll('[data-archive-stage]').forEach((button) => button.classList.toggle('is-active', button === target));
      screen.querySelectorAll('[data-archive-panel]').forEach((panel) => {
        const active = panel.dataset.archivePanel === target.dataset.archiveStage;
        panel.classList.toggle('is-active', active);
        panel.hidden = !active;
      });
      return;
    }
    if (target.dataset.taskFilter) {
      const screen = activeScreenFrom(target);
      screen.querySelectorAll('[data-task-filter]').forEach((button) => button.classList.toggle('is-active', button === target));
      screen.querySelectorAll('[data-task-panel]').forEach((panel) => {
        const active = panel.dataset.taskPanel === target.dataset.taskFilter;
        panel.classList.toggle('is-active', active);
        panel.hidden = !active;
      });
      return;
    }
    if (target.dataset.boardFilter) {
      document.querySelectorAll('[data-board-filter]').forEach((button) => button.classList.toggle('is-active', button === target));
      const filter = target.dataset.boardFilter;
      screenBoard.querySelectorAll('.board-card').forEach((card) => {
        card.hidden = filter !== 'all' && card.dataset.group !== filter;
      });
      return;
    }
    if (target.hasAttribute('data-choice')) {
      const screen = activeScreenFrom(target);
      screen.querySelectorAll('[data-choice]').forEach((choice) => choice.classList.toggle('is-selected', choice === target));
    }
  });

  document.addEventListener('click', (event) => {
    const screen = activeScreenFrom(event.target);
    if (event.target.matches('[data-ai-drawer]')) {
      closeAIDrawer(screen);
      return;
    }
    if (event.target.classList.contains('sheet-backdrop')) event.target.hidden = true;
    if (screen && !event.target.closest('.rail-user')) closeAIAccountMenu(screen);
  });

  document.addEventListener('input', (event) => {
    const screen = activeScreenFrom(event.target);
    if (event.target.matches('[data-ai-input]')) {
      event.target.style.height = 'auto';
      event.target.style.height = `${Math.min(event.target.scrollHeight, 104)}px`;
      updateAISendState(screen);
      return;
    }
    if (event.target.matches('[data-ai-session-search]')) filterAISessions(screen);
  });

  document.addEventListener('pointerdown', (event) => {
    const voice = event.target.closest('[data-action="ai-voice"]');
    if (!voice) return;
    event.preventDefault();
    voice.setPointerCapture(event.pointerId);
    voice.classList.add('is-recording');
    voice.setAttribute('aria-pressed', 'true');
    showToast('正在聆听…');
  });

  function finishVoiceDemo(voice, cancelled = false) {
    if (!voice?.classList.contains('is-recording')) return;
    voice.classList.remove('is-recording');
    voice.setAttribute('aria-pressed', 'false');
    showToast(cancelled ? '已取消语音输入' : '语音输入演示已完成');
  }

  document.addEventListener('pointerup', (event) => finishVoiceDemo(event.target.closest('[data-action="ai-voice"]')));
  document.addEventListener('pointercancel', (event) => finishVoiceDemo(event.target.closest('[data-action="ai-voice"]'), true));

  screenSelect.addEventListener('change', () => showScreen(screenSelect.value));
  document.getElementById('prevScreen').addEventListener('click', () => {
    const index = Math.max(0, indexOf(currentId) - 1);
    showScreen(screens[index].dataset.screen);
  });
  document.getElementById('nextScreen').addEventListener('click', () => {
    const index = Math.min(screens.length - 1, indexOf(currentId) + 1);
    showScreen(screens[index].dataset.screen);
  });

  document.addEventListener('keydown', (event) => {
    const typing = event.target.matches('input, textarea, select, [contenteditable="true"]');
    if (event.key === 'Escape') {
      const activeScreen = document.querySelector('.app-screen.is-active');
      const drawer = activeScreen?.querySelector('[data-ai-drawer]');
      if (drawer && !drawer.hidden) {
        event.preventDefault();
        closeAIDrawer(activeScreen);
        return;
      }
      const accountMenu = activeScreen?.querySelector('[data-ai-account-menu]');
      if (accountMenu && !accountMenu.hidden) {
        closeAIAccountMenu(activeScreen);
        return;
      }
      const advancedPanel = activeScreen?.querySelector('[data-ai-advanced]');
      const advancedToggle = activeScreen?.querySelector('[data-action="ai-advanced"]');
      if (advancedPanel && !advancedPanel.hidden) {
        event.preventDefault();
        setAIAdvanced(activeScreen, false);
        advancedToggle?.focus();
        return;
      }
      document.querySelectorAll('.app-screen.is-active .sheet-backdrop, .app-screen.is-active .lightbox').forEach((overlay) => {
        overlay.hidden = true;
      });
      return;
    }
    if (event.key === 'Tab') {
      const activeScreen = document.querySelector('.app-screen.is-active');
      const drawer = activeScreen?.querySelector('[data-ai-drawer]');
      if (!drawer || drawer.hidden) return;
      const focusable = [...drawer.querySelectorAll('button:not([hidden]), input:not([hidden]), a[href]')].filter((element) => element.offsetParent !== null);
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
      return;
    }
    if (event.target.matches('[data-ai-input]') && event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      sendAIMessage(activeScreenFrom(event.target));
      return;
    }
    if (typing || currentMode !== 'single') return;
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      showScreen(screens[Math.max(0, indexOf(currentId) - 1)].dataset.screen);
    }
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      showScreen(screens[Math.min(screens.length - 1, indexOf(currentId) + 1)].dataset.screen);
    }
    if (event.key.toLowerCase() === 'd') {
      const current = themeOrder.indexOf(document.documentElement.dataset.themeStyle);
      setTheme(themeOrder[(current + 1) % themeOrder.length]);
    }
  });

  window.addEventListener('hashchange', () => {
    const id = location.hash.replace('#', '');
    if (screens.some((screen) => screen.dataset.screen === id)) showScreen(id, { hash: false });
  });

  populateScreens();
  buildBoard();
  if (!screens.some((screen) => screen.dataset.screen === currentId)) currentId = 'home';
  showScreen(currentId, { hash: false });
  setMode('single');
  setTheme(document.documentElement.dataset.themeStyle || 'ironcore');
})();
