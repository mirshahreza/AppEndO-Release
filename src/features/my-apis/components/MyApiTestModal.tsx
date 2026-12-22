import React, { useMemo, useState } from 'react';
import { AlertCircle, CheckCircle2, FlaskConical, Loader2, Play, X } from 'lucide-react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { operationsKey } from '../../../core/culture/translations/cultureKeyHelpers';
import { interpolateOperationsTemplate } from '../../../shared/operations/operationsI18n';
import { AppButton, FormField, UiTextarea } from '../../../shared/ui';
import { CreateEditModalShell } from '../../../shared/ui/CreateEditModalShell';
import { invokeAuthenticatedApiRoute } from '../../../shared/api/queries/server-functions';
import type { AccessibleApiRouteItem } from '../../../shared/api/contracts/my-apis/types';
import { cn } from '../../../lib/utils';
import { CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS } from '../../../shared/ui/surfaceClasses';
import {
  TEXT_SECONDARY_CLASS,
  TEXT_STRONG_CLASS,
} from '../../../shared/ui/neutralTones';

type MyApiTestModalProps = {
  route: AccessibleApiRouteItem;
  onClose: () => void;
};

/** Follows the text, so a short body leaves no gap and a long one scrolls inside its field. */
const rowsFor = (text: string, min: number, max: number): number => (
  Math.min(max, Math.max(min, text.split('\n').length + 1))
);

export const MyApiTestModal: React.FC<MyApiTestModalProps> = ({ route, onClose }) => {
  const t = useOptionalCultureT();
  const [requestError, setRequestError] = useState(false);
  const [payloadText, setPayloadText] = useState(route.testPayload);
  const [formError, setFormError] = useState<string | null>(null);
  const [isRunning, setIsRunning] = useState(false);
  const [output, setOutput] = useState<Record<string, unknown> | null>(null);

  const outputText = useMemo(() => (
    output ? JSON.stringify(output, null, 2) : ''
  ), [output]);

  const handleRun = async () => {
    setFormError(null);
    setRequestError(false);
    setOutput(null);

    let parsedPayload: Record<string, unknown>;
    try {
      parsedPayload = JSON.parse(payloadText) as Record<string, unknown>;
    } catch {
      setFormError(t(operationsKey('common.payloadJsonInvalid')));
      return;
    }

    setIsRunning(true);
    try {
      const { data } = await invokeAuthenticatedApiRoute({
        path: route.path,
        method: route.method,
        payload: parsedPayload,
      });
      setOutput(data);
    } catch {
      setRequestError(true);
    } finally {
      setIsRunning(false);
    }
  };

  const httpStatus = typeof output?._httpStatus === 'number' ? output._httpStatus : null;
  const requestFailed = Boolean(output?.error)
    || output?.success === false
    || (httpStatus !== null && (httpStatus < 200 || httpStatus >= 300));

  return (
    <CreateEditModalShell
      size="maximized"
      shellClassName={CREATE_EDIT_MODAL_CONTENT_HEIGHT_CLASS}
      ariaLabel={t('myApis.test.title')}
      title={(
        <span className="flex items-center gap-2">
          <FlaskConical className="h-4 w-4 shrink-0 text-indigo-600" aria-hidden="true" />
          {t('myApis.test.title')}
        </span>
      )}
      onClose={onClose}
      footer={(
        <>
          <AppButton intent="cancel" size="sm" onClick={onClose}>
            <X className="h-3.5 w-3.5" />
            {t('actions.close')}
          </AppButton>
          <AppButton intent="confirm" size="sm" onClick={() => void handleRun()} disabled={isRunning}>
            {isRunning ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {t('myApis.test.running')}
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" />
                {t('myApis.test.run')}
              </>
            )}
          </AppButton>
        </>
      )}
    >
      <div className="flex flex-col gap-4">
        <div className="shrink-0">
          <p className={cn('text-sm font-semibold', TEXT_STRONG_CLASS)}><bdi>{route.name}</bdi></p>
          <p className={cn('mt-1 font-mono text-xs', TEXT_SECONDARY_CLASS)}>
            <bdi dir="ltr">{route.method} {route.path}</bdi>
          </p>
        </div>

        <FormField label={t('myApis.test.payload')}>
          <UiTextarea
            size="sm"
            value={payloadText}
            onChange={(event) => setPayloadText(event.target.value)}
            rows={rowsFor(payloadText, 6, 16)}
            className="font-mono text-xs"
            ariaLabel={t('myApis.test.payload')}
            dir="ltr"
          />
        </FormField>

        {formError ? <p role="alert" className="shrink-0 text-xs font-semibold text-rose-600">{formError}</p> : null}

        {requestError ? (
          <p role="alert" className="shrink-0 text-xs font-semibold text-rose-600">{t('myApis.test.requestFailed')}</p>
        ) : null}

        {output ? (
          <div className="flex flex-col gap-[2px]">
            <div className="flex shrink-0 items-center gap-2 ps-[4px]">
              {requestFailed ? (
                <AlertCircle className="h-4 w-4 text-rose-600" />
              ) : (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              )}
              <span className={cn('text-xs font-semibold', TEXT_SECONDARY_CLASS)}>
                {httpStatus !== null
                  ? interpolateOperationsTemplate(t('myApis.test.responseStatus'), { status: String(httpStatus) })
                  : t('myApis.test.response')}
              </span>
            </div>
            <UiTextarea
              size="sm"
              readOnly
              ariaLabel={t('myApis.test.response')}
              dir="ltr"
              value={outputText}
              rows={rowsFor(outputText, 6, 24)}
              className="font-mono text-xs"
            />
          </div>
        ) : null}
      </div>
    </CreateEditModalShell>
  );
};
