import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ThemeProvider, useTheme } from './theme.js';

function Harness() {
  const { theme, setTheme, mode, setMode } = useTheme();
  const [count, setCount] = useState(0);

  return (
    <div>
      <span data-testid="theme">{theme}:{mode}</span>
      <span data-testid="count">{count}</span>
      <button onClick={() => setCount((value) => value + 1)}>increment</button>
      <button onClick={() => setTheme(theme === 'ironcore' ? 'nexus' : 'ironcore')}>theme</button>
      <button onClick={() => setMode(mode === 'dark' ? 'light' : 'dark')}>mode</button>
      <button onClick={() => { setTheme('daylight'); setMode('dark'); }}>daylight</button>
    </div>
  );
}

describe('ThemeProvider', () => {
  it('switches root attributes without remounting children', () => {
    render(<ThemeProvider defaultTheme="ironcore"><Harness /></ThemeProvider>);
    fireEvent.click(screen.getByText('increment'));
    fireEvent.click(screen.getByText('theme'));
    fireEvent.click(screen.getByText('mode'));

    expect(screen.getByTestId('theme')).toHaveTextContent('nexus:light');
    expect(screen.getByTestId('count')).toHaveTextContent('1');
    expect(document.documentElement).toHaveAttribute('data-theme-style', 'nexus');
    expect(document.documentElement).toHaveAttribute('data-theme-mode', 'light');
    expect(document.documentElement).toHaveAttribute('color-scheme', 'light');
  });

  it('restores pre-existing root attributes on unmount', () => {
    document.documentElement.setAttribute('data-theme-style', 'daylight');
    document.documentElement.setAttribute('data-ui-theme', 'existing');
    document.documentElement.setAttribute('color-scheme', 'light');
    const view = render(<ThemeProvider defaultTheme="ironcore"><div /></ThemeProvider>);

    expect(document.documentElement).toHaveAttribute('data-theme-style', 'ironcore');
    view.unmount();
    expect(document.documentElement).toHaveAttribute('data-theme-style', 'daylight');
    expect(document.documentElement).toHaveAttribute('data-ui-theme', 'existing');
    expect(document.documentElement).toHaveAttribute('color-scheme', 'light');
  });

  it('falls back to light mode for daylight', () => {
    render(<ThemeProvider defaultTheme="ironcore"><Harness /></ThemeProvider>);
    fireEvent.click(screen.getByText('daylight'));

    expect(screen.getByTestId('theme')).toHaveTextContent('daylight:light');
    expect(document.documentElement).toHaveAttribute('data-theme-mode', 'light');
    expect(document.documentElement).toHaveAttribute('color-scheme', 'light');
    expect(localStorage.getItem('spaceforge-react-ui-theme-mode')).toBe('light');
  });

  it('reads a persisted theme before rendering the application', () => {
    localStorage.setItem('spaceforge-react-ui-theme', 'daylight');
    render(<ThemeProvider><Harness /></ThemeProvider>);
    expect(screen.getByTestId('theme')).toHaveTextContent('daylight:light');
  });
});
