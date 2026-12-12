/* SoForge Harness · implementation-synchronized static prototype. */
(() => {
  'use strict'

  const $ = (selector, root = document) => root.querySelector(selector)
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector))
  const hidden = (element, value) => { if (element) element.hidden = value }
  const escapeHtml = (value) => String(value ?? '').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char])

  const PREVIEWS = {
    boot: ['00', '启动 · 冷启动与依赖检查', '恢复安全存储、登录态、SQLite 会话索引，再探测本地生成引擎。'],
    welcome: ['01', '欢迎 · 新会话引导', '工作区与技能由本地索引恢复；欢迎页快捷操作可由扩展贡献。'],
    running: ['02', '生成中 · 骨架与步进', '采样中保留参数、进度和停止入口；侧栏工作区显示运行指示。'],
    result: ['03', '结果 · 成图与批次操作', '支持逐图预览、下载、归档，以及复用提示词和基于此迭代。'],
    archive: ['04', '角色档案 · 三段成图', '主视觉、三视图与解构图保持角色一致，桌面端采用左主图右图纸布局。'],
    menu: ['05', '工作区菜单 · 置顶 / 编辑 / 封存', '菜单从工作区行定位；默认工作区不可封存。'],
    advanced: ['06', '高级参数 · 分段采样', '档案技能按主视觉、三视图、解构图分别配置采样与提示词。'],
    settings: ['07', '设置中心 · 账号与偏好', '八个内置设置分组；扩展仍可贡献设置导航与面板。'],
    skills: ['08', '技能 · ComfyUI 与大模型文本', '统一管理图片技能与文本技能；AI Harness 智能体扩展按权限调用。'],
    plugins: ['09', '扩展 · 加载状态与安全边界', '管理本地扩展目录、界面壳、重载与重新扫描，失败扩展保留诊断信息。'],
    managed: ['10', '连接设置 · 托管引擎', '连接已有 ComfyUI，或配置安装目录、Python、端口、模型路径并启停进程。'],
    upload: ['11', '上传档案 · 投稿表单', '提交主视觉、作品信息、工作流 JSON、三视图与解构图。'],
    workspaceEdit: ['12', '编辑工作区 · 标识与封存', '来源文件夹只读，可修改名称、图标、颜色并封存非默认工作区。'],
    delete: ['13', '删除确认 · 不可撤销', '删除会话前明确提示会话将从本机移除，且无法撤销。'],
    lightbox: ['14', '灯箱 · 大图切换', '支持左右切换、方向键与 Esc；不提供下载或归档按钮。'],
    error: ['15', '失败 · 链路诊断', '保留失败原因与输入参数，提供重新检测和连接设置。'],
    signin: ['16', '扫码登录 · 手机 App 确认', '默认登录方式；二维码轮询、过期刷新与扫描确认状态同源展示。'],
    email: ['17', '邮箱登录 · 记住设备', '邮箱密码登录，可切换密码可见性与记住此设备。'],
    mfa: ['18', '二次验证 · 动态验证码', '账号需要 MFA 时验证挑战令牌与动态验证码。'],
    enroll: ['19', 'MFA 绑定 · 验证器与恢复码', '首次登录可绑定验证器，并生成一次性恢复码。'],
    recovery: ['20', '恢复码 · 安全保存', '展示绑定后恢复码，可复制并由用户确认已安全保存。'],
    membership: ['21', '会员提示 · 许可与设备校验', '无权限、许可到期、设备校验失败或离线时提供统一提示。'],
    safeMode: ['22', '安全模式 · 扩展暂停', '全局横幅提示扩展暂停，并允许以正常模式重新启动。'],
    models: ['23', 'AI 模型 · 三类提供方', 'OpenAI 兼容、Ollama 与 llama.cpp 共用模型注册表；密钥只显示安全状态。'],
    characterBrief: ['24', 'IP 角色创作 · 智能体简报', 'Harness 扩展编排文本创作、文生图、参考图编辑与角色档案技能。'],
    characterProfile: ['25', 'IP 角色档案 · 技能执行轨迹', '文本与图片技能独立记录；主视觉、三视图和解构图保留部分结果。'],
    characterPartial: ['26', '角色创作 · 部分失败', '三视图失败时保留完整文本和主视觉，可仅重试失败阶段。'],
    characterPrivacy: ['27', '在线外发 · 数据范围确认', '发送角色材料前展示目标提供方、模型与材料范围；本地回环不触发此提示。'],
  }

  const MODES = { t2i: ['文生图', '3:4', 4], edit: ['参考图编辑', '16:9', 4], archive: ['角色档案', '9:16', 3] }
  const RATIOS = ['1:1', '2:3', '3:2', '3:4', '4:3', '9:16', '16:9', '21:9']
  const RESOLUTIONS = { '1:1': '1024 × 1024', '2:3': '840 × 1256', '3:2': '1256 × 840', '3:4': '888 × 1184', '4:3': '1184 × 888', '9:16': '768 × 1368', '16:9': '1368 × 768', '21:9': '1568 × 672' }
  const SETTINGS_LABELS = { profile: '个人资料', general: '通用', appearance: '主题外观', models: 'AI 模型', skills: '技能', connection: '连接设置', shortcuts: '快捷键', plugins: '扩展', about: '关于' }
  const LANGUAGES = { '简体中文': 'zh-CN', '繁體中文': 'zh-TW', English: 'en-US', '日本語': 'ja-JP', '한국어': 'ko-KR', Deutsch: 'de-DE' }
  const THEMES = { ironcore: 'IRONCORE', nexus: 'NEXUS', daylight: '亮色晨曦' }
  const DEFAULT_ENDPOINT = 'http://127.0.0.1:8188'
  const DEFAULT_PROMPT = '描述角色、服饰、材质与光影，生成概念图…'
  const SKILL_DETAILS = {
    t2i: { title: '文生图', kind: 'ComfyUI', boundary: '工作流受保护', icon: '#i-image', description: '描述主体、服饰、材质与光影，生成单阶段概念图。' },
    edit: { title: '参考图编辑', kind: 'ComfyUI', boundary: '图片引用受保护', icon: '#i-ws-paperclip', description: '保留参考图结构与角色特征，按指令完成局部调整。' },
    archive: { title: '角色档案', kind: 'ComfyUI', boundary: '阶段任务受保护', icon: '#i-layers', description: '编排主视觉、三视图与解构图，每阶段独立确认和记录。' },
    text: { title: '通用文本创作', kind: 'LLM 文本', boundary: '模型路由受保护', icon: '#i-sparkles', description: '为智能体扩展提供构思、结构化档案、局部重写与图片提示词能力。' },
  }
  const EDIT_PROMPT = '将参考图的装甲改为黑金蚀刻配色，保留白色马尾与绯红长袍，背景换成雨夜机库。'
  const ARCHIVE_PROMPT = '为「赤霄·零式」生成角色档案：白发动能装甲女武士，绯红破损长袍，黑金机械义体，太刀与雨夜机库；主视觉、三视图、解构图保持同一角色设定。'
  const RESULT_PROMPT = '白发动能装甲女武士，绯红破损长袍与黑金机械义体，手持能量太刀，站姿全身像，雨夜机库背景，电影级逆光，概念设定图。'

  const VIEWS = {
    boot: { boot: true },
    welcome: { panel: 'welcome', session: null, crumb: 'WORKSPACE / NEW SESSION', title: '文生图', windowSession: '新会话', mode: 't2i', ratio: '3:4', count: 4, prompt: '', chip: null },
    running: { panel: 'running', session: 'hangar', crumb: 'WORKSPACE / SESSION / RUNNING', title: '参考图编辑', windowSession: '雨夜机库参考图改造', mode: 'edit', ratio: '16:9', count: 2, prompt: EDIT_PROMPT, chip: 'running', attach: true, running: true },
    result: { panel: 'result', session: 'armor', crumb: 'WORKSPACE / SESSION / RESULT', title: '文生图', windowSession: '白发动能装甲三视图', mode: 't2i', ratio: '3:4', count: 3, prompt: RESULT_PROMPT, chip: 'done' },
    archive: { panel: 'archive', session: 'crimson', crumb: 'WORKSPACE / SESSION / ARCHIVE', title: '角色档案', windowSession: '赤霄·零式角色设定', mode: 'archive', ratio: '9:16', count: 3, prompt: ARCHIVE_PROMPT, chip: 'done' },
    menu: { base: 'archive', workspaceMenu: true },
    advanced: { base: 'archive', advanced: true },
    settings: { settings: true, section: 'profile' },
    models: { settings: true, section: 'models' },
    characterBrief: { panel: 'characterBrief', session: 'crimson', crumb: 'CREATE / IP CHARACTER / BRIEF', title: 'IP 角色创作', windowSession: '赤霄 · 角色设定', panelMode: 'character', mode: 't2i', ratio: '3:4', count: 1 },
    characterProfile: { panel: 'characterProfile', session: 'crimson', crumb: 'CREATE / IP CHARACTER / PROFILE', title: 'IP 角色档案', windowSession: '赤霄 · 角色档案', panelMode: 'character', mode: 't2i', ratio: '3:4', count: 1 },
    characterPartial: { panel: 'characterProfile', session: 'crimson', crumb: 'CREATE / IP CHARACTER / PARTIAL', title: 'IP 角色档案', windowSession: '赤霄 · 角色档案', panelMode: 'character', mode: 't2i', ratio: '3:4', count: 1, characterPartial: true },
    characterPrivacy: { panel: 'characterBrief', session: 'crimson', crumb: 'CREATE / IP CHARACTER / PRIVACY', title: 'IP 角色创作', windowSession: '赤霄 · 角色设定', panelMode: 'character', mode: 't2i', ratio: '3:4', count: 1, characterPrivacy: true },
    skills: { settings: true, section: 'skills' },
    plugins: { settings: true, section: 'plugins' },
    managed: { settings: true, section: 'connection', managed: true },
    upload: { base: 'archive', overlay: 'uploadModal' },
    workspaceEdit: { base: 'archive', overlay: 'workspaceEditModal' },
    delete: { base: 'archive', overlay: 'deleteModal' },
    membership: { base: 'archive', overlay: 'membershipModal' },
    lightbox: { base: 'result', lightbox: true },
    error: { panel: 'error', session: 'hangar', crumb: 'WORKSPACE / SESSION / FAILED', title: '参考图编辑', windowSession: '雨夜机库参考图改造', mode: 'edit', ratio: '16:9', count: 1, prompt: '将参考图的长袍替换为深色皮革，保留机械义体与太刀，背景保留雨夜机库。', chip: null, attach: true },
    signin: { signin: true, login: 'qrcode' },
    email: { signin: true, login: 'password' },
    mfa: { signin: true, login: 'mfa' },
    enroll: { signin: true, login: 'enroll' },
    recovery: { signin: true, login: 'recovery' },
    safeMode: { base: 'archive', safeMode: true },
  }

  const SESSION_VIEWS = { crimson: 'archive', ronin: 'result', hangar: 'error', armor: 'result', alley: 'result', duel: 'result' }
  const SESSION_META = {
    crimson: ['赤霄 零式 角色档案 白发动能装甲 绯红 太刀'],
    ronin: ['赛博浪人 概念立绘 文生图'],
    hangar: ['雨夜机库 参考图 编辑 黑金蚀刻 生成中'],
    armor: ['白发 动能装甲 三视图 文生图'],
    alley: ['霓虹 巷战 概念'],
    duel: ['义体武士 阵面对决 封存'],
  }
  const GALLERIES = {
    result: [
      { src: 'assets/images/hero.jpg', caption: '文生图 · 01', alt: '动能装甲主视觉生成结果' },
      { src: 'assets/images/turnaround.jpg', caption: '文生图 · 02', alt: '动能装甲三视图生成结果' },
      { src: 'assets/images/breakdown.jpg', caption: '文生图 · 03', alt: '动能装甲解构图生成结果' },
    ],
    archive: [
      { src: 'assets/images/hero.jpg', caption: '主视觉 · 01', alt: '赤霄·零式主视觉' },
      { src: 'assets/images/turnaround.jpg', caption: '三视图 · 02', alt: '赤霄·零式三视图' },
      { src: 'assets/images/breakdown.jpg', caption: '解构图 · 03', alt: '赤霄·零式解构图' },
    ],
  }

  const CHARACTER_FIELD_LABELS = {
    name: '角色名字', aliases: '别名 / 称号', identity: '身份定位', personality: '性格',
    background: '背景故事', worldview: '世界观', motivation: '核心动机', speechStyle: '说话风格', visualTraits: '视觉特征',
  }

  const characterProfile = {
    name: '赤霄 · 零式',
    aliases: '零式、绯色行者',
    identity: '守护旧城区边界的前机甲调查员，持有家传能量太刀。',
    personality: '克制、克制中带锋利。对弱者保持距离，却会替陌生人挡住致命一击。',
    background: '在雨夜机库事故中失去导师，带着被封印的义体离开第七区。她一直寻找事故真相，也害怕重新唤醒武器核心。',
    worldview: '近未来东方都市。财团控制能源，街区以旧机库和黑市义体维持运转；人物命运围绕“记忆是否属于自己”展开。',
    motivation: '查清导师失踪的真相，并决定是否摧毁会吞噬记忆的零式核心。',
    speechStyle: '短句、冷静，偶尔用旧军用手册里的术语。承诺之前会先观察对方。',
    visualTraits: '白色长发、绯红破损长袍、黑金机械义体、能量太刀、雨夜机库。',
  }

  const appWindow = $('#appWindow')
  const workspaceMain = $('#workspaceMain')
  const bootScreen = $('#bootScreen')
  const signinScreen = $('[data-signin]')
  const settingsScreen = $('#settingsScreen')
  const settingsContent = $('#settingsContent')
  const settingsNav = $('#settingsNav')
  const settingsSearch = $('#settingsSearch')
  const settingsSearchEmpty = $('#settingsSearchEmpty')
  const stageBody = $('#stageBody')
  const stageCrumb = $('#stageCrumb')
  const stageTitle = $('#stageTitle')
  const stageChip = $('#stageChip')
  const stageChipRunning = $('#stageChipRunning')
  const sessionSearch = $('#sessionSearch')
  const railEmpty = $('#railEmpty')
  const sessionMenu = $('#sessionMenu')
  let workspaceMenu = $('#workspaceMenu')
  const accountButton = $('#accountButton')
  const accountMenu = $('#accountMenu')
  const engineStatus = $('#engineStatus')
  const overlayLayer = $('#overlayLayer')
  const overlays = $$('#overlayLayer .session-modal')
  const lightbox = $('#lightbox')
  const toast = $('#protoToast')
  const composer = $('#composer')
  const composerText = $('#composerText')
  const advancedPanel = $('#advancedPanel')
  const advancedToggle = $('#advancedToggle')
  const countControl = $('#countControl')
  const archiveSampling = $('#archiveSampling')
  const archiveStages = $('#archiveStages')

  let currentView = 'boot'
  let currentBase = 'archive'
  let currentMode = 't2i'
  let currentRatio = '3:4'
  let currentCount = 4
  let overlayBase = null
  let menuTrigger = null
  let menuKind = null
  let toastTimer = 0
  let lightboxGallery = GALLERIES.result
  let lightboxIndex = 0
  let lightboxTrigger = null
  let standardFields = null
  let settingsReturnView = 'archive'
  let engineMode = 'attach'
  let loginPanel = 'qrcode'
  let qrTimer = 0
  let railWidth = 292
  let activeProvider = 'online'
  let llamaSecretSaved = false
  let characterStep = 'brief'
  let activeSkill = 't2i'
  let characterXianxia = false
  let characterSaved = false
  let characterPrivacyAccepted = false

  function showToast(message) {
    if (!message) return
    $('span', toast).textContent = message
    toast.classList.add('is-visible')
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => toast.classList.remove('is-visible'), 2400)
  }

  function setEngineStatus(text) {
    engineStatus.innerHTML = `<i></i>${text}`
  }

  function applyTheme(theme) {
    const next = THEMES[theme] ? theme : 'ironcore'
    document.documentElement.dataset.themeStyle = next
    $$('[data-theme-target]').forEach((button) => {
      const active = button.dataset.themeTarget === next
      button.classList.toggle('is-active', active)
      button.setAttribute('aria-checked', String(active))
    })
    $$('[data-settings-theme]').forEach((button) => {
      const active = button.dataset.settingsTheme === next
      button.classList.toggle('is-active', active)
      button.setAttribute('aria-checked', String(active))
    })
    $('#accountThemeValue').textContent = THEMES[next]
  }

  function applyFontSize(size) {
    const next = ['small', 'medium', 'large'].includes(size) ? size : 'small'
    document.documentElement.dataset.fontSize = next
    $$('[data-settings-font-size]').forEach((input) => { input.checked = input.value === next })
    showToast(`会话文字已切换为${{ small: '小', medium: '中', large: '大' }[next]}`)
  }

  function applyLanguage(name) {
    const next = LANGUAGES[name] ? name : '简体中文'
    document.documentElement.lang = LANGUAGES[next]
    $('#settingsLanguageValue').textContent = next
    $('#accountLangValue').textContent = next
    $$('[data-settings-language]').forEach((option) => {
      const active = option.dataset.settingsLanguage === next
      option.classList.toggle('is-selected', active)
      option.setAttribute('aria-selected', String(active))
    })
    showToast(`界面语言已切换为 ${next}`)
  }

  function setAccountMenu(open) {
    if (!accountMenu || !accountButton) return
    accountMenu.hidden = !open
    accountButton.setAttribute('aria-expanded', String(open))
    $('.rail-user').classList.toggle('is-open', open)
    if (open) $('button', accountMenu)?.focus({ preventScroll: true })
  }

  function setPreview(view) {
    const preview = PREVIEWS[view] || PREVIEWS.welcome
    $('#previewIndex').textContent = preview[0]
    $('#previewTitle').textContent = preview[1]
    $('#previewDesc').textContent = preview[2]
    $$('.state-btn').forEach((button) => button.classList.toggle('is-active', button.dataset.viewTarget === view))
  }

  function setActiveSession(key) {
    $$('.ws-session-row').forEach((row) => row.classList.toggle('is-active', Boolean(key) && row.dataset.session === key))
    if (!key) return
    const row = $(`.ws-session-row[data-session="${key}"]`)
    const node = row?.closest('.ws-node')
    if (node) setWorkspaceOpen(node, true)
  }

  function setWorkspaceOpen(node, open) {
    if (!node) return
    node.classList.toggle('is-open', open)
    const row = $('.ws-row', node)
    const sessions = $('.ws-sessions', node)
    row.setAttribute('aria-expanded', String(open))
    $('use', $('.ws-chev', row)).setAttribute('href', open ? '#i-chevron-down' : '#i-chevron-right')
    hidden(sessions, !open)
  }

  function setMode(mode) {
    currentMode = MODES[mode] ? mode : 't2i'
    $('#modeLabel').textContent = MODES[currentMode][0]
    $('#modeButton').setAttribute('aria-label', `当前工作流：${MODES[currentMode][0]}，点击切换`)
    hidden($('#attachButton'), currentMode !== 'edit')
    hidden($('#archiveFixed'), currentMode !== 'archive')
    if (!advancedFields()) return
    standardFields.hidden = currentMode === 'archive'
    hidden(archiveSampling, currentMode !== 'archive')
    hidden(archiveStages, currentMode !== 'archive')
  }

  function setRatio(ratio) {
    currentRatio = RATIOS.includes(ratio) ? ratio : '3:4'
    $('#ratioLabel').textContent = currentRatio
    $('#resolutionLabel').textContent = RESOLUTIONS[currentRatio]
    $$('.stage-panel:not([hidden]) .shot-grid').forEach((grid) => { grid.style.setProperty('--shot-ratio', currentRatio.replace(':', ' / ')) })
  }

  function setCount(value) {
    currentCount = Math.max(1, Math.min(4, Number(value) || 1))
    if (currentMode === 'archive') currentCount = 3
    $('#countLabel').textContent = currentCount
    $$('button', countControl).forEach((button) => { button.disabled = currentMode === 'archive' })
  }

  function advancedFields() {
    if (standardFields) return true
    const template = $('#standardSampling')
    if (!template) return false
    standardFields = document.createElement('div')
    standardFields.className = 'adv-standard-fields'
    standardFields.innerHTML = template.innerHTML
    $('.adv-field', advancedPanel).insertAdjacentElement('afterend', standardFields)
    return true
  }

  function setAdvanced(open) {
    hidden(advancedPanel, !open)
    advancedToggle.classList.toggle('is-on', open)
    advancedToggle.setAttribute('aria-expanded', String(open))
    setMode(currentMode)
  }

  function setRunning(running) {
    composer.classList.toggle('is-running', running)
    hidden($('#composerHint'), running)
    hidden($('#composerRunningHint'), !running)
    hidden($('#composerProgress'), !running)
    hidden($('#sendButton'), running)
    hidden($('#stopButton'), !running)
  }

  function renderBase(view) {
    const base = VIEWS[view]
    if (!base || base.settings || base.signin || base.boot) return
    currentBase = view
    hidden(bootScreen, true)
    hidden(signinScreen, true)
    hidden(settingsScreen, true)
    hidden(workspaceMain, false)
    hidden(composer, Boolean(base.panelMode))
    hidden($('#safeModeBanner'), true)
    workspaceMain.removeAttribute('aria-hidden')
    $('#windowCrumb').textContent = '工作台'
    $('#windowSession').textContent = base.windowSession || '新会话'
    $('#windowAccount').textContent = 'jsongkey'
    $('#windowAvatar').innerHTML = 'J<i class="rail-user-presence is-online"></i>'
    setEngineStatus(base.panel === 'error' ? 'ENGINE OFFLINE' : base.running ? 'LOCAL ENGINE' : 'LOCAL ENGINE')
    stageCrumb.textContent = base.crumb
    stageTitle.textContent = base.title
    hidden(stageChip, base.chip !== 'done')
    hidden(stageChipRunning, base.chip !== 'running')
    $$('.stage-panel').forEach((panel) => hidden(panel, panel.dataset.panel !== base.panel))
    setMode(base.mode)
    setRatio(base.ratio || MODES[base.mode][1])
    setCount(base.count || MODES[base.mode][2])
    setActiveSession(base.session)
    composerText.value = base.prompt || ''
    composerText.placeholder = base.mode === 'archive' ? '描述角色档案主视觉与三视图的一致设定…' : base.mode === 'edit' ? '描述需要修改的参考图内容…' : DEFAULT_PROMPT
    hidden($('#attachRow'), !base.attach)
    hidden($('#negativeRow'), true)
    $('#negativeToggle').classList.remove('is-on')
    setAdvanced(Boolean(base.advanced))
    setRunning(Boolean(base.running))
    requestAnimationFrame(() => {
      const forge = $('.stage-panel:not([hidden]) .msg-forge')
      stageBody.scrollTop = base.panel === 'welcome' || base.advanced || !forge ? 0 : Math.max(0, forge.offsetTop - 12)
    })
  }

  function renderBoot() {
    currentBase = 'archive'
    document.body.dataset.view = 'boot'
    hidden(bootScreen, false)
    hidden(signinScreen, true)
    hidden(settingsScreen, true)
    hidden(workspaceMain, true)
    hidden($('#safeModeBanner'), true)
    $('#windowCrumb').textContent = '冷启动'
    $('#windowSession').textContent = 'INITIALIZING'
    $('#windowAccount').textContent = '—'
    $('#windowAvatar').textContent = '·'
    setEngineStatus('ENGINE PROBE')
    setActiveSession(null)
  }

  function renderSignin(panel = 'qrcode') {
    currentBase = 'archive'
    document.body.dataset.view = 'signin'
    hidden(bootScreen, true)
    hidden(signinScreen, false)
    hidden(settingsScreen, true)
    hidden(workspaceMain, true)
    hidden($('#safeModeBanner'), true)
    $('#windowCrumb').textContent = '鉴权'
    $('#windowSession').textContent = '未登录'
    $('#windowAccount').textContent = '未登录'
    $('#windowAvatar').textContent = '?'
    setEngineStatus('ENGINE STANDBY')
    setActiveSession(null)
    setLoginPanel(panel)
  }

  function setLoginPanel(panel) {
    loginPanel = ['qrcode', 'password', 'mfa', 'enroll', 'recovery'].includes(panel) ? panel : 'qrcode'
    $$('[data-login-panel]').forEach((item) => hidden(item, item.dataset.loginPanel !== loginPanel))
    const meta = {
      qrcode: ['HARNESS CLIENT // QR SIGN IN', '扫码登录工作台', '使用 SoForge 手机 App 扫码，确认后即可进入桌面工作台。', '使用账号密码', '#i-qrcode'],
      password: ['HARNESS CLIENT // EMAIL SIGN IN', '账号密码登录', '输入账号信息，桌面端使用系统安全存储保护登录凭证。', '使用扫码登录', '#i-mail'],
      mfa: ['HARNESS CLIENT // TWO FACTOR', '完成二次验证', '输入验证器中的动态验证码，继续登录。', '返回账号密码', '#i-shield'],
      enroll: ['HARNESS CLIENT // MFA ENROLLMENT', '绑定账号验证器', '首次使用此账号，请绑定验证器并保存恢复码。', '返回账号密码', '#i-shield'],
      recovery: ['HARNESS CLIENT // RECOVERY CODES', '保存恢复码', '这些一次性恢复码可在验证器不可用时恢复账号。', '已完成', '#i-key'],
    }[loginPanel]
    $('#loginMono').textContent = meta[0]
    $('#loginTitle').textContent = meta[1]
    $('#loginSub').textContent = meta[2]
    $('#loginModeTag span').textContent = meta[3]
    $('use', $('#loginModeTag')).setAttribute('href', meta[4])
    if (loginPanel === 'qrcode') {
      hidden($('#loginQrMask'), true)
      refreshQr()
    }
  }

  function pseudoQr(seed) {
    let value = seed
    const cells = []
    const random = () => { value = (value * 1664525 + 1013904223) >>> 0; return value / 4294967296 }
    const finder = (x, y) => {
      for (let row = 0; row < 7; row += 1) for (let col = 0; col < 7; col += 1) {
        if (row === 0 || row === 6 || col === 0 || col === 6 || (row >= 2 && row <= 4 && col >= 2 && col <= 4)) cells.push(`M${x + col} ${y + row}h1v1h-1z`)
      }
    }
    finder(0, 0); finder(18, 0); finder(0, 18)
    for (let y = 0; y < 25; y += 1) for (let x = 0; x < 25; x += 1) {
      if ((x < 8 && y < 8) || (x > 16 && y < 8) || (x < 8 && y > 16)) continue
      if (random() > 0.53) cells.push(`M${x} ${y}h1v1h-1z`)
    }
    return cells.join('')
  }

  function refreshQr() {
    const path = pseudoQr(Date.now() & 0xffff)
    $('#loginQrPath').setAttribute('d', path)
    $('#enrollQrPath').setAttribute('d', pseudoQr(20261126))
    hidden($('#loginQrMask'), true)
    $('#loginStatus').innerHTML = '等待扫码 <span class="login-count">04:59</span>'
    clearInterval(qrTimer)
    let remaining = 299
    qrTimer = setInterval(() => {
      if (loginPanel !== 'qrcode') return
      remaining -= 1
      if (remaining <= 0) {
        clearInterval(qrTimer)
        hidden($('#loginQrMask'), true)
        $('#loginStatus').textContent = '二维码已过期，请刷新后重试'
        return
      }
      const count = $('.login-count')
      if (count) count.textContent = `${String(Math.floor(remaining / 60)).padStart(2, '0')}:${String(remaining % 60).padStart(2, '0')}`
    }, 1000)
  }

  function setAiProvider(provider) {
    activeProvider = ['online', 'ollama', 'llama'].includes(provider) ? provider : 'online'
    $$('[data-ai-provider-tab]').forEach((button) => {
      const active = button.dataset.aiProviderTab === activeProvider
      button.classList.toggle('is-active', active)
      button.setAttribute('aria-selected', String(active))
      button.tabIndex = active ? 0 : -1
    })
    $$('[data-ai-provider-panel]').forEach((panel) => hidden(panel, panel.dataset.aiProviderPanel !== activeProvider))
    const status = {
      online: ['OPENAI COMPATIBLE', 'ONLINE', '已安全保存', '42'],
      ollama: ['OLLAMA / LOCAL', 'ONLINE', '本机无需密钥', '18'],
      llama: ['LLAMA.CPP / LOCAL', 'OFFLINE', llamaSecretSaved ? '已安全保存' : '本机无需密钥', '—'],
    }[activeProvider]
    $('#aiProtocol').textContent = status[0]
    $('#aiConnectionState').textContent = status[1]
    $('#aiConnectionState').classList.toggle('is-offline', status[1] === 'OFFLINE')
    $('#aiSecretState').textContent = status[2]
    $('#aiLatency').textContent = status[3]
    hidden($('#aiLocalBoundary'), activeProvider === 'online')
    hidden($('#aiOnlineBoundary'), activeProvider !== 'online')
    const models = {
      online: ['forge-text-large', 'forge-text-fast'],
      ollama: ['qwen3:14b', 'llama3.2:latest'],
      llama: ['local-chat.gguf', 'local-reasoner.gguf'],
    }[activeProvider]
    $$('[data-ai-model-name]').forEach((element, index) => {
      element.textContent = models[index]
      const row = element.closest('.ai-model-row')
      $('.ui-switch', row)?.setAttribute('aria-label', `启用 ${models[index]}`)
    })
    $$('[data-model-default]').forEach((select) => {
      const previous = select.value
      select.innerHTML = models.map((model) => `<option value="${escapeHtml(model)}">${activeProvider === 'online' && select.dataset.modelDefault === 'profile' && model === 'forge-text-fast' ? 'forge-text-fast · 兼容模式' : escapeHtml(model)}</option>`).join('')
      select.value = models.includes(previous) ? previous : models[0]
      select.disabled = activeProvider === 'llama'
    })
    $('#aiRoutingNote').textContent = activeProvider === 'llama'
      ? '当前提供方未通过检测，暂不可设为默认；检测成功后再选择。'
      : '三个用途可指向同一模型；未通过检测的模型不能设为默认。'
  }

  function validateAiEndpoint() {
    const panel = $(`[data-ai-provider-panel="${activeProvider}"]`)
    const input = $('[data-ai-endpoint]', panel)
    const error = $('[data-ai-endpoint-error]', panel)
    if (!input || !error) return true
    const raw = input.value.trim()
    let valid = false
    try {
      const url = new URL(raw)
      valid = ['http:', 'https:'].includes(url.protocol) && Boolean(url.hostname) && !url.username && !url.password
      if (activeProvider !== 'online') valid = valid && url.hostname === '127.0.0.1'
    } catch { valid = false }
    input.setAttribute('aria-invalid', String(!valid))
    input.closest('.ui-control')?.classList.toggle('is-invalid', !valid)
    error.hidden = valid
    return valid
  }

  function saveAiProvider() {
    if (!validateAiEndpoint()) { showToast('请先修正模型服务地址'); return }
    const panel = $(`[data-ai-provider-panel="${activeProvider}"]`)
    const name = $('input[id$="Name"]', panel)?.value.trim()
    const keyInput = activeProvider === 'online' ? $('#aiOnlineKey') : activeProvider === 'llama' ? $('#aiLlamaKey') : null
    if (activeProvider === 'llama' && keyInput?.value.trim()) llamaSecretSaved = true
    if (keyInput?.value) keyInput.value = ''
    const state = activeProvider === 'online' ? '密钥状态已保留 · 提供方已保存' : activeProvider === 'ollama' ? '本机 Ollama 配置已保存' : '本机 llama.cpp 配置已保存'
    $('#aiSecretState').textContent = activeProvider === 'online' || (activeProvider === 'llama' && llamaSecretSaved) ? '已安全保存' : '本机无需密钥'
    showToast(name ? `${name} · ${state}` : state)
  }

  function testAiProvider() {
    if (!validateAiEndpoint()) { showToast('请先修正模型服务地址'); return }
    const button = $('#aiTestConnection')
    const original = button.innerHTML
    button.disabled = true
    button.innerHTML = '<svg class="icon"><use href="#i-refresh"/></svg>检测中…'
    $('#aiConnectionState').textContent = 'TESTING'
    setTimeout(() => {
      button.disabled = false
      button.innerHTML = original
      const online = activeProvider !== 'llama'
      $('#aiConnectionState').textContent = online ? 'ONLINE' : 'OFFLINE'
      $('#aiConnectionState').classList.toggle('is-offline', !online)
      $('#aiLatency').textContent = online ? (activeProvider === 'online' ? '42' : '18') : '—'
      showToast(online ? '连接成功 · 已发现可用模型' : '无法连接 llama.cpp · 请确认本机服务已启动')
    }, 650)
  }

  function setCharacterStep(step) {
    characterStep = step === 'profile' ? 'profile' : 'brief'
    $$('[data-character-step]').forEach((button) => {
      const active = button.dataset.characterStep === characterStep
      button.classList.toggle('is-active', active)
      button.setAttribute('aria-current', active ? 'step' : 'false')
    })
    hidden($('[data-panel="characterBrief"]'), characterStep !== 'brief')
    hidden($('[data-panel="characterProfile"]'), characterStep !== 'profile')
    $('#windowSession').textContent = characterStep === 'profile' ? '赤霄 · 角色档案' : '赤霄 · 角色设定'
    stageTitle.textContent = characterStep === 'profile' ? 'IP 角色档案' : 'IP 角色创作'
    stageCrumb.textContent = characterStep === 'profile' ? 'CREATE / IP CHARACTER / PROFILE' : 'CREATE / IP CHARACTER / BRIEF'
    if (characterStep === 'profile') renderCharacterProfile()
  }

  function setCharacterWorldview(value) {
    characterXianxia = value === 'xianxia'
    hidden($('#characterXianxiaFields'), !characterXianxia)
    $('#characterWorldview').value = characterXianxia ? 'xianxia' : 'near-future'
    $('#characterBriefHint').textContent = characterXianxia
      ? '修仙设定已展开：境界、修行体系与势力将进入本次生成。'
      : '近未来设定：修仙专属字段不会提交给模型。'
  }

  function renderCharacterProfile() {
    const root = $('#characterProfileFields')
    if (!root) return
    root.innerHTML = Object.entries(characterProfile).map(([field, value]) => {
      const labels = CHARACTER_FIELD_LABELS
      const long = ['personality', 'background', 'worldview', 'motivation', 'visualTraits'].includes(field)
      return `<div class="character-field${long ? ' is-wide' : ''}"><div class="character-field-label"><label for="character-${field}">${labels[field]}</label><button type="button" data-character-regenerate="${field}" aria-label="重写${labels[field]}"><svg class="icon"><use href="#i-refresh"/></svg>重写</button></div>${long
        ? `<textarea id="character-${field}" data-character-field="${field}" rows="3">${escapeHtml(value)}</textarea>`
        : `<input id="character-${field}" data-character-field="${field}" value="${escapeHtml(value)}">`}</div>`
    }).join('')
    root.querySelectorAll('[data-character-field]').forEach((input) => input.addEventListener('input', () => {
      characterProfile[input.dataset.characterField] = input.value
      characterSaved = false
      $('#characterSaveState').textContent = '有未保存修改'
    }))
  }

  function startCharacterGeneration() {
    const name = $('#characterNameHint').value.trim()
    const idea = $('#characterIdea').value.trim()
    if (!name || !idea) { showToast('请填写角色名字草案与核心设定'); return }
    characterProfile.name = name
    if (characterPrivacyAccepted) {
      characterSaved = true
      setCharacterStep('profile')
      showToast('Harness 已创建角色创作任务 · 文本技能完成')
      return
    }
    characterPrivacyAccepted = true
    showToast('已确认文本技能外发范围 · 再次点击生成以继续')
    $('#characterGenerate').innerHTML = '<svg class="icon"><use href="#i-sparkles"/></svg>确认并生成档案'
    $('#characterPrivacyInline').hidden = false
  }

  function renderCharacterState(view) {
    const base = VIEWS[view] || {}
    const briefView = view === 'characterBrief' || view === 'characterPrivacy'
    characterPrivacyAccepted = Boolean(base.characterPrivacy)
    characterSaved = true
    hidden($('#characterPrivacyInline'), !base.characterPrivacy)
    const partial = Boolean(base.characterPartial)
    hidden($('#characterPartialBanner'), !partial)
    hidden($('#characterTurnaroundSuccess'), partial)
    hidden($('#characterTurnaroundFailure'), !partial)
    const retry = $('#characterRetryFailed')
    if (retry) retry.hidden = !partial
    const continueButton = $('#characterContinueArchive')
    if (continueButton) continueButton.hidden = partial
    $('#characterSaveState').textContent = '已保存 · 当前账号'
    setCharacterStep(briefView ? 'brief' : 'profile')
    if (briefView) {
      setCharacterWorldview(characterXianxia ? 'xianxia' : 'near-future')
      $('#characterPrivacyInline').hidden = !base.characterPrivacy
      $('#characterGenerate').innerHTML = `<svg class="icon"><use href="#i-sparkles"/></svg>${characterPrivacyAccepted ? '确认并生成档案' : '生成角色档案'}`
    }
  }

  function selectSkill(id) {
    const detail = SKILL_DETAILS[id]
    if (!detail) return
    activeSkill = id
    $$('[data-skill-select]').forEach((button) => {
      const selected = button.dataset.skillSelect === id
      button.closest('.skills-item').classList.toggle('is-active', selected)
      button.setAttribute('aria-pressed', String(selected))
    })
    $$('[data-skill-detail]').forEach((panel) => hidden(panel, panel.dataset.skillDetail !== id))
    $('#skillDetailTitle').textContent = detail.title
    $('#skillDetailKind').textContent = detail.kind
    $('#skillDetailBoundary').textContent = detail.boundary
    $('#skillDetailIcon').setAttribute('href', detail.icon)
    $('#skillDetailDescription').textContent = detail.description
    $('#skillDetailSwitch').setAttribute('aria-label', `启用${detail.title}`)
    $('#skillDetailTest').textContent = id === 'text' ? '测试文本模型' : '测试技能'
  }

  function setSettingsSection(name) {
    const next = SETTINGS_LABELS[name] ? name : 'profile'
    $$('[data-settings-nav]').forEach((button) => {
      const active = button.dataset.settingsNav === next
      button.classList.toggle('is-active', active)
      button.setAttribute('aria-current', active ? 'page' : 'false')
    })
    $$('[data-settings-panel]').forEach((panel) => hidden(panel, panel.dataset.settingsPanel !== next))
    $('.settings-inner').classList.toggle('is-skills', next === 'skills')
    $('.settings-inner').classList.toggle('is-models', next === 'models')
    if (next === 'models') setAiProvider(activeProvider)
    if (next === 'skills') selectSkill(activeSkill)
    $('#windowSession').textContent = SETTINGS_LABELS[next]
    settingsContent.scrollTop = 0
    if (next === 'connection' && VIEWS[currentView]?.managed) setEngineMode('managed')
  }

  function renderSettings(section = 'profile') {
    document.body.dataset.view = 'settings'
    hidden(bootScreen, true)
    hidden(signinScreen, true)
    hidden(settingsScreen, false)
    hidden(workspaceMain, true)
    hidden($('#safeModeBanner'), true)
    $('#windowCrumb').textContent = '设置'
    $('#windowAccount').textContent = 'jsongkey'
    $('#windowAvatar').textContent = 'J'
    setEngineStatus('LOCAL ENGINE')
    setActiveSession(null)
    setSettingsSection(section)
  }

  function setEngineMode(mode) {
    engineMode = mode === 'managed' ? 'managed' : 'attach'
    $$('[data-engine-mode]').forEach((button) => {
      const active = button.dataset.engineMode === engineMode
      button.classList.toggle('is-active', active)
      button.setAttribute('aria-pressed', String(active))
    })
    hidden($('#attachEngineSettings'), engineMode !== 'attach')
    hidden($('#managedEngineSettings'), engineMode !== 'managed')
    if (engineMode === 'managed') {
      $('#settingsEngineEndpoint').textContent = 'http://127.0.0.1:18188'
      $('#settingsEngineState').textContent = 'STOPPED'
      $('#settingsLatency').textContent = '—'
    } else {
      $('#settingsEngineEndpoint').textContent = $('#settingsEndpoint').value || DEFAULT_ENDPOINT
      $('#settingsEngineState').textContent = 'ONLINE'
      $('#settingsLatency').textContent = '24'
    }
  }

  function normalizeEndpoint(value) {
    const raw = String(value || '').trim() || DEFAULT_ENDPOINT
    try {
      const url = new URL(raw)
      if (!['http:', 'https:'].includes(url.protocol) || !url.hostname) return null
      return url.origin + (url.pathname === '/' ? '' : url.pathname.replace(/\/$/, ''))
    } catch { return null }
  }

  function saveEndpoint() {
    const endpoint = normalizeEndpoint($('#settingsEndpoint').value)
    const error = $('#settingsEndpointError')
    if (!endpoint) {
      error.hidden = false
      $('#settingsEndpoint').setAttribute('aria-invalid', 'true')
      $('#settingsEndpoint').closest('.settings-input-shell').classList.add('is-invalid')
      return
    }
    error.hidden = true
    $('#settingsEndpoint').setAttribute('aria-invalid', 'false')
    $('#settingsEndpoint').closest('.settings-input-shell').classList.remove('is-invalid')
    $('#settingsEndpoint').value = endpoint
    $('#settingsEngineState').textContent = 'DETECTING'
    showToast('正在检测 ComfyUI 链路…')
    setTimeout(() => {
      $('#settingsEngineState').textContent = 'ONLINE'
      $('#settingsEngineEndpoint').textContent = endpoint
      $('#settingsLatency').textContent = '21'
      showToast('链路正常 · 本地 ComfyUI 已就绪')
    }, 650)
  }

  function hideOverlays() {
    overlayBase = null
    hidden(overlayLayer, true)
    overlays.forEach((overlay) => hidden(overlay, true))
  }

  function openOverlay(id) {
    hidden(overlayLayer, false)
    overlays.forEach((overlay) => hidden(overlay, overlay.id !== id))
    const modal = document.getElementById(id)
    const panel = $('.ui-modal__panel', modal)
    if (panel) {
      panel.tabIndex = -1
      setTimeout(() => panel.focus({ preventScroll: true }), 30)
    }
  }

  function closeOverlay(restore = true) {
    const base = overlayBase
    hideOverlays()
    if (restore && base) applyView(base)
  }

  function hideMenu() {
    if (menuTrigger) menuTrigger.setAttribute('aria-expanded', 'false')
    menuTrigger = null
    menuKind = null
    hidden(sessionMenu, true)
    hidden(workspaceMenu, true)
  }

  function openMenu(kind, trigger) {
    const menu = kind === 'workspace' ? workspaceMenu : sessionMenu
    const wasOpen = menuKind === kind && menuTrigger === trigger
    hideMenu()
    if (wasOpen) return
    menuKind = kind
    menuTrigger = trigger
    trigger.setAttribute('aria-expanded', 'true')
    hidden(menu, false)
    const railRect = $('.rail').getBoundingClientRect()
    const rowRect = (trigger.closest('.ws-session-row, .ws-node') || trigger).getBoundingClientRect()
    const menuRect = menu.getBoundingClientRect()
    menu.style.left = `${Math.max(8, Math.min(railRect.right - menuRect.width - 10, innerWidth - menuRect.width - 8))}px`
    menu.style.top = `${Math.max(8, Math.min(rowRect.bottom + 4, innerHeight - menuRect.height - 8))}px`
    $('button', menu)?.focus({ preventScroll: true })
  }

  function renderLightbox() {
    const item = lightboxGallery[lightboxIndex]
    $('#lightboxImage').src = item.src
    $('#lightboxImage').alt = item.alt
    $('#lightboxCaption').textContent = item.caption
    $('#lightboxCounter').textContent = `${String(lightboxIndex + 1).padStart(2, '0')} / ${String(lightboxGallery.length).padStart(2, '0')}`
  }

  function openLightbox(index = 0, gallery = 'result', trigger = null) {
    lightboxTrigger = trigger
    lightboxGallery = GALLERIES[gallery] || GALLERIES.result
    lightboxIndex = Math.max(0, Math.min(lightboxGallery.length - 1, index))
    renderLightbox()
    hidden(lightbox, false)
    lightbox.setAttribute('aria-hidden', 'false')
    requestAnimationFrame(() => lightbox.classList.add('is-open'))
    $('.lightbox-close').focus({ preventScroll: true })
  }

  function closeLightbox() {
    lightbox.classList.remove('is-open')
    lightbox.setAttribute('aria-hidden', 'true')
    hidden(lightbox, true)
    if (currentView === 'lightbox') applyView('result')
    else if (lightboxTrigger?.isConnected) lightboxTrigger.focus({ preventScroll: true })
  }

  function applyView(view, options = {}) {
    if (!VIEWS[view]) return
    hideMenu()
    hideOverlays()
    lightbox.classList.remove('is-open')
    lightbox.setAttribute('aria-hidden', 'true')
    hidden(lightbox, true)
    closeSettingsLanguage()
    setAccountMenu(false)
    currentView = view
    document.body.dataset.view = view
    setPreview(view)
    const config = VIEWS[view]
    if (config.base || config.panel) renderBase(config.base || config.panel)
    if (config.panelMode) renderCharacterState(view)
    if (config.boot) renderBoot()
    if (config.settings) renderSettings(config.section)
    if (config.signin) renderSignin(config.login)
    if (config.workspaceMenu) {
      const trigger = $('[data-workspace="crimson"] [data-open-workspace-menu]')
      setTimeout(() => openMenu('workspace', trigger), 20)
    }
    if (config.overlay) {
      overlayBase = config.base || 'archive'
      openOverlay(config.overlay)
    }
    if (config.lightbox) openLightbox(0, 'result')
    if (config.safeMode) hidden($('#safeModeBanner'), false)
    if (config.advanced) setAdvanced(true)
    if (!options.preserveScroll) window.scrollTo({ top: 0, behavior: 'instant' })
  }

  function filterSessions() {
    const query = sessionSearch.value.trim().toLowerCase()
    const showArchived = $('#archivedToggle').getAttribute('aria-pressed') === 'true'
    let matches = 0
    $$('.ws-node').forEach((node) => {
      const archivedHidden = node.classList.contains('is-archived') && !showArchived
      let nodeMatches = false
      $$('.ws-session-row', node).forEach((row) => {
        const text = `${row.textContent} ${SESSION_META[row.dataset.session]?.join(' ') || ''}`.toLowerCase()
        const match = !query || text.includes(query)
        hidden(row, !match)
        if (match) nodeMatches = true
      })
      if (nodeMatches && !archivedHidden) matches += 1
      hidden(node, archivedHidden || (Boolean(query) && !nodeMatches))
      if (query && nodeMatches && !archivedHidden) setWorkspaceOpen(node, true)
    })
    hidden(railEmpty, matches > 0)
  }

  function openSettingsFrom(trigger) {
    settingsReturnView = currentView === 'boot' ? 'archive' : currentView
    const section = trigger?.dataset.settingsSection || 'profile'
    applyView(section === 'connection' ? 'managed' : section)
  }

  function closeSettingsLanguage() {
    hidden($('#settingsLanguageDropdown'), true)
    $('#settingsLanguageTrigger')?.setAttribute('aria-expanded', 'false')
  }

  appWindow.addEventListener('keydown', (event) => {
    const trigger = event.target.closest('[data-open-lightbox]')
    if (!trigger || !['Enter', ' '].includes(event.key)) return
    event.preventDefault()
    trigger.click()
  })

  appWindow.addEventListener('click', (event) => {
    const target = event.target.closest('button, [data-open-lightbox], [data-close-lightbox], [data-settings-back]')
    if (!target) return

    const viewTarget = target.closest('[data-view-target]')
    if (viewTarget) {
      const view = viewTarget.dataset.viewTarget
      if (viewTarget.dataset.settingsSection) {
        settingsReturnView = ['welcome', 'archive', 'result', 'error', 'running'].includes(currentView) ? currentView : 'archive'
        applyView(viewTarget.dataset.settingsSection === 'connection' ? 'managed' : view)
      } else applyView(view)
      return
    }
    if (target.matches('[data-open-lightbox]')) { openLightbox(Number(target.dataset.openLightbox), currentBase === 'archive' || currentView.startsWith('character') ? 'archive' : 'result', target); return }
    if (target.matches('[data-close-lightbox]')) { closeLightbox(); return }
    if (target.matches('[data-close-overlay]')) { closeOverlay(); return }
    if (target.matches('[data-settings-back]')) { applyView(settingsReturnView); return }
    if (target.matches('[data-settings-copy-email]')) { showToast('邮箱已复制'); return }
    if (target.matches('[data-settings-probe], [data-settings-save]')) { saveEndpoint(); return }
    if (target.matches('[data-settings-reset]')) { $('#settingsEndpoint').value = ''; saveEndpoint(); return }
    if (target.matches('[data-settings-theme]')) { applyTheme(target.dataset.settingsTheme); return }
    if (target.matches('[data-engine-mode]')) { setEngineMode(target.dataset.engineMode); return }
    if (target.matches('[data-ai-provider-tab]')) { setAiProvider(target.dataset.aiProviderTab); return }
    if (target.matches('[data-ai-validate]')) { showToast(validateAiEndpoint() ? '地址格式有效 · 尚未发送网络请求' : '地址不符合提供方规则'); return }
    if (target.matches('#aiTestConnection')) { testAiProvider(); return }
    if (target.matches('[data-ai-save]')) { saveAiProvider(); return }
    if (target.matches('[data-skill-select]')) { selectSkill(target.dataset.skillSelect); return }
    if (target.matches('#skillDetailSave')) { showToast(`${SKILL_DETAILS[activeSkill].title}设置已保存`); return }
    if (target.matches('#skillDetailTest')) { showToast(activeSkill === 'text' ? '文本模型协议检测通过 · 未执行生成' : 'ComfyUI 工作流检测通过 · 未执行生成'); return }
    if (target.matches('[data-character-step]')) { setCharacterStep(target.dataset.characterStep); return }
    if (target.matches('#characterGenerate')) { startCharacterGeneration(); return }
    if (target.matches('#characterSave')) { characterSaved = true; $('#characterSaveState').textContent = '已保存 · 当前账号'; showToast('角色档案已保存'); return }
    if (target.matches('[data-character-regenerate]')) { showToast(`Harness 文本技能已请求重写「${CHARACTER_FIELD_LABELS[target.dataset.characterRegenerate]}」· 其他字段保持不变`); return }
    if (target.matches('#characterRetryFailed')) { applyView('characterProfile'); showToast('Harness 已创建仅针对三视图的技能子任务'); return }
    if (target.matches('#characterContinueArchive')) { applyView('characterPartial'); showToast('Harness 三视图子任务失败 · 已保留文本与成功图片'); return }
    if (target.matches('[data-settings-switch], .ui-switch, .login-switch')) { target.classList.toggle('is-on'); target.setAttribute('aria-checked', String(target.classList.contains('is-on'))); return }
    if (target.matches('[data-toggle-workspace]')) { setWorkspaceOpen(target.closest('.ws-node'), !target.closest('.ws-node').classList.contains('is-open')); return }
    if (target.matches('[data-open-workspace-menu]')) { openMenu('workspace', target); return }
    if (target.matches('[data-open-session-menu]')) { openMenu('session', target); return }
    if (target.matches('.ws-session')) { applyView(SESSION_VIEWS[target.closest('.ws-session-row').dataset.session] || 'result'); return }
    if (target.matches('[data-account-placeholder]')) { showToast(target.dataset.accountPlaceholder); setAccountMenu(false); return }
    if (target.matches('#accountButton')) { event.stopPropagation(); setAccountMenu(accountMenu.hidden); return }
    if (target.matches('[data-login-password]')) { setLoginPanel('password'); return }
    if (target.matches('#loginModeTag')) { setLoginPanel(loginPanel === 'qrcode' ? 'password' : 'qrcode'); return }
    if (target.matches('[data-login-refresh]')) { refreshQr(); showToast('已刷新登录二维码'); return }
    if (target.matches('#passwordToggle')) {
      const input = $('#signinPassword')
      input.type = input.type === 'password' ? 'text' : 'password'
      target.setAttribute('aria-label', input.type === 'password' ? '显示密码' : '隐藏密码')
      $('use', target).setAttribute('href', input.type === 'password' ? '#i-eye' : '#i-eye-off')
      return
    }
    if (target.matches('[data-legal]')) { overlayBase = currentView; openOverlay('legalModal'); $('#legalTitle').textContent = target.dataset.legal === 'user' ? '用户协议' : '服务协议'; return }
    if (target.matches('[data-remove-attach]')) { hidden($('#attachRow'), true); return }
    if (target.matches('[data-close-negative]')) { hidden($('#negativeRow'), true); $('#negativeToggle').classList.remove('is-on'); return }
    if (target.matches('#negativeToggle')) { hidden($('#negativeRow'), $('#negativeRow').hidden); target.classList.toggle('is-on', !$('#negativeRow').hidden); return }
    if (target.matches('#attachButton')) { hidden($('#attachRow'), false); return }
    if (target.matches('#advancedToggle')) { setAdvanced(advancedPanel.hidden); return }
    if (target.matches('#modeButton')) {
      const keys = Object.keys(MODES)
      setMode(keys[(keys.indexOf(currentMode) + 1) % keys.length])
      setRatio(MODES[currentMode][1]); setCount(MODES[currentMode][2])
      return
    }
    if (target.closest('#countControl')) { setCount(currentCount + (target.getAttribute('aria-label') === '减少生成张数' ? -1 : 1)); return }
    if (target.closest('#ratioControl')) { setRatio(RATIOS[(RATIOS.indexOf(currentRatio) + 1) % RATIOS.length]); return }
    if (target.matches('#stopButton')) { setRunning(false); applyView('error'); showToast('已停止当前任务'); return }
    if (target.matches('#sendButton')) { setRunning(true); showToast('任务已提交 · 静态原型展示运行态'); return }
    if (target.matches('.stage-prompt-head')) {
      const article = target.closest('.stage-prompt')
      const open = target.getAttribute('aria-expanded') !== 'true'
      target.setAttribute('aria-expanded', String(open))
      hidden($('.stage-prompt-body', article), !open)
      return
    }
    if (target.dataset.toast) showToast(target.dataset.toast)
  })

  $$('.state-btn').forEach((button) => button.addEventListener('click', () => applyView(button.dataset.viewTarget)))
  $$('[data-theme-target]').forEach((button) => button.addEventListener('click', () => applyTheme(button.dataset.themeTarget)))
  $$('[data-ai-provider-tab]').forEach((button) => button.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const tabs = $$('[data-ai-provider-tab]')
    const index = tabs.indexOf(button)
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length
    setAiProvider(tabs[next].dataset.aiProviderTab)
    tabs[next].focus()
  }))
  $$('[data-settings-language]').forEach((button) => button.addEventListener('click', () => {
    applyLanguage(button.dataset.settingsLanguage)
    closeSettingsLanguage()
  }))
  $$('[data-settings-font-size]').forEach((input) => input.addEventListener('change', () => applyFontSize(input.value)))
  $$('[data-settings-nav]').forEach((button) => button.addEventListener('click', () => setSettingsSection(button.dataset.settingsNav)))
  $('#characterWorldview')?.addEventListener('change', (event) => setCharacterWorldview(event.target.value))
  $$('[data-model-default]').forEach((select) => select.addEventListener('change', () => showToast(`默认模型已切换为 ${select.value}`)))
  $$('[data-account-theme]').forEach((button) => button.addEventListener('click', () => applyTheme(button.dataset.accountTheme)))

  $('#settingsLanguageTrigger')?.addEventListener('click', () => {
    const dropdown = $('#settingsLanguageDropdown')
    dropdown.hidden = !dropdown.hidden
    $('#settingsLanguageTrigger').setAttribute('aria-expanded', String(!dropdown.hidden))
  })
  settingsSearch?.addEventListener('input', () => {
    const query = settingsSearch.value.trim().toLowerCase()
    let visible = false
    $$('.settings-group').forEach((group) => {
      let groupVisible = false
      $$('.settings-nav-item', group).forEach((item) => {
        const match = !query || `${item.textContent} ${item.dataset.settingsKeywords || ''}`.toLowerCase().includes(query)
        hidden(item, !match)
        groupVisible ||= match
      })
      hidden(group, !groupVisible)
      visible ||= groupVisible
    })
    hidden(settingsSearchEmpty, visible)
  })
  sessionSearch?.addEventListener('input', filterSessions)
  $('#archivedToggle')?.addEventListener('click', (event) => {
    const button = event.currentTarget
    const open = button.getAttribute('aria-pressed') !== 'true'
    button.setAttribute('aria-pressed', String(open))
    button.classList.toggle('is-on', open)
    filterSessions()
  })
  $('#accountButton')?.addEventListener('click', (event) => { event.stopPropagation(); setAccountMenu(accountMenu.hidden) })
  document.addEventListener('click', (event) => {
    if (!accountMenu?.hidden && !accountMenu.contains(event.target) && !accountButton?.contains(event.target)) setAccountMenu(false)
    if (!menuTrigger?.contains(event.target) && !event.target.closest('.ws-session-menu, .ws-workspace-menu')) hideMenu()
    if (!event.target.closest('.settings-language-select')) closeSettingsLanguage()
  })

  sessionMenu?.addEventListener('click', (event) => {
    const item = event.target.closest('button')
    if (!item) return
    if (item.dataset.viewTarget) applyView(item.dataset.viewTarget)
    else { showToast(item.dataset.toast || '会话操作已更新'); hideMenu() }
  })

  $$('[data-lightbox-step]').forEach((button) => button.addEventListener('click', () => {
    lightboxIndex = (lightboxIndex + Number(button.dataset.lightboxStep) + lightboxGallery.length) % lightboxGallery.length
    renderLightbox()
  }))
  $('.ui-modal__backdrop')?.addEventListener('click', () => closeOverlay())

  const resize = $('.rail-resize')
  let resizing = false
  resize?.addEventListener('pointerdown', (event) => {
    resizing = true
    resize.setPointerCapture(event.pointerId)
    document.body.classList.add('rail-resizing')
  })
  resize?.addEventListener('pointermove', (event) => {
    if (!resizing) return
    const bounds = $('.console-frame').getBoundingClientRect()
    railWidth = Math.max(232, Math.min(460, event.clientX - bounds.left))
    $('.console-frame').style.setProperty('--rail-w', `${railWidth}px`)
    resize.setAttribute('aria-valuenow', String(Math.round(railWidth)))
  })
  const endResize = () => { resizing = false; document.body.classList.remove('rail-resizing') }
  resize?.addEventListener('pointerup', endResize)
  resize?.addEventListener('pointercancel', endResize)
  resize?.addEventListener('dblclick', () => { railWidth = 292; $('.console-frame').style.setProperty('--rail-w', '292px'); resize.setAttribute('aria-valuenow', '292') })
  resize?.addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(event.key)) return
    event.preventDefault()
    railWidth = Math.max(232, Math.min(460, railWidth + (event.key === 'ArrowRight' ? 8 : -8)))
    $('.console-frame').style.setProperty('--rail-w', `${railWidth}px`)
    resize.setAttribute('aria-valuenow', String(railWidth))
  })

  document.addEventListener('keydown', (event) => {
    const typing = /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '')
    if (event.key === 'Escape') {
      if (!lightbox.hidden) { closeLightbox(); return }
      if (!overlayLayer.hidden) { closeOverlay(); return }
      if (!accountMenu?.hidden) { setAccountMenu(false); return }
      if (menuTrigger || !sessionMenu.hidden || !workspaceMenu.hidden) { const stateMenu = currentView === 'menu'; hideMenu(); if (stateMenu) applyView('archive'); return }
      closeSettingsLanguage()
      if (!settingsScreen.hidden) { applyView(settingsReturnView); return }
    }
    if (!lightbox.hidden && ['ArrowLeft', 'ArrowRight'].includes(event.key)) {
      event.preventDefault()
      lightboxIndex = (lightboxIndex + (event.key === 'ArrowRight' ? 1 : -1) + lightboxGallery.length) % lightboxGallery.length
      renderLightbox()
      return
    }
    if (typing || !overlayLayer.hidden || !lightbox.hidden) return
    if (event.key === '/') { event.preventDefault(); if (!workspaceMain.hidden) sessionSearch.focus() }
    if (event.key.toLowerCase() === 'n' && !workspaceMain.hidden) { event.preventDefault(); applyView('welcome') }
    if ((event.ctrlKey || event.metaKey) && event.key === ',') { event.preventDefault(); settingsReturnView = currentView; applyView('settings') }
  })

  const sessionMenuElement = $('#sessionMenu')
  sessionMenuElement.innerHTML = `<button type="button" class="ws-session-menu-item" role="menuitem" data-toast="会话同步完成"><svg class="icon"><use href="#i-refresh"/></svg>同步会话</button><button type="button" class="ws-session-menu-item" role="menuitem" data-view-target="upload"><svg class="icon"><use href="#i-upload"/></svg>上传档案</button><button type="button" class="ws-session-menu-item danger" role="menuitem" data-view-target="delete"><svg class="icon"><use href="#i-trash"/></svg>删除会话</button>`
  if (!workspaceMenu) {
    const menu = document.createElement('div')
    menu.id = 'workspaceMenu'
    menu.className = 'proto-session-menu sf-site sf-portal ws-workspace-menu'
    menu.setAttribute('role', 'menu')
    menu.setAttribute('aria-label', '工作区操作')
    menu.hidden = true
    menu.innerHTML = `<button type="button" class="ws-session-menu-item" role="menuitem" data-action="restore"><svg class="icon"><use href="#i-archive"/></svg>恢复工作区</button><button type="button" class="ws-session-menu-item" role="menuitem" data-action="pin" data-toast="工作区已置顶"><svg class="icon"><use href="#i-pin"/></svg>置顶工作区</button><div class="ws-menu-divider"></div><button type="button" class="ws-session-menu-item" role="menuitem" data-action="edit"><svg class="icon"><use href="#i-pencil"/></svg>编辑工作区</button><button type="button" class="ws-session-menu-item danger" role="menuitem" data-action="archive" data-toast="工作区已封存"><svg class="icon"><use href="#i-archive"/></svg>封存工作区</button>`
    workspaceMain.append(menu)
    workspaceMenu = menu
  }
  workspaceMenu?.addEventListener('click', (event) => {
    const item = event.target.closest('button')
    if (!item) return
    if (item.dataset.action === 'edit') applyView('workspaceEdit')
    else { showToast(item.dataset.toast || '工作区操作已更新'); hideMenu() }
  })

  applyTheme('ironcore')
  applyView(new URLSearchParams(location.search).get('view') || 'boot')
})()
