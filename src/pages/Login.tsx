import React, { useLayoutEffect } from 'react';
import { dismissAppBootSplash } from '../components/dismissAppBootSplash';
import { Login as LoginPage } from '../features/auth/LoginPage';
import { useAppBootQuery } from '../shared/api/queries/boot';
import { getShellIdentityExtension, isVerticalPackageEnabledOnBoot } from '../app/platform/clientVerticalExtension';

export const Login: React.FC = () => {
  useLayoutEffect(() => {
    dismissAppBootSplash();
  }, []);

  const boot = useAppBootQuery();
  const LoginPortalLinks = getShellIdentityExtension()?.slots.LoginPortalLinks;
  const showVerticalLinks = isVerticalPackageEnabledOnBoot(boot.data);

  return (
    <div className="flex min-h-screen flex-col">
      <div className="flex-1">
        <LoginPage />
      </div>
      {LoginPortalLinks && showVerticalLinks ? (
        <div className="flex justify-center px-4 pb-8">
          <div className="w-full max-w-[320px] rounded-xl border border-slate-200 bg-white px-2 py-1 shadow-sm">
            <LoginPortalLinks />
          </div>
        </div>
      ) : null}
    </div>
  );
};