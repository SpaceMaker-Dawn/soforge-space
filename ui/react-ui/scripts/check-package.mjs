import { execSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const output = execSync('npm pack --dry-run --json', {
  cwd: root,
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'pipe']
});
const [packed] = JSON.parse(output);
const files = new Set(packed.files.map((file) => file.path));

for (const target of [
  'dist/index.js',
  'dist/index.d.ts',
  'dist/styles.css',
  'dist/tokens.css',
  'package.json'
]) {
  if (!files.has(target)) throw new Error(`npm package is missing ${target}`);
}

for (const [subpath, target] of Object.entries(manifest.exports)) {
  if (subpath === './package.json') continue;
  const exportTarget = typeof target === 'string' ? target : target.import ?? target.default;
  const relativeTarget = exportTarget.replace(/^\.\//, '');
  if (!files.has(relativeTarget)) {
    throw new Error(`export ${subpath} points outside the npm package: ${exportTarget}`);
  }
}

for (const file of files) {
  if (
    file.startsWith('src/') ||
    file.startsWith('playground/') ||
    file.startsWith('node_modules/') ||
    file.endsWith('.test.tsx') ||
    file.endsWith('.test.ts')
  ) {
    throw new Error(`npm package contains development-only file ${file}`);
  }
}

for (const target of Object.values(manifest.exports)) {
  const exportTarget = typeof target === 'string' ? target : target.import ?? target.default;
  if (!existsSync(resolve(root, exportTarget))) {
    throw new Error(`export target does not exist: ${exportTarget}`);
  }
}

const module = await import(pathToFileURL(resolve(root, 'dist/index.js')).href);
const runtimeExports = [
  'ThemeProvider',
  'useTheme',
  'UiButton',
  'UiField',
  'UiInput',
  'UiTextarea',
  'UiSelect',
  'UiCheckbox',
  'UiCheckboxGroup',
  'UiSwitch',
  'UiDatePicker',
  'UiTabs',
  'UiSteps',
  'UiDropdown',
  'UiTag',
  'UiSpin',
  'UiPagination',
  'UiTable',
  'UiModal',
  'UiDrawer',
  'MessageProvider',
  'UiMessageHost',
  'message',
  'useMessage',
  'UiCard',
  'UiProgress',
  'UiEmpty',
  'UiSkeleton',
  'UiTooltip',
  'UiAlert',
  'UiMobileNav',
  'UiMenu',
  'UiPopconfirm',
  'UiAvatar',
  'UiBadge',
  'UiRadio',
  'UiRadioGroup',
  'UiSegmented',
  'UiBreadcrumb',
  'UiDescriptions',
  'UiTimeline',
  'UiCollapse',
  'UiDivider',
  'UiSpace',
  'UiResult'
];
for (const name of runtimeExports) {
  if (!(name in module)) throw new Error(`runtime entry does not export ${name}`);
}

console.log(`Package check passed: ${packed.filename}, ${packed.files.length} files.`);
