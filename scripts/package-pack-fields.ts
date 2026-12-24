/** Every field of `appendo.package.json` that `npm run package:pack` ships or reads. */
const PACKAGE_PACK_FIELDS = new Set([
  '$schema', 'id', 'name', 'version', 'requiredAppVersion', 'description', 'serverModules', 'uiPages', 'dbObjects', 'apiCatalog',
  'agents', 'agentSkills', 'agentSkillScores', 'agentEvents', 'cultureKeys', 'navigationPatches', 'sessionContext',
  'publicUiModules', 'personalShortcuts', 'staticAssets',
]);

/** Fields that would be left out of the ZIP: a package must not lose a part without a word. */
export function fieldsPackagePackLeavesOut(repo: object): string[] {
  return Object.keys(repo).filter((field) => !PACKAGE_PACK_FIELDS.has(field));
}
