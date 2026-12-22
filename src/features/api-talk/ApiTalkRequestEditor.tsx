import React, { useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Copy, Save, Send } from "lucide-react";
import { cn } from "../../lib/utils";
import { TEXT_MUTED_CLASS } from "../../shared/ui/neutralTones";
import { useCultureT } from "../../core/culture/CultureContext";
import {
  AppButton,
  ICON_ACTION_BUTTON_MD_CLASS,
  ICON_ACTION_DUPLICATE_CLASS,
  PAGE_TOOLBAR_ACTION_SEPARATOR_CLASS,
  PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS,
  PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS,
  PAGE_TOOLBAR_SINGLE_ROW_CLASS,
  SplitButtonMenuItem,
  UiInput,
  UiSelect,
  WORKSPACE_SPLIT_PANEL_KEYS,
  WorkspaceHorizontalSplitHandle,
  useWorkspaceHorizontalSplitPanel,
} from "../../shared/ui";
import {
  SPLIT_BUTTON_MENU_PANEL_FIXED_CLASS,
  useFixedDropDownMenuStyle,
  useSplitButtonMenu,
} from "../../shared/ui/AppSplitButton";
import { overlayMotionDocumentDir, overlayMotionPanelProps } from "../../shared/ui/overlay-motion/overlayMotion";
import { showAppFeedbackToast } from "../../shared/ui/appFeedbackToast";
import { generateHttpSnippet, SNIPPET_FORMAT_LABELS, type SnippetFormat } from "../../shared/lib/httpSnippetGenerator";
import { UiTabs, type UiTabItem } from "../../shared/ui/UiTabs";
import type {
  HttpWorkshopAssertion,
  HttpWorkshopAuthKind,
  HttpWorkshopBodyMode,
  HttpWorkshopMethod,
} from "../../shared/api/queries/api-talk";
import type { WorkshopTab } from "./apiTalkTabTypes";
import { ApiTalkKeyValueListField } from "./ApiTalkKeyValueListField";
import { enabledWorkshopKeyValues } from "./apiTalkTabTypes";
import { InspectorKeyValueListField } from "../../shared/component-designer/inspector/InspectorKeyValueListField";
import { formatHttpWorkshopResponseBody } from "../../shared/lib/httpWorkshopResponseBody";
import { MonacoEditorPanel } from "../../shared/ui/MonacoEditorPanel";

const METHODS: HttpWorkshopMethod[] = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

const METHOD_COLOR_CLASS: Record<HttpWorkshopMethod, string> = {
  GET: "text-emerald-600",
  POST: "text-amber-600",
  PUT: "text-sky-600",
  PATCH: "text-violet-600",
  DELETE: "text-rose-600",
  HEAD: "text-slate-500",
  OPTIONS: "text-slate-500",
};

/** Auth kind → translation key (resolved with `t()` at render). */
const AUTH_KIND_LABEL_KEYS: Record<Exclude<HttpWorkshopAuthKind, "inherit">, string> = {
  none: "apiTalk.auth.kind.none",
  apiKey: "apiTalk.auth.kind.apiKey",
  bearer: "apiTalk.auth.kind.bearer",
  basic: "apiTalk.auth.kind.basic",
  customHeaders: "apiTalk.auth.kind.customHeaders",
};

const JSON_EDITOR_OPTIONS = {
  fontSize: 12,
  fontFamily: '"JetBrains Mono", "Fira Code", monospace',
  minimap: { enabled: false },
  lineNumbers: "on" as const,
  scrollBeyondLastLine: false,
  automaticLayout: true,
  wordWrap: "on" as const,
  overviewRulerLanes: 0,
  overviewRulerBorder: false,
};

/** Standard reason phrases (protocol terms, shown as-is in every culture). */
const HTTP_REASON_PHRASES: Record<number, string> = {
  200: "OK", 201: "Created", 202: "Accepted", 204: "No Content",
  301: "Moved Permanently", 302: "Found", 304: "Not Modified",
  400: "Bad Request", 401: "Unauthorized", 403: "Forbidden", 404: "Not Found", 405: "Method Not Allowed",
  409: "Conflict", 415: "Unsupported Media Type", 422: "Unprocessable Content", 429: "Too Many Requests",
  500: "Internal Server Error", 502: "Bad Gateway", 503: "Service Unavailable", 504: "Gateway Timeout",
};

/** Names of `{{variable}}` placeholders still present in a URL. */
function unresolvedUrlVariables(url: string): string[] {
  return [...new Set([...url.matchAll(/\{\{\s*([^{}]+?)\s*\}\}/g)].map((match) => match[1]))];
}

const READONLY_JSON_EDITOR_OPTIONS = { ...JSON_EDITOR_OPTIONS, readOnly: true };

function statusToneClass(status: number): string {
  if (status >= 200 && status < 300) return "text-emerald-700 bg-emerald-50 border-emerald-200";
  if (status >= 300 && status < 400) return "text-sky-700 bg-sky-50 border-sky-200";
  if (status >= 400) return "text-rose-700 bg-rose-50 border-rose-200";
  return "text-slate-700 bg-slate-50 border-slate-200";
}

function formatBytes(value: unknown): string {
  const serialized = formatHttpWorkshopResponseBody(value);
  const size = new TextEncoder().encode(serialized).length;
  return size < 1024 ? `${size} B` : `${(size / 1024).toFixed(1)} KB`;
}

function buildSnippetSpec(tab: WorkshopTab): { method: string; url: string; headers: Record<string, string>; body?: string } {
  const headers: Record<string, string> = {};
  for (const header of enabledWorkshopKeyValues(tab.headers)) {
    headers[header.key] = header.value;
  }
  if (tab.authKind === "apiKey" && tab.apiKeyHeaderName) {
    headers[tab.apiKeyHeaderName] = tab.secretPlaintext;
  } else if (tab.authKind === "bearer") {
    headers.Authorization = `Bearer ${tab.secretPlaintext}`;
  } else if (tab.authKind === "basic") {
    headers.Authorization = `Basic ${btoa(`${tab.basicUsername}:${tab.secretPlaintext}`)}`;
  } else if (tab.authKind === "customHeaders") {
    for (const [key, value] of Object.entries(tab.customHeaders ?? {})) {
      headers[key] = value;
    }
  }
  const queryEntries = enabledWorkshopKeyValues(tab.queryParams).map((item) => [item.key, item.value] as const);
  const url = queryEntries.length > 0
    ? `${tab.url}${tab.url.includes("?") ? "&" : "?"}${queryEntries.map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(value)}`).join("&")}`
    : tab.url;
  return { method: tab.method, url, headers, body: tab.bodyMode !== "none" ? tab.bodyRaw : undefined };
}

type ApiTalkRequestEditorProps = {
  tab: WorkshopTab;
  onChange: (patch: Partial<WorkshopTab>) => void;
  onSend: () => void;
  onSave: () => void;
  /** true when this tab is a saved request living inside a folder/collection (so "inherit" auth is meaningful). */
  canInheritAuth: boolean;
};

export const ApiTalkRequestEditor: React.FC<ApiTalkRequestEditorProps> = ({ tab, onChange, onSend, onSave, canInheritAuth }) => {
  const t = useCultureT();
  const splitContainerRef = useRef<HTMLDivElement | null>(null);
  const [responseTab, setResponseTab] = useState("response-body");
  const [copyMenuOpen, setCopyMenuOpen] = useState(false);
  const copyMenuPanelRef = useRef<HTMLDivElement | null>(null);
  const requestHeightSplit = useWorkspaceHorizontalSplitPanel({
    panelKey: WORKSPACE_SPLIT_PANEL_KEYS.apiTalkRequestHeight,
    defaultSize: 320,
    minSize: 160,
    maxSize: 800,
    measure: "leading",
    containerRef: splitContainerRef,
    displayClassName: "block",
  });
  const copyMenuContainRefs = useMemo(() => [copyMenuPanelRef], []);
  const copyMenuRef = useSplitButtonMenu(copyMenuOpen, setCopyMenuOpen, copyMenuContainRefs);
  const copyMenuStyle = useFixedDropDownMenuStyle(copyMenuOpen, copyMenuRef, { align: "end", minWidth: 180 });
  const copyMenuMotion = overlayMotionPanelProps({
    kind: "popover",
    origin: "top-end",
    dir: overlayMotionDocumentDir(),
  });
  const copyAs = (format: SnippetFormat) => {
    const snippet = generateHttpSnippet(format, buildSnippetSpec(tab));
    void navigator.clipboard.writeText(snippet).then(() => {
      showAppFeedbackToast(`${t("apiTalk.editor.copiedAs")} ${SNIPPET_FORMAT_LABELS[format]}`, { type: "success" });
    });
    setCopyMenuOpen(false);
  };

  const updateAssertion = (index: number, next: HttpWorkshopAssertion) => {
    onChange({ assertions: tab.assertions.map((item, i) => (i === index ? next : item)) });
  };
  const removeAssertion = (index: number) => {
    onChange({ assertions: tab.assertions.filter((_, i) => i !== index) });
  };
  const addAssertion = () => {
    onChange({ assertions: [...tab.assertions, { kind: "status", op: "equals", value: 200 }] });
  };

  const requestTabs: UiTabItem[] = useMemo(() => [
    {
      id: "request-params",
      label: t("apiTalk.editor.tabs.params"),
      badge: enabledWorkshopKeyValues(tab.queryParams).length || undefined,
      content: (
        <div className="h-full min-h-0 overflow-auto p-3">
          <ApiTalkKeyValueListField
            value={tab.queryParams}
            onChange={(next) => onChange({ queryParams: next, dirty: true })}
            keyPlaceholder={t("apiTalk.kv.key")}
            valuePlaceholder={t("apiTalk.kv.value")}
            addLabel={t("apiTalk.kv.add")}
            fieldLabel={t("apiTalk.editor.queryParam")}
            autoPadRows={5}
          />
        </div>
      ),
    },
    {
      id: "request-headers",
      label: t("apiTalk.editor.tabs.headers"),
      badge: enabledWorkshopKeyValues(tab.headers).length || undefined,
      content: (
        <div className="h-full min-h-0 overflow-auto p-3">
          <ApiTalkKeyValueListField
            value={tab.headers}
            onChange={(next) => onChange({ headers: next, dirty: true })}
            keyPlaceholder={t("apiTalk.editor.headerNamePlaceholder")}
            valuePlaceholder={t("apiTalk.kv.value")}
            addLabel={t("apiTalk.kv.add")}
            fieldLabel={t("apiTalk.editor.header")}
            autoPadRows={5}
          />
        </div>
      ),
    },
    {
      id: "request-body",
      label: t("apiTalk.editor.tabs.body"),
      content: (
        <div className="flex h-full min-h-0 flex-col p-3">
          <div className="mb-2 flex items-center gap-3">
            {(["none", "json", "raw"] as HttpWorkshopBodyMode[]).map((mode) => (
              <label key={mode} className="flex items-center gap-1.5 text-[11px] font-medium text-slate-600">
                <input
                  type="radio"
                  name={`bodyMode-${tab.id}`}
                  checked={tab.bodyMode === mode}
                  onChange={() => onChange({ bodyMode: mode, dirty: true })}
                />
                {mode === "none" ? t("apiTalk.body.none") : mode === "json" ? "JSON" : t("apiTalk.body.raw")}
              </label>
            ))}
          </div>
          {tab.bodyMode !== "none" ? (
            <div className="min-h-0 flex-1 overflow-hidden rounded border border-slate-200">
              <MonacoEditorPanel
                language={tab.bodyMode === "json" ? "json" : "plaintext"}
                value={tab.bodyRaw}
                onChange={(value) => onChange({ bodyRaw: value ?? "", dirty: true })}
                options={JSON_EDITOR_OPTIONS}
              />
            </div>
          ) : (
            <p className="text-[11px] text-slate-500">{t("apiTalk.body.empty")}</p>
          )}
        </div>
      ),
    },
    {
      id: "request-auth",
      label: t("apiTalk.editor.tabs.auth"),
      content: (
        <div className="flex h-full min-h-0 flex-col gap-3 overflow-auto p-3">
          <div className="max-w-xs">
            <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">{t("apiTalk.auth.type")}</span>
            <UiSelect value={tab.authKind} onChange={(event) => onChange({ authKind: event.target.value as HttpWorkshopAuthKind, dirty: true })} size="sm" ariaLabel={t("apiTalk.auth.typeAria")}>
              {canInheritAuth ? <option value="inherit">{t("apiTalk.auth.inherit")}</option> : null}
              {Object.entries(AUTH_KIND_LABEL_KEYS).map(([value, labelKey]) => (
                <option key={value} value={value}>{t(labelKey)}</option>
              ))}
            </UiSelect>
          </div>
          {tab.authKind === "inherit" ? (
            <p className="text-[11px] text-slate-500">{t("apiTalk.auth.inheritHint")}</p>
          ) : null}
          {tab.authKind === "apiKey" ? (
            <div className="grid max-w-md grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">{t("apiTalk.auth.headerName")}</span>
                <UiInput value={tab.apiKeyHeaderName} onChange={(event) => onChange({ apiKeyHeaderName: event.target.value, dirty: true })} size="sm" ariaLabel={t("apiTalk.auth.apiKeyHeaderNameAria")} placeholder="X-Api-Key" className="font-mono" />
              </div>
              <div>
                <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">{t("apiTalk.auth.value")}</span>
                <UiInput value={tab.secretPlaintext} onChange={(event) => onChange({ secretPlaintext: event.target.value, dirty: true })} size="sm" type="password" ariaLabel={t("apiTalk.auth.apiKeyValueAria")} />
              </div>
            </div>
          ) : null}
          {tab.authKind === "bearer" ? (
            <div className="max-w-md">
              <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">{t("apiTalk.auth.token")}</span>
              <UiInput value={tab.secretPlaintext} onChange={(event) => onChange({ secretPlaintext: event.target.value, dirty: true })} size="sm" type="password" ariaLabel={t("apiTalk.auth.kind.bearer")} />
            </div>
          ) : null}
          {tab.authKind === "basic" ? (
            <div className="grid max-w-md grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">{t("apiTalk.auth.username")}</span>
                <UiInput value={tab.basicUsername} onChange={(event) => onChange({ basicUsername: event.target.value, dirty: true })} size="sm" ariaLabel={t("apiTalk.auth.basicUsernameAria")} />
              </div>
              <div>
                <span className="mb-1 block text-[10px] font-bold uppercase tracking-wider text-slate-500">{t("apiTalk.auth.password")}</span>
                <UiInput value={tab.secretPlaintext} onChange={(event) => onChange({ secretPlaintext: event.target.value, dirty: true })} size="sm" type="password" ariaLabel={t("apiTalk.auth.basicPasswordAria")} />
              </div>
            </div>
          ) : null}
          {tab.authKind === "customHeaders" ? (
            <InspectorKeyValueListField
              value={tab.customHeaders}
              onChange={(next) => onChange({ customHeaders: next, dirty: true })}
              keyPlaceholder={t("apiTalk.editor.headerNamePlaceholder")}
              valuePlaceholder={t("apiTalk.kv.value")}
              addLabel={t("apiTalk.auth.addHeader")}
              fieldLabel={t("apiTalk.auth.authHeader")}
            />
          ) : null}
        </div>
      ),
    },
    {
      id: "request-tests",
      label: t("apiTalk.editor.tabs.tests"),
      badge: tab.assertions.length || undefined,
      content: (
        <div className="flex h-full min-h-0 flex-col gap-4 overflow-auto p-3">
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{t("apiTalk.tests.assertions")}</span>
              <AppButton type="button" intent="secondary" size="sm" onClick={addAssertion}>+ {t("apiTalk.tests.addAssertion")}</AppButton>
            </div>
            <div className="flex flex-col gap-2">
              {tab.assertions.map((assertion, index) => (
                <div key={index} className="flex flex-wrap items-center gap-2 rounded border border-slate-200 p-2">
                  <UiSelect
                    size="sm"
                    ariaLabel={t("apiTalk.tests.kindAria")}
                    value={assertion.kind}
                    onChange={(event) => {
                      const kind = event.target.value;
                      if (kind === "status") updateAssertion(index, { kind: "status", op: "equals", value: 200 });
                      else if (kind === "duration") updateAssertion(index, { kind: "duration", op: "lt", ms: 1000 });
                      else if (kind === "header") updateAssertion(index, { kind: "header", name: "", op: "exists" });
                      else updateAssertion(index, { kind: "jsonPath", path: "", op: "exists" });
                    }}
                    className="w-32"
                  >
                    <option value="status">{t("apiTalk.tests.kind.status")}</option>
                    <option value="duration">{t("apiTalk.tests.kind.duration")}</option>
                    <option value="header">{t("apiTalk.tests.kind.header")}</option>
                    <option value="jsonPath">{t("apiTalk.tests.kind.jsonPath")}</option>
                  </UiSelect>
                  {assertion.kind === "status" ? (
                    <>
                      <UiSelect size="sm" ariaLabel={t("apiTalk.tests.statusOpAria")} value={assertion.op} onChange={(event) => updateAssertion(index, { ...assertion, op: event.target.value as "equals" | "in-range" })} className="w-28">
                        <option value="equals">{t("apiTalk.tests.op.equals")}</option>
                        <option value="in-range">{t("apiTalk.tests.op.inRange")}</option>
                      </UiSelect>
                      <UiInput size="sm" ariaLabel={t("apiTalk.tests.statusValueAria")} className="w-24 font-mono" value={String(assertion.value)} onChange={(event) => updateAssertion(index, { ...assertion, value: assertion.op === "equals" ? Number(event.target.value) : assertion.value })} />
                    </>
                  ) : null}
                  {assertion.kind === "duration" ? (
                    <>
                      <span className="text-[11px] text-slate-500">{t("apiTalk.tests.lessThan")}</span>
                      <UiInput size="sm" ariaLabel={t("apiTalk.tests.durationAria")} className="w-24 font-mono" value={String(assertion.ms)} onChange={(event) => updateAssertion(index, { ...assertion, ms: Number(event.target.value) || 0 })} />
                      <span className="text-[11px] text-slate-500">{t("apiTalk.common.ms")}</span>
                    </>
                  ) : null}
                  {assertion.kind === "header" ? (
                    <>
                      <UiInput size="sm" ariaLabel={t("apiTalk.auth.headerName")} className="w-32 font-mono" placeholder={t("apiTalk.editor.headerNamePlaceholder")} value={assertion.name} onChange={(event) => updateAssertion(index, { ...assertion, name: event.target.value })} />
                      <UiSelect size="sm" ariaLabel={t("apiTalk.tests.headerOpAria")} value={assertion.op} onChange={(event) => updateAssertion(index, { ...assertion, op: event.target.value as "exists" | "equals" })} className="w-24">
                        <option value="exists">{t("apiTalk.tests.op.exists")}</option>
                        <option value="equals">{t("apiTalk.tests.op.equals")}</option>
                      </UiSelect>
                      {assertion.op === "equals" ? (
                        <UiInput size="sm" ariaLabel={t("apiTalk.tests.headerValueAria")} className="w-32 font-mono" value={assertion.value ?? ""} onChange={(event) => updateAssertion(index, { ...assertion, value: event.target.value })} />
                      ) : null}
                    </>
                  ) : null}
                  {assertion.kind === "jsonPath" ? (
                    <>
                      <UiInput size="sm" ariaLabel={t("apiTalk.tests.kind.jsonPath")} className="w-32 font-mono" placeholder="data.id" value={assertion.path} onChange={(event) => updateAssertion(index, { ...assertion, path: event.target.value })} />
                      <UiSelect size="sm" ariaLabel={t("apiTalk.tests.jsonPathOpAria")} value={assertion.op} onChange={(event) => updateAssertion(index, { ...assertion, op: event.target.value as "exists" | "equals" | "contains" })} className="w-24">
                        <option value="exists">{t("apiTalk.tests.op.exists")}</option>
                        <option value="equals">{t("apiTalk.tests.op.equals")}</option>
                        <option value="contains">{t("apiTalk.tests.op.contains")}</option>
                      </UiSelect>
                      {assertion.op !== "exists" ? (
                        <UiInput size="sm" ariaLabel={t("apiTalk.tests.expectedValueAria")} className="w-32 font-mono" value={String(assertion.value ?? "")} onChange={(event) => updateAssertion(index, { ...assertion, value: event.target.value })} />
                      ) : null}
                    </>
                  ) : null}
                  <AppButton type="button" size="icon-sm" intent="cancel" onClick={() => removeAssertion(index)}>×</AppButton>
                </div>
              ))}
              {tab.assertions.length === 0 ? <p className="text-[11px] text-slate-500">{t("apiTalk.tests.empty")}</p> : null}
            </div>
          </div>
        </div>
      ),
    },

  ], [tab, canInheritAuth, onChange, t]);

  const result = tab.response;
  const responseTabs: UiTabItem[] = useMemo(() => [
    {
      id: "response-body",
      label: t("apiTalk.editor.tabs.body"),
      content: (
        <div className="h-full min-h-0 w-full overflow-hidden">
          <MonacoEditorPanel
            language="json"
            value={result ? formatHttpWorkshopResponseBody(result.body) : ""}
            onChange={() => {}}
            options={READONLY_JSON_EDITOR_OPTIONS}
          />
        </div>
      ),
    },
    {
      id: "response-headers",
      label: t("apiTalk.editor.tabs.headers"),
      badge: result ? Object.keys(result.headers).length : undefined,
      content: (
        <div className="flex h-full min-h-0 flex-col gap-1 overflow-auto p-3">
          {result && Object.keys(result.headers).length > 0 ? (
            Object.entries(result.headers).map(([key, value]) => (
              <div key={key} className="grid grid-cols-[minmax(0,160px)_1fr] gap-2 text-[11px]">
                <span className="truncate font-mono font-medium text-slate-500">{key}</span>
                <span className="truncate font-mono text-slate-700">{value}</span>
              </div>
            ))
          ) : (
            <p className="text-[11px] text-slate-500">{t("apiTalk.response.noHeaders")}</p>
          )}
        </div>
      ),
    },
    {
      id: "response-tests",
      label: t("apiTalk.editor.tabs.tests"),
      badge: tab.assertionResults ? `${tab.assertionResults.filter((r) => r.passed).length}/${tab.assertionResults.length}` : undefined,
      status: tab.assertionResults ? (tab.assertionResults.every((r) => r.passed) ? "success" : "error") : "none",
      content: (
        <div className="flex h-full min-h-0 flex-col gap-1.5 overflow-auto p-3">
          {!tab.assertionResults || tab.assertionResults.length === 0 ? (
            <p className="text-[11px] text-slate-500">{t("apiTalk.response.noAssertions")}</p>
          ) : (
            tab.assertionResults.map((outcome, index) => (
              <div key={index} className={`rounded border px-2 py-1 text-[11px] ${outcome.passed ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-rose-200 bg-rose-50 text-rose-700"}`}>
                {outcome.passed ? "✓" : "✗"} {outcome.message}
              </div>
            ))
          )}
        </div>
      ),
    },
  ], [result, tab.assertionResults, t]);

  const unresolvedVariables = unresolvedUrlVariables(tab.url);

  return (
    <div className="flex h-full min-h-0 w-full flex-col overflow-hidden">
      <div className={cn(PAGE_TOOLBAR_SINGLE_ROW_CLASS, "relative z-20 min-w-0")}>
        <div className={PAGE_TOOLBAR_FILTERS_CLUSTER_CLASS}>
          <div className="flex min-w-0 flex-1 items-stretch">
            <div className="w-[92px] shrink-0 lg:w-[110px]">
              <UiSelect
                value={tab.method}
                onChange={(event) => onChange({ method: event.target.value as HttpWorkshopMethod, dirty: true })}
                size="sm"
                ariaLabel={t("apiTalk.editor.methodAria")}
                className={cn("!rounded-e-none font-mono font-bold", METHOD_COLOR_CLASS[tab.method])}
              >
                {METHODS.map((item) => (
                  <option key={item} value={item}>{item}</option>
                ))}
              </UiSelect>
            </div>
            <div className="min-w-0 flex-1 -ms-px">
              <UiInput
                value={tab.url}
                onChange={(event) => onChange({ url: event.target.value, dirty: true })}
                size="sm"
                ariaLabel={t("apiTalk.editor.urlAria")}
                placeholder="https://api.example.com/users/{{id}}"
                dir="ltr"
                className="font-mono !rounded-s-none"
              />
            </div>
          </div>
        </div>
        <div className={PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS}>
          <AppButton
            type="button"
            intent="primary"
            size="sm"
            disabled={tab.isSending}
            onClick={onSend}
          >
            <Send className="h-3.5 w-3.5" />
            {tab.isSending ? t("apiTalk.editor.sending") : t("apiTalk.editor.send")}
          </AppButton>
          <span className={PAGE_TOOLBAR_ACTION_SEPARATOR_CLASS} aria-hidden="true" />
          <div ref={copyMenuRef} className="relative shrink-0">
            <AppButton
              type="button"
              aria-label={t("apiTalk.editor.copyAs")}
              aria-haspopup="menu"
              aria-expanded={copyMenuOpen}
              title={t("apiTalk.editor.copyAs")}
              className={cn(ICON_ACTION_BUTTON_MD_CLASS, ICON_ACTION_DUPLICATE_CLASS, "h-8 w-8 shrink-0")}
              onClick={() => setCopyMenuOpen((open) => !open)}
            >
              <Copy className="h-3.5 w-3.5" />
            </AppButton>
            {copyMenuOpen && typeof document !== "undefined"
              ? createPortal(
                <div
                  ref={copyMenuPanelRef}
                  className={cn(SPLIT_BUTTON_MENU_PANEL_FIXED_CLASS, copyMenuMotion.className, "min-w-[11rem]")}
                  data-overlay-kind={copyMenuMotion["data-overlay-kind"]}
                  data-overlay-origin={copyMenuMotion["data-overlay-origin"]}
                  data-overlay-dir={copyMenuMotion["data-overlay-dir"]}
                  style={copyMenuStyle}
                  role="menu"
                  aria-label={t("apiTalk.editor.copyAs")}
                >
                  {(Object.keys(SNIPPET_FORMAT_LABELS) as SnippetFormat[]).map((format) => (
                    <SplitButtonMenuItem key={format} onClick={() => copyAs(format)}>
                      {SNIPPET_FORMAT_LABELS[format]}
                    </SplitButtonMenuItem>
                  ))}
                </div>,
                document.body,
              )
              : null}
          </div>
          <span className={PAGE_TOOLBAR_ACTION_SEPARATOR_CLASS} aria-hidden="true" />
          <AppButton type="button" intent="secondary" size="sm" onClick={onSave} className="shrink-0">
            <Save className="h-3.5 w-3.5" />
            {t("apiTalk.common.save")}
          </AppButton>
        </div>
      </div>
      {tab.sendError ? (
        <p className="shrink-0 border-b border-rose-200 bg-rose-50 px-3 py-1.5 text-[11px] text-rose-600 sm:px-5">
          {tab.sendError}
        </p>
      ) : null}
      <div
        ref={splitContainerRef}
        className={cn("flex min-h-0 min-w-0 flex-1 flex-col", requestHeightSplit.isResizing && "select-none")}
      >
        <section
          className="flex min-h-0 shrink-0 flex-col overflow-hidden"
          style={{ height: `${requestHeightSplit.size}px` }}
        >
          <UiTabs items={requestTabs} ariaLabel={t("apiTalk.editor.requestConfigAria")} variant="line" panelLifecycle="lazy-keep" className="h-full min-h-0" />
        </section>

        <WorkspaceHorizontalSplitHandle
          {...requestHeightSplit.splitHandleProps}
          displayClassName="block"
          title={t("apiTalk.editor.resizeHandle")}
        />

        <section className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {tab.isSending || result ? (
            <div className="flex shrink-0 flex-wrap items-center gap-3 border-b border-slate-200 bg-slate-50/60 px-3 py-2">
              {tab.isSending ? (
                <span className="text-[11px] text-slate-500">{t("apiTalk.response.sendingRequest")}</span>
              ) : result ? (
                <>
                  <span className={`rounded border px-1.5 py-0.5 font-mono text-[11px] font-bold ${statusToneClass(result.status)}`}>
                    <bdi dir="ltr">{result.status}{HTTP_REASON_PHRASES[result.status] ? ` ${HTTP_REASON_PHRASES[result.status]}` : ""}</bdi>
                  </span>
                  <span className="text-[11px] text-slate-500">{t("apiTalk.response.time")} {result.durationMs} {t("apiTalk.common.ms")}</span>
                  <span className="text-[11px] text-slate-500">{t("apiTalk.response.size")} <bdi dir="ltr">{formatBytes(result.body)}</bdi></span>
                  {result.sentRequest ? (
                    <span className="text-[11px] text-slate-500" title={result.sentRequest.headerNames.join(", ") || t("apiTalk.response.noRequestHeaders")}>
                      {t("apiTalk.response.request")} <bdi dir="ltr">{result.sentRequest.method}</bdi> · {result.sentRequest.bodyByteLength > 0 ? (<>{t("apiTalk.response.requestBody")} <bdi dir="ltr">{result.sentRequest.bodyByteLength} B</bdi></>) : t("apiTalk.response.noRequestBody")}
                      {result.sentRequest.headerNames.length > 0 ? ` · ${result.sentRequest.headerNames.length} ${t("apiTalk.response.headerCount")}` : ""}
                    </span>
                  ) : null}
                  {result.truncated ? <span className="text-[11px] font-medium text-amber-600">{t("apiTalk.response.truncated")}</span> : null}
                </>
              ) : null}
            </div>
          ) : null}
          {unresolvedVariables.length > 0 ? (
            <p className="shrink-0 border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-800">
              {t("apiTalk.response.unresolvedVariables")} <bdi dir="ltr" className="font-mono">{unresolvedVariables.join(", ")}</bdi>
            </p>
          ) : null}
          {!result && !tab.isSending ? (
            <div className={cn("flex min-h-0 flex-1 items-center justify-center p-6 text-center text-xs", TEXT_MUTED_CLASS)}>
              {t("apiTalk.response.emptyHint")}
            </div>
          ) : (
          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
            <UiTabs
              items={responseTabs}
              selectedKey={responseTab}
              onSelectionChange={setResponseTab}
              ariaLabel={t("apiTalk.response.aria")}
              variant="line"
              panelLifecycle="lazy-keep"
              className="h-full min-h-0"
            />
          </div>
          )}
        </section>
      </div>
    </div>
  );
};
