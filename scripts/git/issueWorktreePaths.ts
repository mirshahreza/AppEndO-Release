import fs from 'node:fs';
import path from 'node:path';

export function parseIssueWorktreeDirName(dirName: string): number | null {
  const m = /^AppEndO-wt-(\d+)$/.exec(dirName);
  return m ? Number(m[1]) : null;
}

export function issueWorktreePath(repoRoot: string, issueNumber: number): string {
  if (!Number.isInteger(issueNumber) || issueNumber <= 0) {
    throw new Error(`Invalid issue number: ${issueNumber}`);
  }
  return path.join(path.dirname(path.resolve(repoRoot)), `AppEndO-wt-${issueNumber}`);
}

export function listSiblingIssueWorktrees(repoRoot: string): { issueNumber: number; dirPath: string; dirName: string }[] {
  const parent = path.dirname(path.resolve(repoRoot));
  let names: string[];
  try {
    names = fs
      .readdirSync(parent, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name);
  } catch {
    return [];
  }
  return names
    .map((dirName) => {
      const issueNumber = parseIssueWorktreeDirName(dirName);
      if (issueNumber == null) return null;
      return { issueNumber, dirPath: path.join(parent, dirName), dirName };
    })
    .filter((entry): entry is { issueNumber: number; dirPath: string; dirName: string } => entry != null)
    .sort((a, b) => a.issueNumber - b.issueNumber);
}