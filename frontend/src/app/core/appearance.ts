import { computed, DOCUMENT, effect, inject, Injectable, signal } from '@angular/core';
import { ClinicStore } from './clinic-store';

// Keep the original IDs for saved staff profiles. Chart order is shared by plots and previews.
// The UI accent is dark enough for text. Its brighter chart counterpart is used on data marks.
export const palettes = [
  {
    id: 'blue',
    label: 'Deep teal',
    accent: '#00786f',
    dark: '#102d3c',
    light: '#e0f8f4',
    chart: ['#00a08e', '#7659f8', '#169bde', '#ffa239', '#ee5274', '#88a1bd'],
    nightChart: ['#43e4d1', '#ab93ff', '#59baff', '#ffc167', '#ff7996', '#bfd3ea'],
    sidebar: 'gradient',
  },
  {
    id: 'ice',
    label: 'Ice blue',
    accent: '#235be3',
    dark: '#182746',
    light: '#eaf2ff',
    chart: ['#336bff', '#02c6a4', '#8962ff', '#ff9045', '#f65082', '#69b6e9'],
    nightChart: ['#81afff', '#40ebcc', '#bf93ff', '#ffb46b', '#ff7eaa', '#8ddcff'],
    sidebar: 'light',
  },
  {
    id: 'sapphire',
    label: 'Sapphire',
    accent: '#4741d6',
    dark: '#201e4b',
    light: '#eeedff',
    chart: ['#5752ed', '#04c4b3', '#2ca9ed', '#ff9854', '#ed5097', '#a58ded'],
    nightChart: ['#9c9aff', '#42e0c8', '#53bbff', '#ffb66a', '#ff88ce', '#b6c2ea'],
    sidebar: 'solid',
  },
  {
    id: 'iris',
    label: 'Iris',
    accent: '#6c22de',
    dark: '#2c1c4e',
    light: '#f2edff',
    chart: ['#7926ee', '#00c8a0', '#19b7e6', '#ff8b42', '#fa4989', '#9d94df'],
    nightChart: ['#c4a4ff', '#47f0cd', '#53cfff', '#ffba78', '#ff7bb7', '#99a8e5'],
    sidebar: 'light',
  },
  {
    id: 'rose',
    label: 'Rose',
    accent: '#bf2468',
    dark: '#431934',
    light: '#ffebf4',
    chart: ['#eb367e', '#7055f5', '#00b7ba', '#ff9b40', '#c34f2a', '#8e9aca'],
    nightChart: ['#ff93c0', '#a291ff', '#37dec8', '#fdbd60', '#fd8567', '#99cafe'],
    sidebar: 'light',
  },
  {
    id: 'forest',
    label: 'Forest',
    accent: '#137049',
    dark: '#123529',
    light: '#e2f8e8',
    chart: ['#17a46c', '#5163e8', '#05acc9', '#ff9527', '#e74776', '#8f8abb'],
    nightChart: ['#68e5a2', '#90a5ff', '#37d9f1', '#ffb859', '#ff799d', '#bc94ef'],
    sidebar: 'gradient',
  },
  {
    id: 'sea',
    label: 'Ocean',
    accent: '#006c91',
    dark: '#133652',
    light: '#e0f7ff',
    chart: ['#009ac3', '#5d4bec', '#00c794', '#ff9139', '#f44a74', '#75a4d7'],
    nightChart: ['#6bdffe', '#aba1ff', '#41e5ae', '#ffa469', '#ff81a0', '#8dafff'],
    sidebar: 'light',
  },
  {
    id: 'copper',
    label: 'Copper',
    accent: '#b34516',
    dark: '#43251a',
    light: '#fff0e7',
    chart: ['#f27136', '#009f99', '#4177ee', '#e7b431', '#d8417e', '#9475dd'],
    nightChart: ['#ffa575', '#5ce5db', '#86baff', '#f9d96f', '#ff84b1', '#b09bff'],
    sidebar: 'gradient',
  },
  {
    id: 'sand',
    label: 'Desert sand',
    accent: '#935b0c',
    dark: '#40301b',
    light: '#fff4d9',
    chart: ['#e59b19', '#227ccf', '#03ac99', '#f2714d', '#cd467c', '#8467ce'],
    nightChart: ['#ffcd73', '#66baff', '#43dec8', '#ff9165', '#fa86b6', '#b39dff'],
    sidebar: 'light',
  },
  {
    id: 'graphite',
    label: 'Graphite',
    accent: '#3a4861',
    dark: '#202939',
    light: '#ecf0f8',
    chart: ['#445574', '#15bbac', '#6278ff', '#f89d3c', '#eb5a88', '#b196ed'],
    nightChart: ['#c7d7ef', '#46e2ce', '#859cff', '#ffb558', '#f981aa', '#c197ff'],
    sidebar: 'solid',
  },
] as const;
export const sidebarStyles = [
  { id: 'light', label: 'Light sidebar' },
  { id: 'solid', label: 'Dark sidebar' },
  { id: 'gradient', label: 'Gradient' },
] as const;
export const patterns = [
  { id: 'plain', label: 'Plain' },
  { id: 'dots', label: 'Dots' },
  { id: 'grid', label: 'Grid' },
  { id: 'stripes', label: 'Diagonal lines' },
] as const;
export const densities = [
  { id: 'regular', label: 'Comfortable' },
  { id: 'compact', label: 'Compact' },
] as const;
export const iconStyles = [
  { id: 'colorful', label: 'Colorful' },
  { id: 'theme', label: 'Theme color' },
] as const;

export const displayModes = [
  { id: 'light', label: 'Light mode', icon: 'sun' },
  { id: 'dark', label: 'Dark mode', icon: 'moon' },
  { id: 'midnight', label: 'Midnight', icon: 'eclipse' },
] as const;
type DisplayMode = (typeof displayModes)[number]['id'];
export type Appearance = (typeof palettes)[number]['id'];
type Sidebar = (typeof sidebarStyles)[number]['id'];
interface Preferences {
  theme: Appearance;
  dark: boolean;
  night: Exclude<DisplayMode, 'light'>;
  glass: boolean;
  sidebar?: Sidebar;
  icons: (typeof iconStyles)[number]['id'];
  pattern: (typeof patterns)[number]['id'];
  density: (typeof densities)[number]['id'];
}
const defaults: Preferences = {
  theme: 'blue',
  icons: 'colorful',
  pattern: 'plain',
  density: 'regular',
  dark: false,
  night: 'dark',
  glass: false,
};
const keyFor = (id: string) => 'dental-clinic.appearance.' + id;

@Injectable({ providedIn: 'root' })
export class AppearanceService {
  private readonly document = inject(DOCUMENT);
  private readonly store = inject(ClinicStore);
  private readonly profileId = computed(() => this.store.profile().id);
  private readonly selections = signal<ReadonlyMap<string, Preferences>>(new Map());
  readonly settings = computed(() => {
    const id = this.profileId();
    return this.selections().get(id) ?? this.read(id);
  });
  readonly mode = computed(() => (this.settings().dark ? this.settings().night : 'light'));
  readonly current = computed(() => this.settings().theme);
  readonly palette = computed(() => palettes.find((p) => p.id === this.current()) ?? palettes[0]);
  readonly sidebar = computed(() => this.settings().sidebar ?? this.palette().sidebar);

  constructor() {
    effect(() => {
      const root = this.document.documentElement;
      const palette = this.palette();
      root.dataset['appearance'] = palette.id;
      root.dataset['mode'] = this.mode();
      root.dataset['glass'] = String(this.settings().glass);
      root.dataset['sidebar'] = this.sidebar();
      root.dataset['icons'] = this.settings().icons;
      root.dataset['pattern'] = this.settings().pattern;
      root.dataset['density'] = this.settings().density;
      root.style.setProperty('--theme-accent', palette.accent);
      root.style.setProperty('--theme-dark', palette.dark);
      root.style.setProperty('--theme-light', palette.light);
      // Keep the light marks available for printing, even in a dark workspace.
      palette.chart.forEach((shade, index) => {
        root.style.setProperty('--chart-' + (index + 1), shade);
        root.style.setProperty('--night-' + (index + 1), palette.nightChart[index]);
      });
      this.document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute(
          'content',
          this.mode() === 'midnight'
            ? '#050608'
            : this.settings().dark || this.sidebar() !== 'light'
              ? palette.dark
              : palette.light,
        );
    });
  }

  selectMode(mode: DisplayMode) {
    this.update(mode === 'light' ? { dark: false } : { dark: true, night: mode });
  }
  toggleDark() {
    this.update({ dark: !this.settings().dark });
  }
  toggleGlass() {
    this.update({ glass: !this.settings().glass });
  }

  choose(theme: Appearance) {
    this.update({ theme });
  }
  update(change: Partial<Preferences>) {
    const id = this.profileId();
    const value = { ...this.settings(), ...change };
    this.selections.update((previous) => new Map(previous).set(id, value));
    try {
      this.document.defaultView?.localStorage.setItem(keyFor(id), JSON.stringify(value));
    } catch {
      // Keep the selection for this session if storage is unavailable.
    }
  }
  reset() {
    this.update({ ...defaults, sidebar: undefined });
  }

  private read(id: string): Preferences {
    try {
      const raw = this.document.defaultView?.localStorage.getItem(keyFor(id));
      if (!raw) return defaults;
      const legacy = palettes.find((p) => p.id === raw);
      if (legacy) return { ...defaults, theme: legacy.id };
      const saved = JSON.parse(raw);
      return {
        glass: saved?.glass === true,
        dark: saved?.dark === true,
        night: saved?.night === 'midnight' ? 'midnight' : 'dark',
        theme: palettes.find((p) => p.id === saved?.theme)?.id ?? defaults.theme,
        sidebar: sidebarStyles.find((p) => p.id === saved?.sidebar)?.id,
        icons: iconStyles.find((p) => p.id === saved?.icons)?.id ?? defaults.icons,
        pattern: patterns.find((p) => p.id === saved?.pattern)?.id ?? defaults.pattern,
        density: densities.find((p) => p.id === saved?.density)?.id ?? defaults.density,
      };
    } catch {
      return defaults;
    }
  }
}
