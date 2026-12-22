import fs from 'fs';
import path from 'path';
import { createHash } from 'crypto';
import * as esbuild from 'esbuild';
import type { PackageUiInternalModuleSpecifier } from '../../../core/packages/packageUiRuntimeGlobals';
import {
  ensurePackageUiModuleDefaultExport,
  rewriteDefaultReExportFromNamedOnlyModule,
} from '../../../shared/packages/packageUiModuleExport';
import { unwrapPackageUiPrebuiltModule } from '../../../shared/packages/packageUiPrebuilt';
import { importInstalledPackageNamespace } from './importInstalledPackageNamespace';

export { ensurePackageUiModuleDefaultExport, resolvePackageUiModuleExport } from '../../../shared/packages/packageUiModuleExport';

const PACKAGE_UI_GLOBAL_NS = 'appendo-package-ui-global';

const GLOBAL_REACT_MODULE = `
const __runtime = globalThis.__APPENDO_PACKAGE_RUNTIME__;
if (!__runtime?.React) {
  throw new Error('Package UI runtime is not initialized. Reload the app and try again.');
}
const React = __runtime.React;
export default React;
export const {
  Children,
  Component,
  Fragment,
  Profiler,
  PureComponent,
  StrictMode,
  Suspense,
  cloneElement,
  createContext,
  createElement,
  createFactory,
  createRef,
  forwardRef,
  isValidElement,
  lazy,
  memo,
  startTransition,
  useCallback,
  useContext,
  useDebugValue,
  useDeferredValue,
  useEffect,
  useId,
  useImperativeHandle,
  useInsertionEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  use,
  version,
} = React;
`.trim();

const GLOBAL_JSX_RUNTIME_MODULE = `
const __runtime = globalThis.__APPENDO_PACKAGE_RUNTIME__;
if (!__runtime?.ReactJSXRuntime) {
  throw new Error('Package UI JSX runtime is not initialized. Reload the app and try again.');
}
export const jsx = __runtime.ReactJSXRuntime.jsx;
export const jsxs = __runtime.ReactJSXRuntime.jsxs;
export const Fragment = __runtime.ReactJSXRuntime.Fragment;
`.trim();

const GLOBAL_JSX_DEV_RUNTIME_MODULE = `
const __runtime = globalThis.__APPENDO_PACKAGE_RUNTIME__;
if (!__runtime?.ReactJSXRuntime) {
  throw new Error('Package UI JSX runtime is not initialized. Reload the app and try again.');
}
export const jsxDEV = __runtime.ReactJSXRuntime.jsxDEV;
export const Fragment = __runtime.ReactJSXRuntime.Fragment;
`.trim();

/**
 * Package UI modules render inside the host admin shell, which already has react-dom,
 * react-router-dom, and the HeroUI kit loaded — Designer-authored pages and host-backed package
 * pages routinely import them. Redirecting them to the host's own instances (like
 * React above) avoids esbuild bundling a second copy. A second react-dom next to the host
 * renderer throws invalid-hook errors on every page that calls createPortal. The named-export
 * list is computed once from the real package here (not hand-maintained) so it can't silently drift.
 */
const NON_BINDING_EXPORT_NAMES = new Set([
  'break', 'case', 'catch', 'class', 'const', 'continue', 'debugger', 'default', 'delete', 'do',
  'else', 'enum', 'export', 'extends', 'false', 'finally', 'for', 'function', 'if', 'implements',
  'import', 'in', 'instanceof', 'interface', 'let', 'new', 'null', 'package', 'private', 'protected',
  'public', 'return', 'static', 'super', 'switch', 'this', 'throw', 'true', 'try', 'typeof', 'var',
  'void', 'while', 'with', 'yield', 'await',
]);

function isLexicalExportName(name: string): boolean {
  return /^[A-Za-z_$][\w$]*$/.test(name) && !NON_BINDING_EXPORT_NAMES.has(name);
}

function buildGlobalReexportModule(runtimeKey: string, sourceModule: Record<string, unknown>): string {
  const namedExports = Object.keys(sourceModule).filter(isLexicalExportName).sort();
  const lines = [
    'const __runtime = globalThis.__APPENDO_PACKAGE_RUNTIME__;',
    `if (!__runtime?.${runtimeKey}) {`,
    "  throw new Error('Package UI runtime is not initialized. Reload the app and try again.');",
    '}',
    `const __mod = __runtime.${runtimeKey};`,
  ];
  if ('default' in sourceModule) {
    lines.push('export default __mod["default"];');
  }
  for (const name of namedExports) {
    lines.push(`export const ${name} = __mod[${JSON.stringify(name)}];`);
  }
  return lines.join('\n');
}

const GLOBAL_MODULE_BY_SPECIFIER = new Map<string, string>([
  ['react', GLOBAL_REACT_MODULE],
  ['react/jsx-runtime', GLOBAL_JSX_RUNTIME_MODULE],
  ['react/jsx-dev-runtime', GLOBAL_JSX_DEV_RUNTIME_MODULE],
]);

// react-router-dom/@heroui/react/lucide-react are ESM-only. Their shim source is computed once
// from the real installed package (file URL, not a literal import — the CJS server bundle stubs
// those specifiers). Never top-level await: the esbuild CJS production bundle cannot execute that.
let libraryGlobalModulesReady: Promise<void> | null = null;

function ensureLibraryGlobalModulesReady(): Promise<void> {
  if (!libraryGlobalModulesReady) {
    libraryGlobalModulesReady = Promise.all([
      importInstalledPackageNamespace('react-dom'),
      importInstalledPackageNamespace('react-router-dom'),
      importInstalledPackageNamespace('@heroui/react'),
      importInstalledPackageNamespace('@tanstack/react-query'),
      importInstalledPackageNamespace('lucide-react'),
    ]).then(([reactDom, reactRouterDom, heroUiReact, reactQuery, lucideReact]) => {
      GLOBAL_MODULE_BY_SPECIFIER.set(
        'react-dom',
        buildGlobalReexportModule('ReactDOM', reactDom),
      );
      GLOBAL_MODULE_BY_SPECIFIER.set(
        'react-router-dom',
        buildGlobalReexportModule('ReactRouterDOM', reactRouterDom),
      );
      GLOBAL_MODULE_BY_SPECIFIER.set(
        '@heroui/react',
        buildGlobalReexportModule('HeroUIReact', heroUiReact),
      );
      GLOBAL_MODULE_BY_SPECIFIER.set(
        '@tanstack/react-query',
        buildGlobalReexportModule('ReactQuery', reactQuery),
      );
      GLOBAL_MODULE_BY_SPECIFIER.set(
        'lucide-react',
        buildGlobalReexportModule('LucideReact', lucideReact),
      );
    }).catch((error: unknown) => {
      libraryGlobalModulesReady = null;
      throw error;
    });
  }
  return libraryGlobalModulesReady;
}

/**
 * Collect runtime value export names from a TS barrel. Type-only exports are skipped so the
 * generated `export const { … } = __mod` shim stays valid JavaScript.
 */
export function collectValueExportNamesFromBarrel(source: string): string[] {
  const names = new Set<string>();

  const blockRe = /export\s+(type\s+)?\{([^}]+)\}/g;
  let block: RegExpExecArray | null;
  while ((block = blockRe.exec(source))) {
    if (block[1]) continue;
    for (const raw of block[2].split(',')) {
      const part = raw.trim();
      if (!part) continue;
      if (/^type\s+/.test(part)) continue;
      const asMatch = part.match(/^(\S+)\s+as\s+(\S+)$/);
      const exported = (asMatch ? asMatch[2] : part).trim();
      if (/^[A-Za-z_$][\w$]*$/.test(exported) && exported !== 'default') {
        names.add(exported);
      }
    }
  }

  const declRe = /export\s+(?:async\s+)?(?:const|let|var|function|class|enum)\s+([A-Za-z_$][\w$]*)/g;
  let decl: RegExpExecArray | null;
  while ((decl = declRe.exec(source))) {
    names.add(decl[1]);
  }

  return [...names].sort();
}

function collectBarrelExportNames(absPath: string, visited = new Set<string>()): string[] {
  const norm = path.normalize(absPath);
  if (visited.has(norm)) {
    return [];
  }
  visited.add(norm);
  if (!fs.existsSync(absPath)) {
    return [];
  }
  const source = fs.readFileSync(absPath, 'utf8');
  const names = new Set(collectValueExportNamesFromBarrel(source));
  const starRe = /export\s+\*\s+from\s+['"]([^'"]+)['"]/g;
  let star: RegExpExecArray | null;
  while ((star = starRe.exec(source)) !== null) {
    const resolved = resolveExistingModulePath(path.resolve(path.dirname(absPath), star[1]));
    if (!resolved) {
      continue;
    }
    for (const nested of collectBarrelExportNames(resolved, visited)) {
      names.add(nested);
    }
  }
  return [...names];
}

function namedExportsFromSourceFile(relPath: string, fallback: string[]): string[] {
  const absPath = path.join(process.cwd(), relPath);
  try {
    if (!fs.existsSync(absPath)) return fallback;
    const parsed = collectBarrelExportNames(absPath);
    return parsed.length > 0 ? [...new Set([...parsed, ...fallback])].sort() : fallback;
  } catch {
    return fallback;
  }
}

/**
 * `@/` internal specifiers that are known to transitively pull in something huge (mermaid,
 * tiptap/prosemirror, the TypeScript compiler, katex, multiple icon sets — all live behind
 * `@/shared/ui`'s barrel and a couple of Component Designer runtime helpers) — bundling them
 * standalone blew a single page module up past 50MB. Redirected to the host app's own already-
 * loaded instance instead (like react-router-dom/@heroui/react above). Named exports are read
 * from the live source barrel (plus a fallback) so Designer pages can import CreateEditModalShell
 * and friends. `ensurePackageUiRuntime()` must keep matching `AppInternalModules` keys.
 */
const PACKAGE_UI_INTERNAL_SHIMS: Record<PackageUiInternalModuleSpecifier, { sourceFile: string; fallback: string[] }> = {
  '@/shared/ui': {
    sourceFile: 'src/shared/ui/index.ts',
    fallback: [
      'AppTableGrid',
      'GridPagingFooter',
      'AppButton',
      'ConfirmDialogShell',
      'CreateEditModalShell',
      'PhoneBadgeCircleButton',
      'PhoneNumberDisplay',
      'ToolbarFilterSelect',
      'WorkspaceBackIcon',
    ],
  },
  '@/shared/ui/HeroFieldControls': {
    sourceFile: 'src/shared/ui/HeroFieldControls.tsx',
    fallback: ['UiInput', 'UiSelect', 'UiTextarea'],
  },
  '@/shared/ui/DesignerFormFields': {
    sourceFile: 'src/shared/ui/DesignerFormFields.tsx',
    fallback: ['DesignerCodeEditorField', 'DesignerHtmlEditorField', 'DesignerMarkdownEditorField'],
  },
  '@/domain/component-designer/DesignerRuntimeAppTableGrid': {
    sourceFile: 'src/domain/component-designer/DesignerRuntimeAppTableGrid.tsx',
    fallback: ['buildAppTableGridColumns'],
  },
  '@/domain/component-designer/designerGridToolbarConfig': {
    sourceFile: 'src/domain/component-designer/designerGridToolbarConfig.ts',
    fallback: ['applyDesignerGridToolbarClientFilters'],
  },
  '@/domain/component-designer/previewFieldValidation': {
    sourceFile: 'src/domain/component-designer/previewFieldValidation.ts',
    fallback: ['validateDesignerFieldNode'],
  },
  '@/app/platform/PlatformMountContext': {
    sourceFile: 'src/app/platform/PlatformMountContext.tsx',
    fallback: ['PlatformMountProvider', 'useOptionalPlatformMount', 'usePlatformMount'],
  },
  '@/app/platform/PortalContext': {
    sourceFile: 'src/app/platform/PortalContext.tsx',
    fallback: ['PortalContextProvider', 'useOptionalPortal', 'usePortal'],
  },
  '@/app/platform/PlatformConfigProvider': {
    sourceFile: 'src/app/platform/PlatformConfigProvider.tsx',
    fallback: ['PlatformConfigProvider', 'usePlatformConfig'],
  },
  '@/contexts/AuthContext': {
    sourceFile: 'src/contexts/AuthContext.tsx',
    fallback: ['AuthProvider', 'useAuth', 'useClientContext', 'usePatchClientContext'],
  },
  '@/contexts/AccentThemeContext': {
    sourceFile: 'src/contexts/AccentThemeContext.tsx',
    fallback: ['AccentThemeProvider', 'useAccentTheme', 'bootstrapAccentTheme', 'getAccentPreviewTokens'],
  },
  '@/contexts/GridColumnLayoutsContext': {
    sourceFile: 'src/contexts/GridColumnLayoutsContext.tsx',
    fallback: ['GridColumnLayoutsProvider', 'useGridColumnLayouts', 'useOptionalGridColumnLayouts'],
  },
  '@/shared/lib/useViewportTier': {
    sourceFile: 'src/shared/lib/useViewportTier.ts',
    fallback: ['ViewportTierProvider', 'useViewportTier'],
  },
  '@/core/culture/CultureContext': {
    sourceFile: 'src/core/culture/CultureContext.tsx',
    fallback: ['CultureContext', 'CultureProvider', 'useCulture', 'useOptionalCulture', 'useCultureT', 'useOptionalCultureT'],
  },
  '@/layouts/adminShell/ShellHeaderOverrideContext': {
    sourceFile: 'src/layouts/adminShell/ShellHeaderOverrideContext.tsx',
    fallback: ['ShellHeaderOverrideProvider', 'useShellHeaderOverrideState', 'useShellHeaderOverride'],
  },
  '@/shared/ui/vertical/verticalGeoResponsibilityInlineListDialogApi': {
    sourceFile: 'src/shared/ui/vertical/verticalGeoResponsibilityInlineListDialogApi.tsx',
    fallback: [
      'VerticalGeoResponsibilityInlineListDialogProvider',
      'useOpenVerticalGeoResponsibilityInlineListDialog',
    ],
  },
  // Generic modules every package may import (#111). Export names come from the source file.
  '@/app/guards/roleAccess': { sourceFile: 'src/app/guards/roleAccess.ts', fallback: [] },
  '@/app/platform/MountGridDateText': { sourceFile: 'src/app/platform/MountGridDateText.tsx', fallback: [] },
  '@/app/platform/packageUiContributions': { sourceFile: 'src/app/platform/packageUiContributions.tsx', fallback: [] },
  '@/app/platform/clientVerticalExtension': { sourceFile: 'src/app/platform/clientVerticalExtension.ts', fallback: [] },
  '@/app/platform/clientVerticalLeftovers': { sourceFile: 'src/app/platform/clientVerticalLeftovers.ts', fallback: [] },
  '@/domain/component-designer/designerGridVerticalExtension': { sourceFile: 'src/domain/component-designer/designerGridVerticalExtension.ts', fallback: [] },
  '@/shared/api/queries/boot': { sourceFile: 'src/shared/api/queries/boot.ts', fallback: [] },
  '@/shared/ui/RouteNotFoundPage': { sourceFile: 'src/shared/ui/RouteNotFoundPage.tsx', fallback: [] },
  '@/app/platform/platformConfigHelpers': { sourceFile: 'src/app/platform/platformConfigHelpers.ts', fallback: [] },
  '@/app/platform/prefetchDesignerPageDraft': { sourceFile: 'src/app/platform/prefetchDesignerPageDraft.ts', fallback: [] },
  '@/components/AboutAppModal': { sourceFile: 'src/components/AboutAppModal.tsx', fallback: [] },
  '@/components/profile/ProfileAccountModals': { sourceFile: 'src/components/profile/ProfileAccountModals.tsx', fallback: [] },
  '@/components/profile/ProfilePersonalDetails': { sourceFile: 'src/components/profile/ProfilePersonalDetails.tsx', fallback: [] },
  '@/contexts/ShellExperienceContext': { sourceFile: 'src/contexts/ShellExperienceContext.tsx', fallback: [] },
  '@/core/culture/cultureShellDirection': { sourceFile: 'src/core/culture/cultureShellDirection.ts', fallback: [] },
  '@/core/culture/cultureShellKeys': { sourceFile: 'src/core/culture/cultureShellKeys.ts', fallback: [] },
  '@/core/culture/TranslationRuntime': { sourceFile: 'src/core/culture/TranslationRuntime.ts', fallback: [] },
  '@/core/culture/translations/cultureKeyHelpers': { sourceFile: 'src/core/culture/translations/cultureKeyHelpers.ts', fallback: [] },
  '@/domain/component-designer/bindingGridEngine': { sourceFile: 'src/domain/component-designer/bindingGridEngine.ts', fallback: [] },
  '@/domain/component-designer/bindingResourceModel': { sourceFile: 'src/domain/component-designer/bindingResourceModel.ts', fallback: [] },
  '@/domain/component-designer/crudSetSpec': { sourceFile: 'src/domain/component-designer/crudSetSpec.ts', fallback: [] },
  '@/domain/component-designer/designerDataGridColumns': { sourceFile: 'src/domain/component-designer/designerDataGridColumns.ts', fallback: [] },
  '@/domain/component-designer/designerGridActionColumns': { sourceFile: 'src/domain/component-designer/designerGridActionColumns.ts', fallback: [] },
  '@/domain/component-designer/designerGridRichCellColumns': { sourceFile: 'src/domain/component-designer/designerGridRichCellColumns.ts', fallback: [] },
  '@/domain/component-designer/propRegistry': { sourceFile: 'src/domain/component-designer/propRegistry.ts', fallback: [] },
  '@/domain/component-designer/resolvePublishedDesignerNavigateTarget': { sourceFile: 'src/domain/component-designer/resolvePublishedDesignerNavigateTarget.ts', fallback: [] },
  '@/domain/component-designer/types': { sourceFile: 'src/domain/component-designer/types.ts', fallback: [] },
  '@/domain/component-designer/useDesignerLovOptions': { sourceFile: 'src/domain/component-designer/useDesignerLovOptions.ts', fallback: [] },
  '@/hooks/useCurrentUserDisplay': { sourceFile: 'src/hooks/useCurrentUserDisplay.ts', fallback: [] },
  '@/hooks/useProfileAccount': { sourceFile: 'src/hooks/useProfileAccount.ts', fallback: [] },
  '@/layouts/adminShell/mergeShellHeaderModule': { sourceFile: 'src/layouts/adminShell/mergeShellHeaderModule.ts', fallback: [] },
  '@/layouts/adminShell/nestedEditorShellHeader': { sourceFile: 'src/layouts/adminShell/nestedEditorShellHeader.ts', fallback: [] },
  '@/lib/utils': { sourceFile: 'src/lib/utils.ts', fallback: [] },
  '@/shared/api/authSession': { sourceFile: 'src/shared/api/authSession.ts', fallback: [] },
  '@/shared/api/client': { sourceFile: 'src/shared/api/client.ts', fallback: [] },
  '@/shared/api/contracts/client-context': { sourceFile: 'src/shared/api/contracts/client-context/index.ts', fallback: [] },
  '@/shared/api/contracts/platform/portalBrand': { sourceFile: 'src/shared/api/contracts/platform/portalBrand.ts', fallback: [] },
  '@/shared/api/contracts/settings/sessionContext': { sourceFile: 'src/shared/api/contracts/settings/sessionContext.ts', fallback: [] },
  '@/shared/api/contracts/server-functions/accessControl': { sourceFile: 'src/shared/api/contracts/server-functions/accessControl.ts', fallback: [] },
  '@/shared/api/contracts/users/avatar': { sourceFile: 'src/shared/api/contracts/users/avatar.ts', fallback: [] },
  '@/shared/api/queries/base-info': { sourceFile: 'src/shared/api/queries/base-info.ts', fallback: [] },
  '@/shared/api/queries/profile': { sourceFile: 'src/shared/api/queries/profile.ts', fallback: [] },
  '@/shared/api/queries/roles': { sourceFile: 'src/shared/api/queries/roles.ts', fallback: [] },
  '@/shared/api/queries/users': { sourceFile: 'src/shared/api/queries/users.ts', fallback: [] },
  '@/shared/api/queryClient': { sourceFile: 'src/shared/api/queryClient.ts', fallback: [] },
  '@/shared/context/ActiveStudioPageKeyContext': { sourceFile: 'src/shared/context/ActiveStudioPageKeyContext.tsx', fallback: [] },
  '@/shared/lib/appTableGridColumnLayout': { sourceFile: 'src/shared/lib/appTableGridColumnLayout.ts', fallback: [] },
  '@/shared/lib/appTableGridHorizontalScroll': { sourceFile: 'src/shared/lib/appTableGridHorizontalScroll.ts', fallback: [] },
  '@/shared/lib/appTableGridPresentation': { sourceFile: 'src/shared/lib/appTableGridPresentation.ts', fallback: [] },
  '@/shared/lib/appTableGridQuery': { sourceFile: 'src/shared/lib/appTableGridQuery.ts', fallback: [] },
  '@/shared/lib/baseInfoCultureTranslations': { sourceFile: 'src/shared/lib/baseInfoCultureTranslations.ts', fallback: [] },
  '@/shared/lib/baseInfoIqTitlesByEnglish': { sourceFile: 'src/shared/lib/baseInfoIqTitlesByEnglish.ts', fallback: [] },
  '@/shared/lib/baseInfoSemanticContent': { sourceFile: 'src/shared/lib/baseInfoSemanticContent.ts', fallback: [] },
  '@/shared/lib/clientContext': { sourceFile: 'src/shared/lib/clientContext.ts', fallback: [] },
  '@/shared/lib/fieldNumericDateAlign': { sourceFile: 'src/shared/lib/fieldNumericDateAlign.ts', fallback: [] },
  '@/shared/lib/fileFieldUtils': { sourceFile: 'src/shared/lib/fileFieldUtils.ts', fallback: [] },
  '@/shared/lib/filterMatchLogic': { sourceFile: 'src/shared/lib/filterMatchLogic.ts', fallback: [] },
  '@/shared/lib/formatRecordEventValue': { sourceFile: 'src/shared/lib/formatRecordEventValue.ts', fallback: [] },
  '@/shared/lib/gridCellLines': { sourceFile: 'src/shared/lib/gridCellLines.ts', fallback: [] },
  '@/shared/lib/gridDateFormat': { sourceFile: 'src/shared/lib/gridDateFormat.ts', fallback: [] },
  '@/shared/lib/gridRowActions': { sourceFile: 'src/shared/lib/gridRowActions.ts', fallback: [] },
  '@/shared/lib/listPreferenceKeys': { sourceFile: 'src/shared/lib/listPreferenceKeys.ts', fallback: [] },
  '@/shared/lib/phoneContactLinks': { sourceFile: 'src/shared/lib/phoneContactLinks.ts', fallback: [] },
  '@/shared/lib/portalBrandCache': { sourceFile: 'src/shared/lib/portalBrandCache.ts', fallback: [] },
  '@/shared/lib/portalDocumentChrome': { sourceFile: 'src/shared/lib/portalDocumentChrome.ts', fallback: [] },
  '@/shared/lib/shellBrowserDocumentTitle': { sourceFile: 'src/shared/lib/shellBrowserDocumentTitle.ts', fallback: [] },
  '@/shared/lib/uiColorUtils': { sourceFile: 'src/shared/lib/uiColorUtils.ts', fallback: [] },
  '@/shared/lib/useToolbarFieldFiltersMode': { sourceFile: 'src/shared/lib/useToolbarFieldFiltersMode.ts', fallback: [] },
  '@/shared/lib/viewportTokens': { sourceFile: 'src/shared/lib/viewportTokens.ts', fallback: [] },
  '@/shared/profile/profileDisplayName': { sourceFile: 'src/shared/profile/profileDisplayName.ts', fallback: [] },
  '@/shared/routing/nestedEditorDeepLink': { sourceFile: 'src/shared/routing/nestedEditorDeepLink.ts', fallback: [] },
  '@/shared/routing/shellAnchorClick': { sourceFile: 'src/shared/routing/shellAnchorClick.ts', fallback: [] },
  '@/shared/ui/ActionTooltip': { sourceFile: 'src/shared/ui/ActionTooltip.tsx', fallback: [] },
  '@/shared/ui/ai-field-assist/AiAssistInput': { sourceFile: 'src/shared/ui/ai-field-assist/AiAssistInput.tsx', fallback: [] },
  '@/shared/ui/ai-field-assist/AiAssistTextarea': { sourceFile: 'src/shared/ui/ai-field-assist/AiAssistTextarea.tsx', fallback: [] },
  '@/shared/ui/ai-field-assist/ContextVocabSemanticEditDialog': { sourceFile: 'src/shared/ui/ai-field-assist/ContextVocabSemanticEditDialog.tsx', fallback: [] },
  '@/shared/ui/ai-field-assist/SemanticAssistTextarea': { sourceFile: 'src/shared/ui/ai-field-assist/SemanticAssistTextarea.tsx', fallback: [] },
  '@/shared/ui/AppButton': { sourceFile: 'src/shared/ui/AppButton.tsx', fallback: [] },
  '@/shared/ui/appFeedbackToast': { sourceFile: 'src/shared/ui/appFeedbackToast.ts', fallback: [] },
  '@/shared/ui/AppSurfaceBox': { sourceFile: 'src/shared/ui/AppSurfaceBox.tsx', fallback: [] },
  '@/shared/ui/AppTableGrid': { sourceFile: 'src/shared/ui/AppTableGrid.tsx', fallback: [] },
  '@/shared/ui/AppTableGridRouteLoading': { sourceFile: 'src/shared/ui/AppTableGridRouteLoading.tsx', fallback: [] },
  '@/shared/ui/AppToast': { sourceFile: 'src/shared/ui/AppToast.tsx', fallback: [] },
  '@/shared/ui/AtmosphereBackdrop': { sourceFile: 'src/shared/ui/AtmosphereBackdrop.tsx', fallback: [] },
  '@/shared/ui/AvatarWithCaption': { sourceFile: 'src/shared/ui/AvatarWithCaption.tsx', fallback: [] },
  '@/shared/ui/buttonSemantics': { sourceFile: 'src/shared/ui/buttonSemantics.ts', fallback: [] },
  '@/shared/ui/catalog/catalogInteractionApplied': { sourceFile: 'src/shared/ui/catalog/catalogInteractionApplied.ts', fallback: [] },
  '@/shared/ui/catalog/catalogInteractionState': { sourceFile: 'src/shared/ui/catalog/catalogInteractionState.ts', fallback: [] },
  '@/shared/ui/catalog/catalogSpecimenCode': { sourceFile: 'src/shared/ui/catalog/catalogSpecimenCode.ts', fallback: [] },
  '@/shared/ui/catalog/CatalogSpecimenInteractionLanes': { sourceFile: 'src/shared/ui/catalog/CatalogSpecimenInteractionLanes.tsx', fallback: [] },
  '@/shared/ui/ChatImageLightbox': { sourceFile: 'src/shared/ui/ChatImageLightbox.tsx', fallback: [] },
  '@/shared/ui/CircuitTraceField': { sourceFile: 'src/shared/ui/CircuitTraceField.tsx', fallback: [] },
  '@/shared/ui/CollapsibleFieldFilterPanel': { sourceFile: 'src/shared/ui/CollapsibleFieldFilterPanel.tsx', fallback: [] },
  '@/shared/ui/ConfirmDialogShell': { sourceFile: 'src/shared/ui/ConfirmDialogShell.tsx', fallback: [] },
  '@/shared/ui/CreateEditModalShell': { sourceFile: 'src/shared/ui/CreateEditModalShell.tsx', fallback: [] },
  '@/shared/ui/dialog': { sourceFile: 'src/shared/ui/dialog/index.ts', fallback: [] },
  '@/shared/ui/FieldRowsFilterStack': { sourceFile: 'src/shared/ui/FieldRowsFilterStack.tsx', fallback: [] },
  '@/shared/ui/file-media-input/FileMediaInput': { sourceFile: 'src/shared/ui/file-media-input/FileMediaInput.tsx', fallback: [] },
  '@/shared/ui/FilterPanelSection': { sourceFile: 'src/shared/ui/FilterPanelSection.tsx', fallback: [] },
  '@/shared/ui/FormChoiceFields': { sourceFile: 'src/shared/ui/FormChoiceFields.tsx', fallback: [] },
  '@/shared/ui/FormSection': { sourceFile: 'src/shared/ui/FormSection.tsx', fallback: [] },
  '@/shared/ui/GridCountBadgeButton': { sourceFile: 'src/shared/ui/GridCountBadgeButton.tsx', fallback: [] },
  '@/shared/ui/GridDualColumnHeader': { sourceFile: 'src/shared/ui/GridDualColumnHeader.tsx', fallback: [] },
  '@/shared/ui/GridStackedLinesCell': { sourceFile: 'src/shared/ui/GridStackedLinesCell.tsx', fallback: [] },
  '@/shared/ui/GridThreadAffordance': { sourceFile: 'src/shared/ui/GridThreadAffordance.tsx', fallback: [] },
  '@/shared/ui/GridTwoPaneCell': { sourceFile: 'src/shared/ui/GridTwoPaneCell.tsx', fallback: [] },
  '@/shared/ui/heroFieldChrome': { sourceFile: 'src/shared/ui/heroFieldChrome.ts', fallback: [] },
  '@/shared/ui/InlineBreadcrumbLinks': { sourceFile: 'src/shared/ui/InlineBreadcrumbLinks.tsx', fallback: [] },
  '@/shared/ui/MarkdownEditDialog': { sourceFile: 'src/shared/ui/MarkdownEditDialog.tsx', fallback: [] },
  '@/shared/ui/MarkdownPreview': { sourceFile: 'src/shared/ui/MarkdownPreview.tsx', fallback: [] },
  '@/shared/ui/NativeButton': { sourceFile: 'src/shared/ui/NativeButton.tsx', fallback: [] },
  '@/shared/ui/neutralTones': { sourceFile: 'src/shared/ui/neutralTones.ts', fallback: [] },
  '@/shared/ui/paletteHues': { sourceFile: 'src/shared/ui/paletteHues.ts', fallback: [] },
  '@/shared/ui/PhoneNumberDisplay': { sourceFile: 'src/shared/ui/PhoneNumberDisplay.tsx', fallback: [] },
  '@/shared/ui/QueryErrorPanel': { sourceFile: 'src/shared/ui/QueryErrorPanel.tsx', fallback: [] },
  '@/shared/ui/RecordForm': { sourceFile: 'src/shared/ui/RecordForm.tsx', fallback: [] },
  '@/shared/ui/recordSubjectTimeline': { sourceFile: 'src/shared/ui/recordSubjectTimeline/index.ts', fallback: [] },
  '@/shared/ui/SectionEmptyState': { sourceFile: 'src/shared/ui/SectionEmptyState.tsx', fallback: [] },
  '@/shared/ui/shell-foundation': { sourceFile: 'src/shared/ui/shell-foundation/index.ts', fallback: [] },
  '@/shared/ui/shell-foundation/ShellResponsiveDrawer': { sourceFile: 'src/shared/ui/shell-foundation/ShellResponsiveDrawer.tsx', fallback: [] },
  '@/shared/ui/shell/registeredPageToolbarFeedback': { sourceFile: 'src/shared/ui/shell/registeredPageToolbarFeedback.tsx', fallback: [] },
  '@/shared/ui/shell/ShellClientLink': { sourceFile: 'src/shared/ui/shell/ShellClientLink.tsx', fallback: [] },
  '@/shared/ui/shell/useShellNavigate': { sourceFile: 'src/shared/ui/shell/useShellNavigate.ts', fallback: [] },
  '@/shared/ui/SideHintTooltip': { sourceFile: 'src/shared/ui/SideHintTooltip.tsx', fallback: [] },
  '@/shared/ui/StatusChipWithNestedDate': { sourceFile: 'src/shared/ui/StatusChipWithNestedDate.tsx', fallback: [] },
  '@/shared/ui/StepWizardShell': { sourceFile: 'src/shared/ui/StepWizardShell.tsx', fallback: [] },
  '@/shared/ui/surfaceClasses': { sourceFile: 'src/shared/ui/surfaceClasses.ts', fallback: [] },
  '@/shared/ui/TechConstellation': { sourceFile: 'src/shared/ui/TechConstellation.tsx', fallback: [] },
  '@/shared/ui/ToolbarFieldFiltersModeToggle': { sourceFile: 'src/shared/ui/ToolbarFieldFiltersModeToggle.tsx', fallback: [] },
  '@/shared/ui/ToolbarFilterMultiSelect': { sourceFile: 'src/shared/ui/ToolbarFilterMultiSelect.tsx', fallback: [] },
  '@/shared/ui/ToolbarFilterSelect': { sourceFile: 'src/shared/ui/ToolbarFilterSelect.tsx', fallback: [] },
  '@/shared/ui/ToolbarFilterSelectMenu': { sourceFile: 'src/shared/ui/ToolbarFilterSelectMenu.tsx', fallback: [] },
  '@/shared/ui/ToolbarSearchInput': { sourceFile: 'src/shared/ui/ToolbarSearchInput.tsx', fallback: [] },
  '@/shared/ui/typographyRoles': { sourceFile: 'src/shared/ui/typographyRoles.ts', fallback: [] },
  '@/shared/ui/UiChip': { sourceFile: 'src/shared/ui/UiChip.tsx', fallback: [] },
  '@/shared/ui/UiImageUploadField': { sourceFile: 'src/shared/ui/UiImageUploadField.tsx', fallback: [] },
  '@/shared/ui/UiSegmentedControl': { sourceFile: 'src/shared/ui/UiSegmentedControl.tsx', fallback: [] },
  '@/shared/ui/UiSelectMenu': { sourceFile: 'src/shared/ui/UiSelectMenu.tsx', fallback: [] },
  '@/shared/ui/UiTooltip': { sourceFile: 'src/shared/ui/UiTooltip.tsx', fallback: [] },
  '@/shared/ui/userAdminPasswordModals': { sourceFile: 'src/shared/ui/userAdminPasswordModals.tsx', fallback: [] },
  '@/shared/ui/where-builder/whereBuilderModel': { sourceFile: 'src/shared/ui/where-builder/whereBuilderModel.ts', fallback: [] },
  '@/config/brandIconPack': { sourceFile: 'src/config/brandIconPack.ts', fallback: [] },
  '@/shared/api/contracts/package-manifest/verticalApp': { sourceFile: 'src/shared/api/contracts/package-manifest/verticalApp.ts', fallback: [] },
};

/**
 * Export names of every surface module, written by `build:app` beside the server bundle (#111). The
 * `@appendo/platform` tarball has no `src/`, so a platform running from it reads the names here.
 */
export const PACKAGE_UI_INTERNAL_EXPORTS_FILE = 'package-ui-internal-exports.json';

/** Export names read from the platform source, for `build:app` to ship. */
export function collectPackageUiInternalExportNames(): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(PACKAGE_UI_INTERNAL_SHIMS).map(([specifier, spec]) => [
      specifier,
      namedExportsFromSourceFile(spec.sourceFile, spec.fallback),
    ]),
  );
}

export function readShippedPackageUiInternalExportNames(
  cwd: string = process.cwd(),
  entryScript: string | undefined = process.argv[1],
): Record<string, string[]> {
  const dirs = [path.join(cwd, 'dist'), ...(entryScript ? [path.dirname(path.resolve(entryScript))] : [])];
  for (const dir of dirs) {
    const file = path.join(dir, PACKAGE_UI_INTERNAL_EXPORTS_FILE);
    if (!fs.existsSync(file)) continue;
    try {
      return JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, string[]>;
    } catch {
      return {};
    }
  }
  return {};
}

const SHIPPED_INTERNAL_EXPORT_NAMES = readShippedPackageUiInternalExportNames();

/** Names from the source barrel when the platform source is here, else the names shipped with the build. */
export function resolvePackageUiInternalExportNames(
  specifier: string,
  spec: { sourceFile: string; fallback: string[] },
  shipped: Record<string, string[]> = SHIPPED_INTERNAL_EXPORT_NAMES,
): string[] {
  const fromSource = namedExportsFromSourceFile(spec.sourceFile, []);
  const names = fromSource.length > 0 ? fromSource : (shipped[specifier] ?? []);
  return [...new Set([...names, ...spec.fallback])].sort();
}

const KNOWN_HEAVY_INTERNAL_MODULES: Record<string, string[]> = Object.fromEntries(
  Object.entries(PACKAGE_UI_INTERNAL_SHIMS).map(([specifier, spec]) => [
    specifier,
    resolvePackageUiInternalExportNames(specifier, spec),
  ]),
);

function buildInternalModuleShimSource(specifier: string, namedExports: string[]): string {
  const lines = [
    'const __runtime = globalThis.__APPENDO_PACKAGE_RUNTIME__;',
    `const __mod = __runtime?.AppInternalModules?.[${JSON.stringify(specifier)}];`,
    'if (!__mod) {',
    "  throw new Error('Package UI runtime is not initialized. Reload the app and try again.');",
    '}',
  ];
  if (namedExports.includes('default')) {
    lines.push('export default __mod.default;');
  }
  const valueExports = namedExports.filter((name) => name !== 'default');
  if (valueExports.length > 0) {
    lines.push(`export const {\n  ${valueExports.join(',\n  ')},\n} = __mod;`);
  }
  return lines.join('\n');
}

for (const [specifier, namedExports] of Object.entries(KNOWN_HEAVY_INTERNAL_MODULES)) {
  GLOBAL_MODULE_BY_SPECIFIER.set(specifier, buildInternalModuleShimSource(specifier, namedExports));
}

/**
 * Populate compile-time virtual module shims from source barrels only (no dynamic import).
 * Used by local package bundle refresh scripts where loading full `@/shared/ui` in Node fails on `.css`.
 */
export function bootstrapPackageUiCompileShimsFromSourceBarrels(): void {
  const AppInternalModules: Record<string, Record<string, unknown>> = {};
  for (const [specifier, spec] of Object.entries(PACKAGE_UI_INTERNAL_SHIMS)) {
    const names = namedExportsFromSourceFile(spec.sourceFile, spec.fallback);
    AppInternalModules[specifier] = Object.fromEntries(names.map((name) => [name, null]));
  }
  const current = globalThis.__APPENDO_PACKAGE_RUNTIME__ ?? {};
  globalThis.__APPENDO_PACKAGE_RUNTIME__ = {
    ...current,
    AppInternalModules: {
      ...current.AppInternalModules,
      ...AppInternalModules,
    },
  };
  syncPackageUiInternalShimsFromRuntime();
}

/** After `ensurePackageUiRuntime()`, refresh virtual shims so every live export from heavy internal barrels resolves at compile time. */
function syncPackageUiInternalShimsFromRuntime(): void {
  const runtime = globalThis.__APPENDO_PACKAGE_RUNTIME__;
  const modules = runtime?.AppInternalModules;
  if (!modules) {
    return;
  }
  for (const specifier of Object.keys(PACKAGE_UI_INTERNAL_SHIMS)) {
    const mod = modules[specifier];
    if (!mod || typeof mod !== 'object') {
      continue;
    }
    const namedExports = Object.keys(mod)
      .filter((key) => key !== '__esModule')
      .sort();
    if (namedExports.length === 0) {
      continue;
    }
    GLOBAL_MODULE_BY_SPECIFIER.set(specifier, buildInternalModuleShimSource(specifier, namedExports));
  }
}

function buildHeavyInternalShimPathIndex(): Map<string, PackageUiInternalModuleSpecifier> {
  const index = new Map<string, PackageUiInternalModuleSpecifier>();
  const projectRoot = process.cwd();
  for (const [specifier, spec] of Object.entries(PACKAGE_UI_INTERNAL_SHIMS)) {
    const absPath = path.resolve(projectRoot, spec.sourceFile);
    index.set(path.normalize(absPath), specifier);
    if (/[/\\]index\.[cm]?[jt]sx?$/i.test(spec.sourceFile)) {
      index.set(path.normalize(path.dirname(absPath)), specifier);
    }
  }
  return index;
}

const HEAVY_INTERNAL_SHIM_PATHS = buildHeavyInternalShimPathIndex();

function resolveAppImportFromAlias(specifier: string): string | null {
  return resolveSrcAliasImportToFile(specifier);
}

function resolveExistingModulePath(basePath: string): string | null {
  const extensions = ['', '.tsx', '.ts', '.jsx', '.js'];
  for (const ext of extensions) {
    const candidate = ext ? `${basePath}${ext}` : basePath;
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) {
      return path.normalize(candidate);
    }
  }
  if (fs.existsSync(basePath) && fs.statSync(basePath).isDirectory()) {
    for (const ext of ['.tsx', '.ts', '.jsx', '.js']) {
      const indexCandidate = path.join(basePath, `index${ext}`);
      if (fs.existsSync(indexCandidate)) {
        return path.normalize(indexCandidate);
      }
    }
    return path.normalize(basePath);
  }
  return null;
}

function shimSpecifierForResolvedPath(resolvedPath: string): PackageUiInternalModuleSpecifier | undefined {
  return HEAVY_INTERNAL_SHIM_PATHS.get(path.normalize(resolvedPath));
}

let packageUiSrcRootOverride: string | undefined;

/** Tests and the deploy precompile set this to the real `src` directory. */
export function usePackageUiSrcRoot(root: string | undefined): void {
  packageUiSrcRootOverride = root;
}

function isPackageUiSrcRoot(dir: string): boolean {
  return fs.existsSync(path.join(dir, 'features')) || fs.existsSync(path.join(dir, 'domain'));
}

/**
 * Dev checkouts keep sources at `<root>/src`. Copy-only releases keep them at `<root>/source/src`.
 * The package UI compiler used to join `process.cwd()` with `src`, which misses the release layout.
 */
export function resolvePackageUiSrcRoot(start = process.cwd()): string {
  if (packageUiSrcRootOverride) return packageUiSrcRootOverride;
  let dir = path.resolve(start);
  for (let depth = 0; depth < 8; depth += 1) {
    const direct = path.join(dir, 'src');
    const nested = path.join(dir, 'source', 'src');
    if (isPackageUiSrcRoot(direct)) return direct;
    if (isPackageUiSrcRoot(nested)) return nested;
    const parent = path.dirname(dir);
    if (parent === dir) break;
    dir = parent;
  }
  return path.join(path.resolve(start), 'src');
}

function resolveSrcAliasImportToFile(aliasPath: string): string | null {
  if (!aliasPath.startsWith('@/')) {
    return null;
  }
  const basePath = path.join(resolvePackageUiSrcRoot(), aliasPath.slice(2));
  return resolveExistingModulePath(basePath);
}

const COMPILE_CACHE_EPOCH = 13;
const compileCache = new Map<string, { epoch: number; inputs: Record<string, number>; code: string }>();

export function clearPackageUiCompileCache(): void {
  compileCache.clear();
}

function collectInputMtimes(metafile: esbuild.Metafile | undefined): Record<string, number> {
  const inputs: Record<string, number> = {};
  if (!metafile) {
    return inputs;
  }
  for (const file of Object.keys(metafile.inputs)) {
    const absPath = path.resolve(file);
    try {
      inputs[absPath] = fs.statSync(absPath).mtimeMs;
    } catch {
      // Missing inputs invalidate on the next lookup.
    }
  }
  return inputs;
}

function isCompileCacheFresh(epoch: number, inputs: Record<string, number>): boolean {
  if (epoch !== COMPILE_CACHE_EPOCH || Object.keys(inputs).length === 0) {
    return false;
  }
  for (const [file, mtimeMs] of Object.entries(inputs)) {
    try {
      if (fs.statSync(file).mtimeMs !== mtimeMs) {
        return false;
      }
    } catch {
      return false;
    }
  }
  return true;
}

function createPackageUiCssInjectPlugin(): esbuild.Plugin {
  return {
    name: 'appendo-package-ui-css-inject',
    setup(build) {
      build.onLoad({ filter: /\.css$/ }, (args) => {
        const css = fs.readFileSync(args.path, 'utf8');
        const id = `pkg-css-${createHash('sha1').update(args.path).digest('hex').slice(0, 12)}`;
        return {
          loader: 'js',
          contents: [
            `const id = ${JSON.stringify(id)};`,
            'if (typeof document !== "undefined" && !document.getElementById(id)) {',
            '  const el = document.createElement("style");',
            '  el.id = id;',
            `  el.textContent = ${JSON.stringify(css)};`,
            '  document.head.appendChild(el);',
            '}',
            'export default {};',
          ].join('\n'),
        };
      });
    },
  };
}

function createPackageUiAliasPlugin(): esbuild.Plugin {
  return {
    name: 'appendo-package-ui-alias',
    setup(build) {
      build.onResolve({ filter: /^\.{1,2}\// }, (args) => {
        const resolved = resolveExistingModulePath(path.resolve(args.resolveDir, args.path));
        if (!resolved) {
          return undefined;
        }
        const specifier = shimSpecifierForResolvedPath(resolved);
        if (!specifier) {
          return undefined;
        }
        return { path: specifier, namespace: PACKAGE_UI_GLOBAL_NS };
      });

      // A package built with `appendo-platform build` keeps platform imports as appendo-ui-host:@/x (#111).
      build.onResolve({ filter: /^appendo-ui-host:/ }, (args) => {
        const specifier = args.path.slice('appendo-ui-host:'.length).replace(/\.(tsx?|jsx?)$/, '');
        if (specifier in KNOWN_HEAVY_INTERNAL_MODULES) {
          return { path: specifier, namespace: PACKAGE_UI_GLOBAL_NS };
        }
        return { errors: [{ text: `"${specifier}" is not on the package UI surface (PACKAGE_UI_INTERNAL_MODULE_SPECIFIERS).` }] };
      });

      build.onResolve({ filter: /^@\// }, (args) => {
        if (args.path in KNOWN_HEAVY_INTERNAL_MODULES) {
          return { path: args.path, namespace: PACKAGE_UI_GLOBAL_NS };
        }

        const resolved = resolveSrcAliasImportToFile(args.path);
        if (resolved) {
          const shimSpecifier = shimSpecifierForResolvedPath(resolved);
          if (shimSpecifier) {
            return { path: shimSpecifier, namespace: PACKAGE_UI_GLOBAL_NS };
          }
          return { path: resolved };
        }

        return { path: path.join(resolvePackageUiSrcRoot(), args.path.slice(2)) };
      });
    },
  };
}

function createPackageUiGlobalReactPlugin(): esbuild.Plugin {
  return {
    name: 'appendo-package-ui-globals',
    setup(build) {
      build.onResolve({ filter: /^(react(?:\/jsx(?:-dev)?-runtime)?|react-dom|react-router-dom|@heroui\/react|@tanstack\/react-query|lucide-react(?:\/.*)?)$/ }, (args) => ({
        path: args.path.startsWith('lucide-react') ? 'lucide-react' : args.path,
        namespace: PACKAGE_UI_GLOBAL_NS,
      }));

      build.onLoad({ filter: /.*/, namespace: PACKAGE_UI_GLOBAL_NS }, (args) => {
        const contents = GLOBAL_MODULE_BY_SPECIFIER.get(args.path);
        if (!contents) {
          return {
            errors: [{ text: `Unsupported package UI global module "${args.path}".` }],
          };
        }
        return { contents, loader: 'js' };
      });
    },
  };
}

export async function compilePackageUiModuleSource(
  source: string,
  options: { entryPath: string; resolveDir: string },
): Promise<string> {
  const compiled = await compilePackageUiModuleSourceDetailed(source, options);
  return compiled.code;
}

/** Bundle text plus the files esbuild read. Pack caching hashes those files. */
export async function compilePackageUiModuleSourceDetailed(
  source: string,
  options: { entryPath: string; resolveDir: string },
): Promise<{ code: string; inputFiles: string[] }> {
  const compiled = await compilePackageUiModuleSourceWithInputs(source, options);
  return {
    code: compiled.code,
    inputFiles: Object.keys(compiled.inputs),
  };
}

async function compilePackageUiModuleSourceWithInputs(
  source: string,
  options: { entryPath: string; resolveDir: string },
): Promise<{ code: string; inputs: Record<string, number> }> {
  await ensureLibraryGlobalModulesReady();

  const prepared = rewriteDefaultReExportFromNamedOnlyModule(
    ensurePackageUiModuleDefaultExport(source),
    (importPath) => {
      const resolved = resolveAppImportFromAlias(importPath);
      if (!resolved) {
        return null;
      }
      try {
        return fs.readFileSync(resolved, 'utf8');
      } catch {
        return null;
      }
    },
  );
  const loader = options.entryPath.endsWith('.tsx')
    ? 'tsx'
    : options.entryPath.endsWith('.ts')
      ? 'ts'
      : 'js';

  const result = await esbuild.build({
    stdin: {
      contents: prepared,
      loader,
      resolveDir: options.resolveDir,
      sourcefile: path.basename(options.entryPath),
    },
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    jsx: 'automatic',
    write: false,
    metafile: true,
    // Package modules load via blob URL (not Vite); `import.meta.env` is otherwise undefined at runtime.
    define: {
      'import.meta.env.DEV': 'false',
      'import.meta.env.PROD': 'true',
      'import.meta.env.MODE': '"production"',
    },
    // Font files stay empty (binary @font-face). CSS is inlined as a style tag so
    // package widgets can ship their own stylesheet.
    loader: {
      '.woff': 'empty',
      '.woff2': 'empty',
      '.ttf': 'empty',
      '.eot': 'empty',
      '.otf': 'empty',
      '.wasm': 'empty',
      '.png': 'dataurl',
      '.jpg': 'dataurl',
      '.jpeg': 'dataurl',
      '.gif': 'dataurl',
      '.webp': 'dataurl',
      '.svg': 'dataurl',
    },
    plugins: [
      createPackageUiCssInjectPlugin(),
      createPackageUiAliasPlugin(),
      createPackageUiGlobalReactPlugin(),
    ],
    nodePaths: [path.join(process.cwd(), 'packages-storage', 'libs', 'node_modules')],
  });

  const output = result.outputFiles[0]?.text;
  if (!output) {
    throw new Error('Package UI module compilation produced no output.');
  }

  return {
    code: output,
    inputs: collectInputMtimes(result.metafile),
  };
}

export async function compilePackageUiModuleFile(
  absPath: string,
  mtimeMs: number,
): Promise<string> {
  const cacheKey = absPath;
  const cached = compileCache.get(cacheKey);
  if (cached && isCompileCacheFresh(cached.epoch, cached.inputs)) {
    return cached.code;
  }

  const source = fs.readFileSync(absPath, 'utf8');
  const prebuilt = unwrapPackageUiPrebuiltModule(source);
  if (prebuilt) {
    const fileMtimeMs = mtimeMs || fs.statSync(absPath).mtimeMs;
    compileCache.set(cacheKey, { epoch: COMPILE_CACHE_EPOCH, inputs: { [absPath]: fileMtimeMs }, code: prebuilt });
    return prebuilt;
  }

  const compiled = await compilePackageUiModuleSourceWithInputs(source, {
    entryPath: absPath,
    resolveDir: path.dirname(absPath),
  });
  compileCache.set(cacheKey, { epoch: COMPILE_CACHE_EPOCH, inputs: compiled.inputs, code: compiled.code });
  return compiled.code;
}
