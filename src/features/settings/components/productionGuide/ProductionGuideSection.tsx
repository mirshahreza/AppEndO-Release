import React, { useState } from 'react';
import { Check, Copy, RefreshCw } from 'lucide-react';
import { AppButton, UiChip } from '../../../../shared/ui';
import { useApiExposureStatusQuery } from '../../../../shared/api/queries/apiExposureStatus';
import { useSettingsFormT } from '../../../../shared/settings/useSettingsFormT';
import { SettingsFormGroup } from '../form/SettingsFormPrimitives';
import {
  NGINX_API_EXPOSURE_HTTP_SNIPPET as nginxHttpSnippet,
  NGINX_API_EXPOSURE_SERVER_SNIPPET as nginxServerSnippet,
} from '../../../../shared/api/contracts/settings/nginxApiExposureSnippets';

const LOCATION_HEADERS_SNIPPET = `location / {
  proxy_pass http://127.0.0.1:<app-port>;
  proxy_set_header Host $host;
  proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
  proxy_set_header X-Real-IP $remote_addr;
}`;

const INSTALL_SNIPPET = `sudo cp <deployRoot>/server/nginx-api-exposure-http.conf /etc/nginx/conf.d/
# inside the product's server { } block:
include <deployRoot>/server/nginx-api-exposure.conf;
sudo nginx -t && sudo systemctl reload nginx`;

const SETTINGS_JSON_SNIPPET = `"apiExposure": {
  "rateLimit": {
    "mode": "enforce",
    "groups": { "auth-login": { "limit": 20, "windowSeconds": 60, "mode": "enforce" } },
    "rules": { "vertical.member-login": { "mode": "report" } }
  },
  "trustedIps": ["203.0.113.10"],
  "apiKeys": [{ "name": "other-system", "sha256": "<sha256 of the key>", "ips": ["203.0.113.20"] }]
}`;

const CodeSnippet: React.FC<{ code: string; title: string }> = ({ code, title }) => {
  const t = useSettingsFormT();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code.trim());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };
  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-50">
      <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-1.5">
        <span className="truncate font-mono text-[11px] font-semibold text-slate-600" dir="ltr">{title}</span>
        <AppButton intent="utility" onClick={() => { void copy(); }} aria-label={t('settings.forms.productionGuide.copy')}>
          {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
          {copied ? t('settings.forms.productionGuide.copied') : t('settings.forms.productionGuide.copy')}
        </AppButton>
      </div>
      <pre className="max-h-80 overflow-auto px-3 py-2 text-[11px] leading-relaxed text-slate-800" dir="ltr">
        <code>{code.trim()}</code>
      </pre>
    </div>
  );
};

const Step: React.FC<{ index: number; title: string; children?: React.ReactNode }> = ({ index, title, children }) => (
  <div className="flex gap-3">
    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-xs font-bold text-emerald-700">
      {index}
    </span>
    <div className="min-w-0 flex-1 space-y-2">
      <p className="text-sm font-medium text-slate-800">{title}</p>
      {children}
    </div>
  </div>
);

const StatusRow: React.FC<{ label: string; children: React.ReactNode }> = ({ label, children }) => (
  <div className="flex items-center justify-between gap-3 border-b border-slate-100 py-1.5 last:border-b-0">
    <span className="text-sm text-slate-600">{label}</span>
    <span className="flex items-center gap-1.5 font-mono text-xs text-slate-800" dir="ltr">{children}</span>
  </div>
);

const LiveStatus: React.FC = () => {
  const t = useSettingsFormT();
  const status = useApiExposureStatusQuery();
  if (status.isLoading) {
    return <p className="text-sm text-slate-500">{t('settings.forms.productionGuide.status.loading')}</p>;
  }
  if (status.isError || !status.data) {
    return <p className="text-sm text-rose-600">{t('settings.forms.productionGuide.status.loadError')}</p>;
  }
  const { verdict, request, settings } = status.data;
  const verdictColor = verdict === 'proxy-ok' ? 'success' : verdict === 'proxy-no-ip' ? 'danger' : 'warning';
  const yesNo = (value: boolean) => (value ? t('settings.forms.productionGuide.yes') : t('settings.forms.productionGuide.no'));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start gap-2">
        <UiChip color={verdictColor} variant="soft" size="sm">
          {t(`settings.forms.productionGuide.verdict.${verdict}.title`)}
        </UiChip>
        <p className="min-w-0 flex-1 text-sm text-slate-600">{t(`settings.forms.productionGuide.verdict.${verdict}.body`)}</p>
        <AppButton intent="utility" onClick={() => { void status.refetch(); }} disabled={status.isFetching}>
          <RefreshCw className="h-3.5 w-3.5" aria-hidden />
          {t('settings.forms.productionGuide.status.recheck')}
        </AppButton>
      </div>
      <div className="rounded-lg border border-slate-200 px-3">
        <StatusRow label={t('settings.forms.productionGuide.status.peer')}>{request.peerAddress ?? '—'}</StatusRow>
        <StatusRow label={t('settings.forms.productionGuide.status.viaProxy')}>{yesNo(request.viaTrustedProxy)}</StatusRow>
        <StatusRow label={t('settings.forms.productionGuide.status.forwardedFor')}>{yesNo(request.forwardedForPresent)}</StatusRow>
        <StatusRow label={t('settings.forms.productionGuide.status.realIp')}>{yesNo(request.realIpPresent)}</StatusRow>
        <StatusRow label={t('settings.forms.productionGuide.status.clientIp')}>
          {request.clientIp ?? '—'}
          {request.clientIpTrusted ? (
            <UiChip color="accent" variant="soft" size="sm">{t('settings.forms.productionGuide.status.trusted')}</UiChip>
          ) : null}
        </StatusRow>
        <StatusRow label={t('settings.forms.productionGuide.status.mode')}>{settings.mode}</StatusRow>
        <StatusRow label={t('settings.forms.productionGuide.status.trustedProxies')}>{settings.trustedProxies.join(', ') || '—'}</StatusRow>
        <StatusRow label={t('settings.forms.productionGuide.status.counts')}>
          {`${settings.trustedIpCount} / ${settings.apiKeyCount} / ${settings.ruleOverrideCount}`}
        </StatusRow>
      </div>
    </div>
  );
};

const RateLimitTable: React.FC = () => {
  const t = useSettingsFormT();
  const status = useApiExposureStatusQuery();
  const groups = status.data?.settings.groups ?? [];
  if (groups.length === 0) return null;
  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200">
      <table className="w-full text-xs">
        <thead className="bg-slate-50 text-slate-600">
          <tr>
            <th className="px-3 py-1.5 text-start font-semibold">{t('settings.forms.productionGuide.limits.group')}</th>
            <th className="px-3 py-1.5 text-end font-semibold">{t('settings.forms.productionGuide.limits.limit')}</th>
            <th className="px-3 py-1.5 text-end font-semibold">{t('settings.forms.productionGuide.limits.window')}</th>
            <th className="px-3 py-1.5 text-end font-semibold">{t('settings.forms.productionGuide.limits.mode')}</th>
          </tr>
        </thead>
        <tbody className="font-mono text-slate-800" dir="ltr">
          {groups.map((row) => (
            <tr key={row.group} className="border-t border-slate-100">
              <td className="px-3 py-1 text-start">{row.group}</td>
              <td className="px-3 py-1 text-end">{row.limit}</td>
              <td className="px-3 py-1 text-end">{`${row.windowSeconds}s`}</td>
              <td className="px-3 py-1 text-end">{row.mode}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
};

const Notes: React.FC<{ keys: string[] }> = ({ keys }) => {
  const t = useSettingsFormT();
  return (
    <ul className="list-disc space-y-1.5 ps-5 text-sm text-slate-700">
      {keys.map((key) => <li key={key}>{t(key)}</li>)}
    </ul>
  );
};

/** Settings → Production guide: nginx in front of the app, internal vs public APIs, rate limits (#290). */
export const ProductionGuideSection: React.FC = () => {
  const t = useSettingsFormT();
  const k = (key: string) => t(`settings.forms.productionGuide.${key}`);
  return (
    <>
      <SettingsFormGroup sectionId="production-guide" title={k('status.title')} description={k('status.description')}>
        <LiveStatus />
      </SettingsFormGroup>

      <SettingsFormGroup sectionId="production-guide" title={k('nginx.title')} description={k('nginx.description')}>
        <div className="space-y-5">
          <Step index={1} title={k('nginx.step1')}>
            <CodeSnippet title="nginx-api-exposure-http.conf  (http { })" code={nginxHttpSnippet} />
          </Step>
          <Step index={2} title={k('nginx.step2')}>
            <CodeSnippet title="nginx-api-exposure.conf  (server { })" code={nginxServerSnippet} />
          </Step>
          <Step index={3} title={k('nginx.step3')}>
            <CodeSnippet title="location / { }" code={LOCATION_HEADERS_SNIPPET} />
          </Step>
          <Step index={4} title={k('nginx.step4')} />
          <Step index={5} title={k('nginx.step5')}>
            <CodeSnippet title="shell" code={INSTALL_SNIPPET} />
          </Step>
          <Step index={6} title={k('nginx.step6')} />
        </div>
      </SettingsFormGroup>

      <SettingsFormGroup sectionId="production-guide" title={k('limits.title')} description={k('limits.description')}>
        <RateLimitTable />
        <CodeSnippet title="settings.json" code={SETTINGS_JSON_SNIPPET} />
      </SettingsFormGroup>

      <SettingsFormGroup sectionId="production-guide" title={k('notes.title')}>
        <Notes
          keys={[
            'settings.forms.productionGuide.notes.internalDefault',
            'settings.forms.productionGuide.notes.slots',
            'settings.forms.productionGuide.notes.healthReady',
            'settings.forms.productionGuide.notes.reportFirst',
            'settings.forms.productionGuide.notes.logs',
            'settings.forms.productionGuide.notes.apiKeys',
          ]}
        />
      </SettingsFormGroup>
    </>
  );
};
