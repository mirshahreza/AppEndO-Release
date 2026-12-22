import React, { useMemo, useRef } from 'react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { interpolateOperationsTemplate } from '../../operations/operationsI18n';
import { postUiContextAssist } from '../useUiContextAssistSend';
import { ensureDataUrlForAiEdit } from '../../lib/imageEditor';
import { tryLocalImageEditPrompt } from '../../lib/imageEditorLocalPrompt';
import { isAiModelImageEditorOutputCapable } from '../../api/contracts/ai/constants';
import { useAvailableAiModelsQuery } from '../../api/queries/aiModels';
import { UiContextChatPanel, type UiContextChatSendRequest } from '../UiContextChatPanel';
import { WORKSPACE_SPLIT_PANEL_KEYS } from '../workspaceSplitStorage';

type ImageEditorAiPanelProps = {
  currentDataUrl: string;
  onApplyImage: (dataUrl: string, label: string) => void;
};

export const ImageEditorAiPanel: React.FC<ImageEditorAiPanelProps> = ({
  currentDataUrl,
  onApplyImage,
}) => {
  const t = useOptionalCultureT();
  const modelsQuery = useAvailableAiModelsQuery();
  const currentDataUrlRef = useRef(currentDataUrl);
  currentDataUrlRef.current = currentDataUrl;
  const onApplyImageRef = useRef(onApplyImage);
  onApplyImageRef.current = onApplyImage;

  const outputModels = useMemo(
    () => (modelsQuery.data?.models ?? []).filter((model) => isAiModelImageEditorOutputCapable(model)),
    [modelsQuery.data?.models],
  );

  const handleSend = async ({ prompt, modelId, history }: UiContextChatSendRequest) => {
    const localEdit = await tryLocalImageEditPrompt(prompt, currentDataUrlRef.current);
    if (localEdit) {
      onApplyImageRef.current(localEdit.dataUrl, localEdit.label);
      return { text: interpolateOperationsTemplate(t('imageEditor.ai.applied'), { label: localEdit.label }) };
    }

    const imageDataUrl = await ensureDataUrlForAiEdit(currentDataUrlRef.current);
    const data = await postUiContextAssist(
      '/api/ai/image/edit',
      {
        prompt,
        imageDataUrl,
        modelId,
        history,
      },
      t('imageEditor.ai.failed'),
    );

    const edit = data as {
      text?: string;
      imageDataUrl?: string | null;
    };

    if (edit.imageDataUrl) {
      onApplyImageRef.current(edit.imageDataUrl, t('imageEditor.history.aiEdit'));
      return {
        text: interpolateOperationsTemplate(t('imageEditor.ai.applied'), { label: t('imageEditor.history.aiEdit') }),
      };
    }

    const noImageText = t('imageEditor.ai.noImage');
    const fallbackText = edit.text?.trim();
    return { text: fallbackText ? `${noImageText}\n\n${fallbackText}` : noImageText };
  };

  return (
    <UiContextChatPanel
      welcomeText={t('imageEditor.ai.welcome')}
      placeholder={t('imageEditor.ai.placeholder')}
      sendingLabel={t('imageEditor.ai.sending')}
      promptAriaLabel={t('imageEditor.ai.prompt')}
      models={outputModels.map((model) => ({ id: model.id, name: model.name }))}
      defaultModelId={modelsQuery.data?.defaultModelId}
      modelsLoading={modelsQuery.isLoading}
      aiEnabled={modelsQuery.data?.enabled ?? false}
      emptyModelsBanner={t('imageEditor.ai.noModels')}
      panelKey={WORKSPACE_SPLIT_PANEL_KEYS.imageEditorAiPanel}
      sessionHistory={false}
      onSend={handleSend}
    />
  );
};
