import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const model = () => ({
    findAll: vi.fn(async () => [] as unknown[]),
    findOne: vi.fn(),
    create: vi.fn(),
    update: vi.fn(async () => [0]),
    destroy: vi.fn(),
  });
  const transaction = { id: 'tx' };
  return {
    transaction,
    baseInfo: model(),
    contactMessage: model(),
    settingsAttribute: model(),
    userAttribute: model(),
    roleAttribute: model(),
    scopeMembership: model(),
    scopeMembershipEvent: model(),
    scopeRoleMembership: model(),
    scopeRoleMembershipEvent: model(),
    userProfile: model(),
    sequelize: {
      getDialect: () => 'mssql',
      query: vi.fn(async () => [[], 0]),
      transaction: vi.fn(async (fn: (tx: unknown) => Promise<void>) => fn(transaction)),
    },
  };
});

// Title-path recompute runs its own SQL against the control-plane DB; this test checks the
// row and FK remap only.
vi.mock('../baseInfoTitlePath', async (orig) => ({
  ...(await orig<typeof import('../baseInfoTitlePath')>()),
  recomputeBaseInfoTitlePathsForSubtree: vi.fn(async () => undefined),
}));
vi.mock('../../../db/controlPlaneSequelize', () => ({
  getControlPlaneSequelize: () => mocks.sequelize,
}));
vi.mock('../baseInfoSequelizeModels', async (orig) => ({
  ...(await orig<typeof import('../baseInfoSequelizeModels')>()),
  getBaseInfoModel: () => mocks.baseInfo,
  getContactMessageModel: () => mocks.contactMessage,
}));
vi.mock('../../attributes/attributeSequelizeModels', () => ({
  getSettingsAttributeModel: () => mocks.settingsAttribute,
  getUserAttributeModel: () => mocks.userAttribute,
  getRoleAttributeModel: () => mocks.roleAttribute,
}));
vi.mock('../../users/userSequelizeModels', () => ({
  getUserProfileModel: () => mocks.userProfile,
}));
vi.mock('../../scope-memberships/scopeMembershipSequelizeModels', () => ({
  getScopeMembershipModel: () => mocks.scopeMembership,
  getScopeMembershipEventModel: () => mocks.scopeMembershipEvent,
  getScopeRoleMembershipModel: () => mocks.scopeRoleMembership,
  getScopeRoleMembershipEventModel: () => mocks.scopeRoleMembershipEvent,
}));

import { renameBaseInfoSubtree } from '../treeRepository';

describe('renameBaseInfoSubtree', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.baseInfo.findAll.mockResolvedValue([{ id: '104.1' }]);
    mocks.baseInfo.findOne.mockResolvedValue({
      id: '104.1',
      parentId: '104',
      title: 'Support',
      shortName: null,
      viewOrder: '10.0000000000000000',
      note: null,
      metadata: null,
      value: 1,
      isActive: true,
      uiColor: null,
      uiHtml: null,
      createdAt: new Date('2026-01-01'),
      createdBy: null,
      updatedAt: null,
      updatedBy: null,
    });
  });

  it('creates the new row, remaps FK references, then deletes the old row in one transaction', async () => {
    await renameBaseInfoSubtree(['104.1', '105.1', '105', null, 1]);

    const tx = { transaction: mocks.transaction };
    expect(mocks.sequelize.transaction).toHaveBeenCalledTimes(1);
    expect(mocks.baseInfo.create).toHaveBeenCalledWith(
      expect.objectContaining({ id: '105.1', parentId: '105', viewOrder: 10, updatedBy: '1' }),
      tx,
    );
    expect(mocks.baseInfo.update).toHaveBeenCalledWith(
      { parentId: '105.1' },
      { where: { parentId: '104.1' }, ...tx },
    );
    expect(mocks.contactMessage.update).toHaveBeenCalledWith(
      { topicCode: '105.1' },
      { where: { topicCode: '104.1' }, ...tx },
    );
    expect(mocks.settingsAttribute.update).toHaveBeenCalledWith(
      { baseInfoRootId: '105.1' },
      { where: { baseInfoRootId: '104.1' }, ...tx },
    );
    expect(mocks.scopeMembership.update).toHaveBeenCalledWith(
      expect.objectContaining({ nodeId: '105.1', updatedBy: '1' }),
      { where: { nodeId: '104.1' }, ...tx },
    );
    expect(mocks.userProfile.update).toHaveBeenCalledWith(
      { genderCode: '105.1' },
      { where: { genderCode: '104.1' }, ...tx },
    );
    expect(mocks.userProfile.update).toHaveBeenCalledWith(
      { personTypeCode: '105.1' },
      { where: { personTypeCode: '104.1' }, ...tx },
    );
    expect(mocks.baseInfo.destroy).toHaveBeenCalledWith({ where: { id: '104.1' }, ...tx });
  });
});
