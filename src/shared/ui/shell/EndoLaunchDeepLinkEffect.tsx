import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useCulture } from '../../../app/platform/CultureContext';
import { buildAiChatLaunchDescriptorForEntity } from '../../api/contracts/ai/caclLaunchCulture';
import {
  parseEndoLaunchFromSearchParams,
  setEndoLaunchOnSearchParams,
} from '../../routing/endoLaunchDeepLink';
import { launchEndoWithEntity } from './endoLaunch';
import { useEndoLaunchAvailable } from './useEndoLaunchAvailable';

const APPENDO_DEEP_LINK_SOURCE = 'appendo-query';

/**
 * When the URL carries `?appendo=v1.{type}.{id}`, open the AppEndO panel with that record once.
 */
export const EndoLaunchDeepLinkEffect: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { t } = useCulture();
  const launchAvailable = useEndoLaunchAvailable();
  const handledRef = useRef<string | null>(null);

  useEffect(() => {
    if (!launchAvailable) return;
    const params = new URLSearchParams(location.search);
    const ref = parseEndoLaunchFromSearchParams(params);
    if (!ref) return;

    const consumeKey = `${location.pathname}?${params.toString()}`;
    if (handledRef.current === consumeKey) return;
    handledRef.current = consumeKey;

    const descriptor = buildAiChatLaunchDescriptorForEntity(
      ref.type,
      ref.id,
      APPENDO_DEEP_LINK_SOURCE,
      t,
    );
    if (descriptor) {
      launchEndoWithEntity(descriptor);
    }

    const stripped = setEndoLaunchOnSearchParams(params, null);
    const search = stripped.toString();
    const nextPath = `${location.pathname}${search ? `?${search}` : ''}${location.hash}`;
    if (`${location.pathname}${location.search}${location.hash}` !== nextPath) {
      navigate(nextPath, { replace: true });
    }
  }, [launchAvailable, location.hash, location.pathname, location.search, navigate, t]);

  return null;
};