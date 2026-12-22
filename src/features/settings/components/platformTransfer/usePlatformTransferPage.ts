import { useCallback, useMemo, useRef, useState } from 'react';
import {
  useExportPlatformTransferMutation,
  useImportPlatformTransferMutation,
  usePlatformTransferCatalogQuery,
  downloadPlatformTransferBundle,
} from '../../../../shared/api/queries/platformTransfer';
import { useCulture } from '../../../../core/culture/CultureContext';
import { formatDeleteErrorMessage } from '../../../../shared/api/mutationErrorMessage';
import { interpolateOperationsTemplate } from '../../../../shared/operations/operationsI18n';
import {
  PLATFORM_TRANSFER_GROUP_LABELS,
  defaultPlatformTransferSelection,
  isPlatformTransferSectionKey,
  type PlatformTransferBundle,
  type PlatformTransferCatalogEntry,
  type PlatformTransferGroupId,
  type PlatformTransferSectionKey,
} from '../../../../shared/api/contracts/settings/platformTransfer';

type PlatformTransferMode = 'export' | 'import';

export function usePlatformTransferPage() {
  const { t, locale } = useCulture();
  const catalogQuery = usePlatformTransferCatalogQuery();
  const exportMutation = useExportPlatformTransferMutation();
  const importMutation = useImportPlatformTransferMutation();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [mode, setMode] = useState<PlatformTransferMode>('export');
  const [selectedKeys, setSelectedKeys] = useState<PlatformTransferSectionKey[]>(defaultPlatformTransferSelection);
  const [pendingBundle, setPendingBundle] = useState<PlatformTransferBundle | null>(null);
  const [importFileName, setImportFileName] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const catalog = catalogQuery.data ?? [];
  const catalogByGroup = useMemo(() => {
    const groups = new Map<PlatformTransferGroupId, PlatformTransferCatalogEntry[]>();
    for (const entry of catalog) {
      const current = groups.get(entry.group) ?? [];
      current.push(entry);
      groups.set(entry.group, current);
    }
    return groups;
  }, [catalog]);

  const selectedSet = useMemo(() => new Set(selectedKeys), [selectedKeys]);

  const toggleKey = useCallback((key: PlatformTransferSectionKey, checked: boolean) => {
    setSelectedKeys((current) => {
      if (checked) {
        return current.includes(key) ? current : [...current, key];
      }
      return current.filter((item) => item !== key);
    });
  }, []);

  const selectDefaults = useCallback(() => {
    setSelectedKeys(defaultPlatformTransferSelection());
  }, []);

  const clearSelection = useCallback(() => {
    setSelectedKeys([]);
  }, []);

  const handleExport = useCallback(async () => {
    setErrorMessage(null);
    setStatusMessage(null);
    if (selectedKeys.length === 0) {
      setErrorMessage(t('platformTransfer.exportNothing'));
      return;
    }

    try {
      const bundle = await exportMutation.mutateAsync(selectedKeys);
      downloadPlatformTransferBundle(bundle);
      setStatusMessage(interpolateOperationsTemplate(t('platformTransfer.exportDone'), {
        count: selectedKeys.length.toLocaleString(locale),
      }));
    } catch (error) {
      setErrorMessage(formatDeleteErrorMessage(error, t, 'platformTransfer.exportFailed'));
    }
  }, [exportMutation, locale, selectedKeys, t]);

  const parseBundleFile = useCallback(async (file: File) => {
    setErrorMessage(null);
    setStatusMessage(null);

    const text = await file.text();
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      setErrorMessage(t('platformTransfer.fileInvalid'));
      return;
    }

    if (!parsed || typeof parsed !== 'object') {
      setErrorMessage(t('platformTransfer.fileInvalid'));
      return;
    }

    const bundle = parsed as PlatformTransferBundle;
    if (bundle.version !== 1 || !bundle.sections || typeof bundle.sections !== 'object') {
      setErrorMessage(t('platformTransfer.fileInvalid'));
      return;
    }

    const bundleKeys = Object.keys(bundle.sections).filter(isPlatformTransferSectionKey);
    if (bundleKeys.length === 0) {
      setErrorMessage(t('platformTransfer.fileEmpty'));
      return;
    }

    setPendingBundle(bundle);
    setImportFileName(file.name);
    setSelectedKeys((current) => {
      const intersection = current.filter((key) => bundleKeys.includes(key));
      return intersection.length > 0 ? intersection : bundleKeys;
    });
    setMode('import');
    setStatusMessage(interpolateOperationsTemplate(t('platformTransfer.fileLoaded'), {
      fileName: `\u2068${file.name}\u2069`,
      count: bundleKeys.length.toLocaleString(locale),
    }));
  }, [locale, t]);

  const cancelImport = useCallback(() => {
    setPendingBundle(null);
    setImportFileName(null);
    setErrorMessage(null);
    setStatusMessage(null);
    setSelectedKeys(defaultPlatformTransferSelection());
  }, []);

  const clearImportError = useCallback(() => setImportError(null), []);

  /** Returns true when the import finished; a failure is kept in `importError` for the confirm dialog. */
  const handleImport = useCallback(async (): Promise<boolean> => {
    setErrorMessage(null);
    setStatusMessage(null);
    setImportError(null);

    if (!pendingBundle || selectedKeys.length === 0) {
      setImportError(t('platformTransfer.importNothing'));
      return false;
    }

    try {
      const result = await importMutation.mutateAsync({
        sections: selectedKeys,
        bundle: pendingBundle,
      });
      setStatusMessage(interpolateOperationsTemplate(t('platformTransfer.importDone'), {
        count: result.imported.length.toLocaleString(locale),
      }));
      setPendingBundle(null);
      setImportFileName(null);
      return true;
    } catch (error) {
      setImportError(formatDeleteErrorMessage(error, t, 'platformTransfer.importFailed'));
      return false;
    }
  }, [importMutation, locale, pendingBundle, selectedKeys, t]);

  const bundleSectionKeys = useMemo(
    () => (pendingBundle ? Object.keys(pendingBundle.sections).filter(isPlatformTransferSectionKey) : []),
    [pendingBundle],
  );

  const hasSensitiveSelection = useMemo(
    () => selectedKeys.some((key) => catalog.find((entry) => entry.key === key)?.sensitive),
    [catalog, selectedKeys],
  );

  const importPreviewEntries = useMemo(
    () => bundleSectionKeys
      .map((key) => catalog.find((entry) => entry.key === key))
      .filter((entry): entry is PlatformTransferCatalogEntry => entry != null),
    [bundleSectionKeys, catalog],
  );

  const hasSensitiveImport = useMemo(
    () => importPreviewEntries.some((entry) => entry.sensitive),
    [importPreviewEntries],
  );

  return {
    mode,
    setMode,
    catalog,
    catalogByGroup,
    groupLabels: PLATFORM_TRANSFER_GROUP_LABELS,
    selectedSet,
    selectedCount: selectedKeys.length,
    toggleKey,
    selectDefaults,
    clearSelection,
    handleExport,
    handleImport,
    cancelImport,
    parseBundleFile,
    fileInputRef,
    pendingBundle,
    importFileName,
    bundleSectionKeys,
    hasSensitiveSelection,
    importPreviewEntries,
    hasSensitiveImport,
    statusMessage,
    errorMessage,
    importError,
    clearImportError,
    isLoading: catalogQuery.isLoading,
    isExporting: exportMutation.isPending,
    isImporting: importMutation.isPending,
  };
}

type PlatformTransferPageModel = ReturnType<typeof usePlatformTransferPage>;
