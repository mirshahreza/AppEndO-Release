import React, { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import type { CrudSetSpec } from '../../../domain/component-designer/crudSetSpec';
import { matchCrudSetHandoff, type CrudSetOpenRequest, type EndoFormHandoff } from './endoFormHandoff';

/**
 * #31 (decision 18) — the hand-off a published page took from `?endoForm=<id>`, for the CRUD Sets
 * on it. The first CRUD Set whose create or patch form calls the hand-off's endpoint claims it;
 * nobody else can after that. Nothing matching: nothing opens.
 */
type EndoFormHandoffClaim = {
  claim: (spec: CrudSetSpec) => CrudSetOpenRequest | null;
};

const EndoFormHandoffContext = createContext<EndoFormHandoffClaim | null>(null);

export const EndoFormHandoffProvider: React.FC<{ handoff: EndoFormHandoff | null; children: React.ReactNode }> = ({
  handoff,
  children,
}) => {
  const claimed = useRef(false);
  const value = useMemo<EndoFormHandoffClaim | null>(() => {
    claimed.current = false;
    if (!handoff) return null;
    return {
      claim: (spec) => {
        if (claimed.current) return null;
        const request = matchCrudSetHandoff(spec, handoff);
        if (request) claimed.current = true;
        return request;
      },
    };
  }, [handoff]);
  return <EndoFormHandoffContext.Provider value={value}>{children}</EndoFormHandoffContext.Provider>;
};

/** The form a CRUD Set should open from the page's hand-off, once; `null` when it is not this one. */
export const useEndoFormHandoffOpenRequest = (spec: CrudSetSpec | null): CrudSetOpenRequest | null => {
  const context = useContext(EndoFormHandoffContext);
  const [request, setRequest] = useState<CrudSetOpenRequest | null>(null);
  useEffect(() => {
    if (!context || !spec) return;
    const claimedRequest = context.claim(spec);
    if (claimedRequest) setRequest(claimedRequest);
  }, [context, spec]);
  return request;
};
