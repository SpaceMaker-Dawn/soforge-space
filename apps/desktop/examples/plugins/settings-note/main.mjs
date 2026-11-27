export async function activate(api) {
  const h = api.react.createElement

  api.settingsSection({
    id: 'note',
    title: 'Settings Note',
    render: () =>
      h(
        'div',
        { className: 'settings-card' },
        h('p', null, '这是由 settings-note 扩展注册的只读说明分区。'),
      ),
  })
}