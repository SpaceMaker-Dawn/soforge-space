import { createRoot } from 'react-dom/client'
import { ThemeProvider } from '@spaceforge/react-ui'
import { setMediaBase } from '@core/api/media'
import { App } from './App'
import { applyDesktopLocale, readDesktopLocale } from './i18n'
import { initFontSize } from './services/font-size'
import { initUiFontSize } from './services/ui-scale'
import { initApi } from './services/auth'
import { initTheme, themeModeOf, useThemeStyle } from './services/theme'
import { pluginService } from './runtime'
import './styles/theme.css'
import './styles/website.css'
import './styles/ui-kit.css'
import './styles/workspace.css'
import './styles/desktop.css'
import '@spaceforge/react-ui/styles.css'

initTheme()
applyDesktopLocale(readDesktopLocale())
initUiFontSize()
initFontSize()
initApi()
// 统一配置媒体基址（preload 注入；空串=同源，dev 走 Vite 代理分流）
setMediaBase(window.sfConfig?.backend.mediaBase ?? '')
void pluginService.init()

function DesktopRoot() {
  const style = useThemeStyle()
  return (
    <ThemeProvider theme={style} mode={themeModeOf(style)} storageKey="sf-desktop-theme">
      <App />
    </ThemeProvider>
  )
}

const container = document.getElementById('app')
if (!container) throw new Error('缺少 #app 挂载节点')
createRoot(container).render(<DesktopRoot />)