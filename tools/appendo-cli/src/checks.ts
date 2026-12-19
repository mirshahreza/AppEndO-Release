import path from 'node:path';
import { appendoHome, readJsonFile, writeJsonFile } from './util';

export type CheckRecord = { sha: string; ok: boolean; at: string; steps: { name: string; ok: boolean }[]; products: string[] };

export const checkFile = (sha: string, env: NodeJS.ProcessEnv = process.env) => path.join(appendoHome(env), 'checks', `${sha}.json`);
export const readCheck = (sha: string, env?: NodeJS.ProcessEnv) => readJsonFile<CheckRecord | null>(checkFile(sha, env), null);
export const writeCheck = (record: CheckRecord, env?: NodeJS.ProcessEnv) => writeJsonFile(checkFile(record.sha, env), record);
