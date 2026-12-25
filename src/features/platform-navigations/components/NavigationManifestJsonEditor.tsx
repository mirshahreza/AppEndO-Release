import React, { Suspense, lazy } from 'react';
import { useOptionalCultureT } from '../../../core/culture/CultureContext';
import { useMonacoTheme } from '../../../shared/theme/colorMode';
import {
  BORDER_DEFAULT_CLASS,
  SURFACE_BG_CLASS,
  TEXT_MUTED_CLASS,
} from '../../../shared/ui/neutralTones';
import { loadMonacoEditorReactModule } from '../../../shared/ui/monacoEditorReactLoader';

const Editor = lazy(loadMonacoEditorReactModule);

type NavigationManifestJsonEditorProps = {
  value: string;
  readOnly?: boolean;
  onChange: (value: string | undefined) => void;
};

export const NavigationManifestJsonEditor: React.FC<NavigationManifestJsonEditorProps> = ({
  value,
  readOnly = false,
  onChange,
}) => {
  const t = useOptionalCultureT();
  const monacoTheme = useMonacoTheme();
  return (
    <div dir="ltr" className={`flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border ${BORDER_DEFAULT_CLASS} ${SURFACE_BG_CLASS}`}>
      <Suspense
        fallback={(
          <div className={`flex h-full min-h-[240px] w-full items-center justify-center text-xs ${TEXT_MUTED_CLASS}`}>
            {t('operations.common.loadingEditor')}
          </div>
        )}
      >
        <Editor
          height="100%"
          defaultLanguage="json"
          language="json"
          theme={monacoTheme}
          value={value}
          onChange={onChange}
          options={{
            readOnly,
            fontSize: 12,
            fontFamily: '"JetBrains Mono", "Fira Code", monospace',
            minimap: { enabled: false },
            scrollBeyondLastLine: false,
            automaticLayout: true,
            tabSize: 2,
            wordWrap: 'on',
            formatOnPaste: true,
            lineNumbers: 'on',
            folding: true,
            padding: { top: 8, bottom: 8 },
          }}
        />
      </Suspense>
    </div>
  );
};
