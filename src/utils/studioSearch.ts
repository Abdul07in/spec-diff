import type { ActiveTab } from '../components/Sidebar';
import type { RegressionRun, RegressionStatus } from '../types/diff';

export type NavGroupId = 'workspace' | 'results' | 'system';

export interface NavItemConfig {
  id: ActiveTab;
  label: string;
  description: string;
  keywords: string[];
  group: NavGroupId;
}

export interface NavGroupConfig {
  id: NavGroupId;
  label: string;
  items: NavItemConfig[];
}

export const STUDIO_NAV_GROUPS: NavGroupConfig[] = [
  {
    id: 'workspace',
    label: 'Workspace',
    items: [
      {
        id: 'compare',
        label: 'Compare',
        description: 'Visual pixel diff, report, and CI script for the active run',
        keywords: ['diff', 'pixel', 'side by side', 'slider', 'overlay', 'figma', 'report', 'script'],
        group: 'workspace',
      },
      {
        id: 'xray',
        label: 'Browser X-Ray',
        description: 'Inspect live websites, computed styles, and DOM differences',
        keywords: ['inspect', 'dom', 'css', 'styles', 'live browser', 'box model'],
        group: 'workspace',
      },
      {
        id: 'flows',
        label: 'Automated Flows',
        description: 'Run multi-step user journeys and capture checkpoint pairs',
        keywords: ['journey', 'playwright', 'steps', 'checkpoints', 'workflow', 'e2e'],
        group: 'workspace',
      },
    ],
  },
  {
    id: 'results',
    label: 'Results',
    items: [
      {
        id: 'history',
        label: 'Runs & Reports',
        description: 'Browse saved tests, mismatch trends, HTML reports, and scripts',
        keywords: ['history', 'reports', 'tests', 'results', 'passed', 'failed', 'review', 'regression'],
        group: 'results',
      },
    ],
  },
  {
    id: 'system',
    label: 'System',
    items: [
      {
        id: 'settings',
        label: 'Settings',
        description: 'Figma connection, diff thresholds, and local desktop app setup',
        keywords: ['config', 'figma', 'oauth', 'threshold', 'local', 'pwa', 'preferences'],
        group: 'system',
      },
    ],
  },
];

export const ALL_NAV_ITEMS: NavItemConfig[] = STUDIO_NAV_GROUPS.flatMap((g) => g.items);

/**
 * Per-run tabs (`report` and `scripts`) are presented inside the active comparison
 * workspace, so they map back to `compare` in the primary sidebar.
 */
export function resolveSidebarActiveTab(tab: ActiveTab): ActiveTab {
  if (tab === 'report' || tab === 'scripts') return 'compare';
  return tab;
}

/**
 * Maps a regression status to human-friendly search keywords (e.g., "review" for "warning").
 */
export function getStatusSearchLabel(status: RegressionStatus, isLiveFrame?: boolean): string {
  if (isLiveFrame) return 'live frame preview';
  if (status === 'passed') return 'passed pass';
  if (status === 'warning') return 'review warning';
  return 'failed fail regression';
}

function getSourceSearchLabel(kind: RegressionRun['sourceKind']): string {
  if (kind === 'figma-design') return 'figma design frame';
  if (kind === 'figma-make') return 'figma make vs live site';
  if (kind === 'screenshot-vs-url') return 'screenshot image vs live url website';
  if (kind === 'hosted-vs-hosted') return 'qa prod url vs url live website';
  return 'upload image pair png jpg';
}

export interface RunSearchResult {
  run: RegressionRun;
  score: number;
}

export interface FlowSearchItem {
  id: string;
  name: string;
  description: string;
  stepCount: number;
}

export interface StudioSearchOutput {
  runs: RunSearchResult[];
  navItems: NavItemConfig[];
  flows: FlowSearchItem[];
}

function scoreMatch(haystack: string, tokens: string[], primaryField: string): number {
  let score = 0;
  for (const token of tokens) {
    if (!haystack.includes(token)) return -1;
    if (primaryField.startsWith(token)) score += 6;
    else if (primaryField.includes(token)) score += 4;
    else score += 1;
  }
  return score;
}

/**
 * Searches saved test runs/reports, navigation destinations, and flow templates
 * using simple multi-token AND matching with title-weighted ranking.
 */
export function searchStudioItems(params: {
  query: string;
  runs: RegressionRun[];
  flows?: FlowSearchItem[];
  maxRuns?: number;
}): StudioSearchOutput {
  const { query, runs, flows = [], maxRuns = 8 } = params;
  const trimmed = query.trim().toLowerCase();
  const tokens = trimmed.split(/\s+/).filter(Boolean);

  if (tokens.length === 0) {
    return {
      runs: runs.slice(0, maxRuns).map((run, idx) => ({ run, score: maxRuns - idx })),
      navItems: ALL_NAV_ITEMS,
      flows: flows.slice(0, 4),
    };
  }

  const matchedRuns: RunSearchResult[] = [];
  for (const run of runs) {
    const titleLower = run.title.toLowerCase();
    const haystack = [
      titleLower,
      run.suite,
      run.baselineMeta.name,
      run.baselineMeta.url ?? '',
      run.actualMeta.name,
      run.actualMeta.url ?? '',
      getStatusSearchLabel(run.status, run.isLiveFrame),
      getSourceSearchLabel(run.sourceKind),
      `${run.width}x${run.height}`,
      `${run.width}×${run.height}`,
    ]
      .join(' ')
      .toLowerCase();

    const score = scoreMatch(haystack, tokens, titleLower);
    if (score >= 0) {
      matchedRuns.push({ run, score });
    }
  }

  matchedRuns.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.run.createdAt.localeCompare(a.run.createdAt);
  });

  const matchedNav = ALL_NAV_ITEMS.filter((item) => {
    const labelLower = item.label.toLowerCase();
    const haystack = `${labelLower} ${item.description} ${item.keywords.join(' ')}`.toLowerCase();
    return scoreMatch(haystack, tokens, labelLower) >= 0;
  });

  const matchedFlows = flows.filter((flow) => {
    const nameLower = flow.name.toLowerCase();
    const haystack = `${nameLower} ${flow.description}`.toLowerCase();
    return scoreMatch(haystack, tokens, nameLower) >= 0;
  });

  return {
    runs: matchedRuns.slice(0, maxRuns),
    navItems: matchedNav,
    flows: matchedFlows,
  };
}
