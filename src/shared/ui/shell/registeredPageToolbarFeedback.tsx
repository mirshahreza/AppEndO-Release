import React, { createContext, useContext } from 'react';

type PageToolbarFeedbackComponent = React.ComponentType<{
  separatorBefore?: boolean;
  separatorAfter?: boolean;
}>;

const RegisteredPageToolbarFeedbackContext = createContext<PageToolbarFeedbackComponent | null>(null);

export function RegisteredPageToolbarFeedbackProvider({
  component,
  children,
}: {
  component: PageToolbarFeedbackComponent;
  children: React.ReactNode;
}): React.ReactElement {
  return (
    <RegisteredPageToolbarFeedbackContext.Provider value={component}>
      {children}
    </RegisteredPageToolbarFeedbackContext.Provider>
  );
}

export function PageToolbarFeedbackSlot({
  separatorBefore = true,
  separatorAfter = false,
}: {
  separatorBefore?: boolean;
  separatorAfter?: boolean;
}): React.ReactNode {
  const Component = useContext(RegisteredPageToolbarFeedbackContext);
  if (!Component) return null;
  return <Component separatorBefore={separatorBefore} separatorAfter={separatorAfter} />;
}