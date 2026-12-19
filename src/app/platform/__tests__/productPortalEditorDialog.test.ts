import { describe, expect, it } from 'vitest';
import {
  productPortalEditorListPath,
  resolveProductPortalEditorDialogTitle,
} from '../ProductPortalEditorDialog';

describe('product portal editor dialog', () => {
  it('finds the list path behind an editor route', () => {
    expect(productPortalEditorListPath('/iq/portal/poll/polls/edit/2')).toBe('/iq/portal/poll/polls');
    expect(productPortalEditorListPath('/iq/portal/shop/contents/new')).toBe('/iq/portal/shop/contents');
    expect(productPortalEditorListPath('/iq/portal/shop/contents')).toBeNull();
    expect(productPortalEditorListPath('/iq/portal/shop/contents/edit/7?tab=seo')).toBe('/iq/portal/shop/contents');
  });

  it('uses the page nav label for create and edit dialog titles', () => {
    const t = (key: string) => {
      if (key === 'nav.optional-product-object-create') return 'ثبت شیء جدید';
      if (key === 'nav.optional-product-object-edit') return 'ویرایش شیء';
      return key;
    };
    expect(
      resolveProductPortalEditorDialogTitle({
        pageKey: 'optional-product-object-create',
        pathname: '/ir/optional-product/objects/new',
        t,
      }),
    ).toBe('ثبت شیء جدید');
    expect(
      resolveProductPortalEditorDialogTitle({
        pageKey: 'optional-product-object-edit',
        pathname: '/ir/optional-product/objects/1/edit',
        t,
      }),
    ).toBe('ویرایش شیء');
  });
});
