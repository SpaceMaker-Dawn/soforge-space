export async function activate(api) {
  const h = api.react.createElement

  api.slot({
    slot: 'workspace.composer.toolbar',
    id: 'stamp',
    order: 20,
    render: (ctx) =>
      h(
        'button',
        {
          type: 'button',
          className: 'ws-icon-btn',
          disabled: ctx.disabled,
          'aria-label': 'Composer Stamp',
          onClick: () => api.notify.toast('Composer Stamp'),
        },
        'STAMP',
      ),
  })

  api.settingsSection({
    id: 'about',
    title: 'Composer Stamp',
    render: () => h('p', null, '示例扩展：在输入区显示一个按钮。'),
  })
}