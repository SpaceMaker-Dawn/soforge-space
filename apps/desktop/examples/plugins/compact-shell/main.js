export async function activate(api) {
  const h = api.react.createElement

  api.style.add(`
    .ext-compact-shell { display: flex; flex-direction: column; height: 100%; min-height: 0; }
    .ext-compact-title { flex: 0 0 auto; }
    .ext-compact-main { flex: 1 1 auto; display: grid; grid-template-columns: 220px minmax(0, 1fr); min-height: 0; }
    .ext-compact-sidebar { min-height: 0; overflow: auto; border-right: 1px solid var(--line-1); }
    .ext-compact-stage { display: flex; flex-direction: column; min-height: 0; }
    .ext-compact-thread { flex: 1 1 auto; min-height: 0; overflow: auto; }
    .ext-compact-settings { flex: 0 0 auto; }
  `)

  function CompactShell(props) {
    return h('div', { className: 'ext-compact-shell' }, [
      h('div', { className: 'ext-compact-title', key: 'title' }, props.renderRegion('titlebar')),
      h('div', { className: 'ext-compact-main', key: 'main' }, [
        h(
          'aside',
          { className: 'ext-compact-sidebar', 'aria-label': 'Sidebar', key: 'sidebar' },
          props.renderRegion('sidebar'),
        ),
        h('main', { className: 'ext-compact-stage', key: 'stage' }, [
          props.renderRegion('stageHeader'),
          h('div', { className: 'ext-compact-thread', key: 'thread' }, [
            props.renderRegion('thread'),
            props.renderSlot('workspace.generation.actions'),
          ]),
          props.renderRegion('composer'),
        ]),
      ]),
      h('div', { className: 'ext-compact-settings', key: 'settings' }, [
        props.renderRegion('settingsNav'),
        props.view === 'settings' ? props.renderRegion('settingsContent') : null,
      ]),
      h(
        'div',
        { className: 'ext-compact-overlay', key: 'overlay' },
        props.renderRegion('overlay'),
      ),
    ])
  }

  api.shell({
    id: 'compact',
    name: 'Compact Shell',
    regions: ['titlebar', 'sidebar', 'stageHeader', 'thread', 'composer', 'overlay', 'settingsNav', 'settingsContent'],
    component: CompactShell,
  })
}