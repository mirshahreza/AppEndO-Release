import React, { Suspense, lazy } from 'react';
import type { EuaAssistSurface, EuaContextNeighborField } from '../../api/contracts/ai/euaFieldAssist';
import { UiInputCore, type UiInputProps } from '../HeroFieldControls';

const AiAssistInputRuntime = lazy(() =>
  import('./AiAssistInputRuntime').then((module) => ({ default: module.AiAssistInputRuntime })),
);

export type AiAssistInputProps = UiInputProps & {
  aiAssist?: boolean;
  aiAssistSurface?: EuaAssistSurface;
  /** Ghost Tab-to-complete, same as `UiTextarea`. Off by default so search/identifier fields stay quiet. */
  aiAutocomplete?: boolean;
  fieldLabel?: string;
  contextSuggest?: boolean;
  sectionTitle?: string;
  sectionDescription?: string;
  neighborFields?: EuaContextNeighborField[];
};

const wantsAssistRuntime = (props: AiAssistInputProps): boolean => {
  if (props.aiAutocomplete || props.contextSuggest) return true;
  return props.aiAssist !== false;
};

/**
 * Search and color fields pass `aiAssist={false}` so the EUA menu chunk stays off the shell.
 * Forms keep the default and load that chunk when the input mounts.
 */
const toCoreProps = (props: AiAssistInputProps): UiInputProps => {
  const {
    aiAssist: _aiAssist,
    aiAssistSurface: _aiAssistSurface,
    aiAutocomplete: _aiAutocomplete,
    fieldLabel: _fieldLabel,
    contextSuggest: _contextSuggest,
    sectionTitle: _sectionTitle,
    sectionDescription: _sectionDescription,
    neighborFields: _neighborFields,
    ...coreProps
  } = props;
  return coreProps;
};

export const AiAssistInput: React.FC<AiAssistInputProps> = (props) => {
  const coreProps = toCoreProps(props);
  if (!wantsAssistRuntime(props)) {
    return <UiInputCore {...coreProps} />;
  }

  return (
    <Suspense fallback={<UiInputCore {...coreProps} />}>
      <AiAssistInputRuntime {...props} />
    </Suspense>
  );
};

/** Default input export — includes EUA single-line assist when enabled. */
export const UiInput = AiAssistInput;
