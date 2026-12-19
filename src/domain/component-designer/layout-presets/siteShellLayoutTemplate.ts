import type { TemplateNodeSeed } from '../types';

/** Public site chrome: skip link plus route outlet. Packages add their own header and footer. */
export const SITE_SHELL_LAYOUT_TEMPLATE: TemplateNodeSeed[] = [
  {
    type: 'container',
    paletteItemId: 'html.container',
    props: {
      className: 'site-shell min-h-0 h-full overflow-y-auto',
      dataTestId: 'site-layout',
    },
    children: [
      {
        type: 'link',
        paletteItemId: 'html.link',
        props: {
          text: 'Skip to site content',
          href: '#site-main',
          target: '_self',
          rel: '',
          className: 'site-shell-skip',
        },
      },
      {
        type: 'container',
        paletteItemId: 'html.container',
        props: {
          className: 'site-shell-main',
          id: 'site-main',
          tabIndex: -1,
        },
        children: [
          {
            type: 'system-slot',
            props: { slotId: 'core.shell.route-outlet', className: 'w-full' },
          },
        ],
      },
    ],
  },
];
