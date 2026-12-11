/** The parts of Forgejo's API objects the companion reads. */

export interface ForgejoUser {
  id: number;
  login: string;
  full_name: string;
  email: string;
  avatar_url: string;
  is_admin: boolean;
  prohibit_login?: boolean;
  restricted?: boolean;
  last_login?: string;
}

export interface ForgejoTeam {
  id: number;
  name: string;
  permission: string;
  organization?: { username: string } | null;
}

export interface ForgejoLabel {
  id: number;
  name: string;
}

export interface ForgejoPull {
  id: number;
  number: number;
  title: string;
  body: string;
  state: 'open' | 'closed';
  html_url: string;
  merged: boolean;
  merged_at: string | null;
  merge_commit_sha: string | null;
  mergeable: boolean;
  created_at: string;
  updated_at: string;
  user: { login: string } | null;
  merged_by?: { login: string } | null;
  labels: ForgejoLabel[];
  head: { ref: string; sha: string };
  base: { ref: string; sha: string };
}

export interface ForgejoReview {
  id: number;
  state: 'APPROVED' | 'PENDING' | 'COMMENT' | 'REQUEST_CHANGES' | 'REQUEST_REVIEW' | string;
  official: boolean;
  stale: boolean;
  dismissed: boolean;
  user: { login: string } | null;
}

export interface ForgejoCommit {
  sha: string;
  html_url: string;
  created: string;
  commit: {
    message: string;
    author: { name: string; email: string; date: string };
    committer: { name: string; email: string; date: string };
  };
  author: { login: string } | null;
  committer: { login: string } | null;
  parents: { sha: string }[];
}

export interface ForgejoContent {
  type: 'file' | 'dir' | 'symlink' | 'submodule';
  name: string;
  path: string;
  sha: string;
  size: number;
  content?: string | null;
  encoding?: string | null;
}

export interface ForgejoRepo {
  id: number;
  full_name: string;
  default_branch: string;
  permissions?: { admin: boolean; push: boolean; pull: boolean };
}
