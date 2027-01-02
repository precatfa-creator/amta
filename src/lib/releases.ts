import type { Language } from '../types';
import bundledReleases from './releases.json' with { type: 'json' };

export interface Release {
  version: string;
  /** YYYY-MM-DD */
  date: string;
  changes: Record<Language, string[]>;
}

/** Newest first. The first one is the version the app and the server report, and package.json must match it. */
export const RELEASES: readonly Release[] = bundledReleases;
export const CURRENT_VERSION = RELEASES[0].version;

const REPO = 'precatfa-creator/amta';
export const REPO_URL = `https://github.com/${REPO}`;

export type GitHubStatus =
  | { state: 'latest' }
  | { state: 'behind'; commits: number }
  /** Built from code that is not on the main branch, such as a local build. */
  | { state: 'unpublished' }
  | { state: 'unknown' };

const isTextList = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every((entry) => typeof entry === 'string');

const isRelease = (value: any): value is Release =>
  typeof value?.version === 'string' &&
  /^\d{4}-\d{2}-\d{2}$/.test(value.date) &&
  isTextList(value.changes?.en) &&
  isTextList(value.changes?.ar);

/** The release list on the main branch. Null when it cannot be read, so the built-in list stays. */
export async function fetchReleases(): Promise<Release[] | null> {
  try {
    const res = await fetch(`https://raw.githubusercontent.com/${REPO}/main/src/lib/releases.json`);
    const list: unknown = res.ok ? await res.json() : null;
    if (!Array.isArray(list) || !list.every(isRelease)) return null;
    // GitHub serves a copy that can be minutes old, and may not have this version yet.
    return list.some((release) => release.version === CURRENT_VERSION) ? list : null;
  } catch {
    return null;
  }
}

/** Compares the commit this app was built from with the newest one on GitHub. */
export async function fetchGitHubStatus(commit: string): Promise<GitHubStatus> {
  if (!commit) return { state: 'unknown' };
  try {
    const res = await fetch(`https://api.github.com/repos/${REPO}/compare/${commit}...main?per_page=1`);
    if (res.status === 404) return { state: 'unpublished' };
    if (!res.ok) return { state: 'unknown' };
    const { status, ahead_by: commits } = (await res.json()) as { status: string; ahead_by: number };
    if (status === 'identical') return { state: 'latest' };
    return status === 'ahead' ? { state: 'behind', commits } : { state: 'unpublished' };
  } catch {
    return { state: 'unknown' };
  }
}
