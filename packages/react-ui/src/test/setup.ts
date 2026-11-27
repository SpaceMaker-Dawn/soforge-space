import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(() => {
  if (typeof document !== 'undefined') {
    cleanup();
    document.documentElement.removeAttribute('data-theme-style');
    document.documentElement.removeAttribute('data-theme-mode');
    document.documentElement.removeAttribute('data-ui-theme');
    document.documentElement.removeAttribute('color-scheme');
  }
  if (typeof localStorage !== 'undefined') localStorage.clear();
});
