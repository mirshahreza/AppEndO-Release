import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Image as ImageIcon, Loader2, Pencil, X, XCircle } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { formatDeleteErrorMessage } from '../../api/mutationErrorMessage';
import { AppButton } from '../AppButton';
import { ConfirmDialogShell } from '../ConfirmDialogShell';
import { CreateEditModalShell } from '../CreateEditModalShell';
import {
  canvasToFile,
  dataUrlToCanvas,
  extensionForMime,
  resolveExportQuality,
  type ImageEditorExportFormat,
} from '../../lib/imageEditor';
import { ImageEditorAiPanel } from './ImageEditorAiPanel';
import {
  ImageEditorCanvas,
  ImageEditorHistoryRail,
  ImageEditorToolsRail,
} from './ImageEditorPanels';
import { useAiSettingsQuery } from '../../api/queries/aiModels';
import { isAiGloballyEnabled } from '../../lib/aiAccess';
import { useImageEditorState, type ImageEditorTool } from './useImageEditorState';
import { DIALOG_DEEP_NESTED_BACKDROP_Z_CLASS } from '../surfaceClasses';

export type ImageEditorModalProps = {
  open: boolean;
  title?: string;
  initialSrc: string;
  initialFileName?: string;
  exportFormat?: ImageEditorExportFormat;
  exportQuality?: number;
  enableAiPanel?: boolean;
  onClose: () => void;
  onConfirm: (file: File) => void | Promise<void>;
  onReplaceImage?: (dataUrl: string, fileName: string) => void;
};

export const ImageEditorModal: React.FC<ImageEditorModalProps> = ({
  open,
  title,
  initialSrc,
  initialFileName = 'image.jpg',
  exportFormat = 'image/jpeg',
  exportQuality = 82,
  enableAiPanel = true,
  onClose,
  onConfirm,
  onReplaceImage,
}) => {
  const t = useOptionalCultureT();
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pendingEditsPrompt, setPendingEditsPrompt] = useState(false);
  const editor = useImageEditorState(initialSrc);
  const aiSettingsQuery = useAiSettingsQuery({ enabled: open && enableAiPanel });

  useLayoutEffect(() => {
    if (!open) return;
    editor.resetFromDataUrl(initialSrc);
    setExpanded(false);
    setError(null);
    setPendingEditsPrompt(false);
  }, [initialSrc, open]);

  useEffect(() => {
    if (editor.activeTool === 'resize') {
      editor.initResizeFromImage().catch(() => setError(t('imageEditor.editFailed')));
    }
  }, [editor.activeTool, editor.currentDataUrl]);

  /** Canvas work can fail (unreadable or cross-origin image); say so instead of doing nothing. */
  const runEdit = (edit: Promise<unknown>) => {
    setError(null);
    void edit.catch(() => setError(t('imageEditor.editFailed')));
  };

  const handleSelectTool = (tool: ImageEditorTool) => {
    editor.setActiveTool(tool);
    editor.setCropRect(null);
  };

  const handleTextFontSizeChange = (value: string) => {
    editor.setTextFontSize(Math.max(8, Math.min(120, Number.parseInt(value, 10) || 8)));
  };

  const handleResizeWidthChange = (value: string) => {
    const width = Math.max(1, Number.parseInt(value, 10) || 1);
    editor.setResizeWidth(width);
    if (editor.lockAspectRatio && editor.resizeHeight > 0 && editor.resizeWidth > 0) {
      const ratio = editor.resizeHeight / editor.resizeWidth;
      editor.setResizeHeight(Math.max(1, Math.round(width * ratio)));
    }
  };

  const handleResizeHeightChange = (value: string) => {
    const height = Math.max(1, Number.parseInt(value, 10) || 1);
    editor.setResizeHeight(height);
    if (editor.lockAspectRatio && editor.resizeHeight > 0 && editor.resizeWidth > 0) {
      const ratio = editor.resizeWidth / editor.resizeHeight;
      editor.setResizeWidth(Math.max(1, Math.round(height * ratio)));
    }
  };

  const handleResizeDimensionsChange = (width: number, height: number) => {
    editor.setResizeWidth(width);
    editor.setResizeHeight(height);
  };

  const handleCancelResize = () => {
    editor.discardPendingEdits();
  };

  const handleCancelCrop = () => {
    editor.discardPendingEdits();
  };

  const exportDataUrl = async (dataUrl: string) => {
    const canvas = await dataUrlToCanvas(dataUrl);
    const extension = extensionForMime(exportFormat);
    const baseName = initialFileName.replace(/\.[^.]+$/, '') || 'image';
    return canvasToFile(
      canvas,
      `${baseName}.${extension}`,
      exportFormat,
      resolveExportQuality(exportFormat, exportQuality),
    );
  };

  const handleConfirm = async () => {
    setIsSaving(true);
    setError(null);
    try {
      const file = await exportDataUrl(editor.currentDataUrl);
      await onConfirm(file);
      onClose();
    } catch (saveError) {
      setError(formatDeleteErrorMessage(saveError, t, 'imageEditor.saveFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleApplyPendingEdits = async (): Promise<string> => editor.applyPendingToolEdits();

  const handleFooterApplyClick = () => {
    if (!editor.canFooterApply) return;
    if (editor.hasPendingToolEdits) {
      setPendingEditsPrompt(true);
      return;
    }
    void handleConfirm();
  };

  const handleApplyPendingAndSave = async () => {
    setPendingEditsPrompt(false);
    setIsSaving(true);
    setError(null);
    try {
      const dataUrl = await handleApplyPendingEdits();
      const file = await exportDataUrl(dataUrl);
      await onConfirm(file);
      onClose();
    } catch (saveError) {
      setError(formatDeleteErrorMessage(saveError, t, 'imageEditor.saveFailed'));
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveWithoutPendingEdits = async () => {
    setPendingEditsPrompt(false);
    editor.discardPendingEdits();
    await handleConfirm();
  };

  const handleUploadSelected = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    const objectUrl = URL.createObjectURL(file);
    setError(null);
    try {
      // Read it first, so a broken file never replaces the image being edited.
      await dataUrlToCanvas(objectUrl);
      editor.resetFromDataUrl(objectUrl, file.name);
      onReplaceImage?.(objectUrl, file.name);
    } catch {
      URL.revokeObjectURL(objectUrl);
      setError(t('imageEditor.uploadFailed'));
    }
  };

  const showHistory = !expanded;
  const showAi = enableAiPanel
    && isAiGloballyEnabled(aiSettingsQuery.data?.enabled)
    && !expanded;

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <CreateEditModalShell
      title={title ?? t('imageEditor.title')}
      icon={<ImageIcon />}
      size="maximized"
      onClose={onClose}
      closeDisabled={isSaving}
      onBackdropClick={onClose}
      backdropClassName={`!${DIALOG_DEEP_NESTED_BACKDROP_Z_CLASS}`}
      bodyOuterClassName="flex-1 min-h-0 overflow-hidden"
      bodyClassName="!p-0 !bg-slate-100 flex flex-col min-h-0 h-full"
      footerClassName="!mt-0"
      footer={(
        <>
          {error ? <p role="alert" className="me-auto text-xs font-semibold text-rose-600"><bdi>{error}</bdi></p> : null}
          <AppButton intent="cancel" onClick={onClose} disabled={isSaving}>
            <X className="h-3.5 w-3.5" aria-hidden />
            {t('actions.cancel')}
          </AppButton>
          <AppButton
            intent="primary"
            onClick={() => void handleFooterApplyClick()}
            disabled={isSaving || !editor.canFooterApply}
          >
            {isSaving
              ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
              : <Check className="h-3.5 w-3.5" aria-hidden />}
            {t(isSaving ? 'actions.saving' : 'actions.apply')}
          </AppButton>
        </>
      )}
    >
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex min-h-0 flex-1">
          <ImageEditorToolsRail
            previewSrc={editor.currentDataUrl}
            activeTool={editor.activeTool}
            onSelectTool={handleSelectTool}
            onUpload={() => uploadInputRef.current?.click()}
            onRotate={() => runEdit(editor.applyRotate(90))}
            onFlipHorizontal={() => runEdit(editor.applyFlip(true))}
            onFlipVertical={() => runEdit(editor.applyFlip(false))}
            expanded={expanded}
            onToggleExpanded={() => setExpanded((value) => !value)}
          />

          {showHistory ? (
            <ImageEditorHistoryRail
              items={editor.historyItems}
              activeIndex={editor.index}
              onSelect={editor.jumpToHistory}
            />
          ) : null}

          <ImageEditorCanvas
            dataUrl={editor.currentDataUrl}
            activeTool={editor.activeTool}
            cropRect={editor.cropRect}
            onCropRectChange={editor.setCropRect}
            onApplyCrop={(rect) => runEdit(editor.applyCrop(rect))}
            onCancelCrop={handleCancelCrop}
            resizeWidth={editor.resizeWidth}
            resizeHeight={editor.resizeHeight}
            lockAspectRatio={editor.lockAspectRatio}
            onResizeWidthChange={handleResizeWidthChange}
            onResizeHeightChange={handleResizeHeightChange}
            onLockAspectRatioChange={editor.setLockAspectRatio}
            onResizeDimensionsChange={handleResizeDimensionsChange}
            onApplyResize={() => runEdit(editor.applyResize(editor.resizeWidth, editor.resizeHeight))}
            onCancelResize={handleCancelResize}
            expanded={expanded}
            strokeColor={editor.strokeColor}
            strokeWidth={editor.strokeWidth}
            strokeLineStyle={editor.strokeLineStyle}
            textFontSize={editor.textFontSize}
            onStrokeColorChange={editor.setStrokeColor}
            onStrokeWidthChange={editor.setStrokeWidth}
            onStrokeLineStyleChange={editor.setStrokeLineStyle}
            onTextFontSizeChange={handleTextFontSizeChange}
            onDrawLine={(from, to) => runEdit(editor.applyDrawLine(from, to))}
            onDrawRectangle={(rect) => runEdit(editor.applyDrawRectangle(rect))}
            onDrawEllipse={(rect) => runEdit(editor.applyDrawEllipse(rect))}
            onDrawText={(point, text) => runEdit(editor.applyDrawText(point, text))}
          />

          {showAi ? (
            <ImageEditorAiPanel
              currentDataUrl={editor.currentDataUrl}
              onApplyImage={editor.pushFromDataUrl}
            />
          ) : null}
        </div>
      </div>

      <input
        ref={uploadInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => void handleUploadSelected(event)}
      />

      <ConfirmDialogShell
        open={pendingEditsPrompt}
        title={t('imageEditor.pending.title')}
        tone="default"
        size="xl"
        onClose={() => setPendingEditsPrompt(false)}
        backdropClassName="!z-[140]"
        footer={(
          <>
            <AppButton
              intent="cancel"
              className="shrink-0 whitespace-nowrap"
              onClick={() => setPendingEditsPrompt(false)}
              disabled={isSaving}
            >
              <Pencil className="h-3.5 w-3.5" />
              {t('imageEditor.pending.keepEditing')}
            </AppButton>
            <AppButton
              intent="secondary"
              className="shrink-0 whitespace-nowrap"
              onClick={() => void handleSaveWithoutPendingEdits()}
              disabled={isSaving}
            >
              <XCircle className="h-3.5 w-3.5" />
              {t('imageEditor.pending.saveWithout')}
            </AppButton>
            <AppButton
              intent="primary"
              className="shrink-0 whitespace-nowrap"
              onClick={() => void handleApplyPendingAndSave()}
              disabled={isSaving}
            >
              <Check className="h-3.5 w-3.5" />
              {t('imageEditor.pending.applyAndSave')}
            </AppButton>
          </>
        )}
      >
        <p className="text-sm text-slate-600">
          {t(editor.hasPendingCrop ? 'imageEditor.pending.crop' : 'imageEditor.pending.resize')}
        </p>
      </ConfirmDialogShell>
    </CreateEditModalShell>,
    document.body,
  );
};
