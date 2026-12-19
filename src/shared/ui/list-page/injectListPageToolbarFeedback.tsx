import React from 'react';
import { PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS } from '../surfaceClasses';
import { ListPageToolbarActionsEnd } from './ListPageToolbarActionsEnd';

const FEEDBACK_INJECTED_ATTR = 'data-feedback-toolbar-injected';

const classIncludesActionsCluster = (className: unknown): boolean => {
  if (typeof className !== 'string') return false;
  return className.includes('page-toolbar-actions-cluster')
    || className.includes(PAGE_TOOLBAR_ACTIONS_CLUSTER_CLASS);
};

const elementOwnsPageToolbarFeedback = (child: React.ReactElement): boolean => {
  if (child.type === ListPageToolbarActionsEnd) {
    return true;
  }
  if (typeof child.type === 'function') {
    const named = child.type as { name?: string; displayName?: string };
    const label = named.displayName ?? named.name ?? '';
    return label === 'VerticalMemberListToolbarActionsEnd';
  }
  return false;
};

const treeHasDedicatedPageToolbarFeedback = (node: React.ReactNode, depth = 0): boolean => {
  if (depth > 12) return false;
  let found = false;
  React.Children.forEach(node, (child) => {
    if (found || !React.isValidElement(child)) return;
    if (elementOwnsPageToolbarFeedback(child)) {
      found = true;
      return;
    }
    if (child.props?.children) {
      found = treeHasDedicatedPageToolbarFeedback(child.props.children, depth + 1);
    }
  });
  return found;
};

const alreadyInjected = (children: React.ReactNode): boolean => {
  let found = false;
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    if (child.type === ListPageToolbarActionsEnd) {
      found = true;
    }
    if (child.props?.[FEEDBACK_INJECTED_ATTR]) {
      found = true;
    }
    if (!found && child.props?.children) {
      found = alreadyInjected(child.props.children);
    }
  });
  return found;
};

const injectIntoTree = (node: React.ReactNode, depth = 0): React.ReactNode => {
  if (depth > 8) return node;
  return React.Children.map(node, (child) => {
    if (!React.isValidElement(child)) return child;

    if (classIncludesActionsCluster(child.props.className)) {
      const inner = child.props.children;
      if (alreadyInjected(inner) || treeHasDedicatedPageToolbarFeedback(inner)) {
        return child;
      }
      return React.cloneElement(
        child,
        { [FEEDBACK_INJECTED_ATTR]: 'true' },
        <>
          <ListPageToolbarActionsEnd separatorBefore={false} />
          {inner}
        </>,
      );
    }

    if (child.props?.children) {
      return React.cloneElement(child, {
        children: injectIntoTree(child.props.children, depth + 1),
      });
    }

    return child;
  });
};

export function injectListPageToolbarFeedback(children: React.ReactNode): React.ReactNode {
  if (alreadyInjected(children) || treeHasDedicatedPageToolbarFeedback(children)) {
    return children;
  }
  return injectIntoTree(children);
}