import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { catalogPublicKeyOf } from '../../../src/core/packages/packageCatalogSignature';
import { TRUSTED_CATALOG_KEYS } from '../../../src/core/packages/packageCatalogTrustedKeys';
import { CliError, appendoHome, writeJsonFile } from './util';

/**
 * #327 D5 — Ed25519 signature of a release archive. It covers `hash` of appendo-artifact.json, the hash of
 * every file in the release. The server recomputes that hash and checks the signature before it uses the
 * release (`verify_release` in server/appendo-server.sh), so a Built repo or an upload alone cannot change
 * what runs. The key is its own: the catalog key signs for every server, this one only for the operator's.
 */
export const RELEASE_SIGNATURE_FILE = 'appendo-artifact.sig.json';

/** Ties a signature to this use. The server script has the same text. */
const signedBytes = (hash: string): Buffer => Buffer.from(`appendo-release/v1\n${hash}\n`, 'utf8');

export const defaultReleaseKeyFile = (env: NodeJS.ProcessEnv): string => path.join(appendoHome(env), 'keys', 'release.pem');

/** `APPENDO_RELEASE_KEY` names the private key file; two files (separated as in PATH) sign with both during a key change. */
export function releaseKeyFiles(env: NodeJS.ProcessEnv): string[] {
  const listed = env.APPENDO_RELEASE_KEY?.trim();
  if (listed) return listed.split(path.delimiter).map((item) => item.trim()).filter(Boolean);
  return fs.existsSync(defaultReleaseKeyFile(env)) ? [defaultReleaseKeyFile(env)] : [];
}

/** Writes the signature file into a release folder. False when this machine has no release key. */
export function signRelease(stage: string, hash: string, env: NodeJS.ProcessEnv, catalogKeys = TRUSTED_CATALOG_KEYS): boolean {
  const files = releaseKeyFiles(env);
  if (files.length === 0) return false;
  const signatures = files.map((file) => {
    if (!fs.existsSync(file)) throw new CliError(`No release signing key at ${file} (APPENDO_RELEASE_KEY).`);
    const pem = fs.readFileSync(file, 'utf8');
    const { keyId } = catalogPublicKeyOf(pem);
    if (catalogKeys.some((trusted) => trusted.keyId === keyId)) {
      throw new CliError(`${file} is the package catalog key. Releases have their own key: appendo release-key new.`);
    }
    return { keyId, signature: crypto.sign(null, signedBytes(hash), crypto.createPrivateKey(pem)).toString('base64') };
  });
  writeJsonFile(path.join(stage, RELEASE_SIGNATURE_FILE), { schema: 'appendo-release-signature', signatures });
  return true;
}
