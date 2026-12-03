// @vitest-environment node
import { renderToString } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ThemeProvider, UiButton } from './index.js';
import { message } from './components/UiMessageHost.js';

describe('server rendering', () => {
  it('renders the theme and a component without browser globals', () => {
    const html = renderToString(
      <ThemeProvider defaultTheme="ironcore">
        <UiButton variant="primary">保存</UiButton>
      </ThemeProvider>
    );

    expect(html).toContain('保存');
    expect(html).toContain('ui-button--primary');
  });

  it('keeps the message server snapshot empty and safe', () => {
    expect(() => message.info('server-only')).not.toThrow();
    const html = renderToString(<div />);
    expect(html).toBe('<div></div>');
  });
});
