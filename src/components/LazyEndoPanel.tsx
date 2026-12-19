import React, { Suspense, lazy, useEffect, useId, useState } from 'react';
import type { AiPageContext } from '../shared/api/contracts/ai/pageContext';
import { claimEndoHost, releaseEndoHost } from '../shared/ui/shell/endoHostRegistry';

type LazyEndoPanelProps = {
  isOpen: boolean;
  onClose: () => void;
  pageContext?: AiPageContext;
  /** Higher priority wins when multiple hosts mount (global host uses 100). */
  hostPriority?: number;
};

const EndoPanelLazy = lazy(async () => {
  const module = await import('./EndoPanel');
  return { default: module.EndoPanel };
});

export const LazyEndoPanel = ({
  isOpen,
  onClose,
  pageContext,
  hostPriority = 0,
}: LazyEndoPanelProps) => {
  const hostId = useId();
  const [isHostOwner, setIsHostOwner] = useState(false);

  useEffect(() => {
    const ownsHost = claimEndoHost(hostId, hostPriority);
    setIsHostOwner(ownsHost);
    return () => {
      releaseEndoHost(hostId);
      setIsHostOwner(false);
    };
  }, [hostId, hostPriority]);

  if (!isHostOwner || !isOpen) {
    return null;
  }

  return (
    <Suspense fallback={null}>
      <EndoPanelLazy isOpen={isOpen} onClose={onClose} pageContext={pageContext} />
    </Suspense>
  );
};
