import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { CliError } from './util';

export const environmentSchema = z.object({
  name: z.string().regex(/^[a-z][a-z0-9-]*$/),
  description: z.string().optional(),
  server: z.boolean().default(true),
  secretsFile: z.string().default('persistent/secrets.env'),
}).strict();
export type Environment = z.infer<typeof environmentSchema>;

export function loadEnvironment(repo: string, name: string): Environment {
  const file = path.join(repo, 'environments', `${name}.json`);
  if (!fs.existsSync(file)) throw new CliError(`No environment "${name}" (environments/${name}.json).`);
  const parsed = environmentSchema.safeParse(JSON.parse(fs.readFileSync(file, 'utf8')));
  if (!parsed.success) throw new CliError(`environments/${name}.json: ${parsed.error.issues.map((i) => i.message).join('; ')}`);
  if (parsed.data.name !== name) throw new CliError(`environments/${name}.json: name must be "${name}"`);
  return parsed.data;
}
