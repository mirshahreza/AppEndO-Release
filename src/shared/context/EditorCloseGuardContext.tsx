import React from 'react';

type SetUnsaved = (id: string, unsaved: boolean) => void;

const EditorCloseGuardContext = React.createContext<SetUnsaved | null>(null);

/**
 * Tells the dialog an editor page is shown in that the page has unsaved changes, so its close
 * button and Escape ask first. Does nothing when the page is not in such a dialog.
 */
export function useEditorUnsavedChanges(hasUnsavedChanges: boolean): void {
  const setUnsaved = React.useContext(EditorCloseGuardContext);
  const id = React.useId();
  React.useEffect(() => {
    if (!setUnsaved || !hasUnsavedChanges) return undefined;
    setUnsaved(id, true);
    return () => setUnsaved(id, false);
  }, [hasUnsavedChanges, id, setUnsaved]);
}

/** For the dialog that holds the page: wrap the page in `EditorCloseGuardProvider`, ask `hasUnsavedChanges` on close. */
export function useEditorCloseGuard() {
  const unsavedIds = React.useRef(new Set<string>());
  const setUnsaved = React.useCallback<SetUnsaved>((id, unsaved) => {
    if (unsaved) unsavedIds.current.add(id);
    else unsavedIds.current.delete(id);
  }, []);
  const hasUnsavedChanges = React.useCallback(() => unsavedIds.current.size > 0, []);
  return { setUnsaved, hasUnsavedChanges };
}

export const EditorCloseGuardProvider = EditorCloseGuardContext.Provider;
