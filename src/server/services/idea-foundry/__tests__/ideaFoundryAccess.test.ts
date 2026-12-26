import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { ActorContext } from '../../../types/requestContext';

const { person, repository } = vi.hoisted(() => ({
  person: (userId: number) => ({
    userId, displayName: `User ${userId}`, username: `user${userId}`, avatarUrl: null,
  }),
  repository: {
    createProductIdea: vi.fn(),
    getProductIdea: vi.fn(),
    listProductIdeas: vi.fn(),
    updateProductIdea: vi.fn(),
  },
}));

vi.mock('../../../domain/idea-foundry/ideaFoundryRepository', () => repository);
vi.mock('../../../domain/idea-foundry/ideaFoundryHomes', () => ({
  findIdeaPackageHome: () => undefined,
  findIdeaPackageSection: () => undefined,
  listIdeaPackageHomes: () => [],
}));
vi.mock('../../../domain/idea-foundry/ideaFoundryTeam', () => ({
  loadIdeaTeamPeopleByIds: async (ids: number[]) => new Map(ids.map((id) => [id, person(id)])),
}));

import { IdeaFoundryService } from '../ideaFoundry.service';

const CREATOR = 1;
const DECISION_MAKER = 2;
const COLLABORATOR = 3;
const OUTSIDER = 4;

const stored = {
  id: 'idea-1',
  icon: null,
  maturity: 'defining',
  targetKind: 'new-package',
  packageId: null,
  createdBy: CREATOR,
  decisionMaker: person(DECISION_MAKER),
  collaborators: [person(COLLABORATOR)],
};

const actor = (userId: number, isAdmin = false): ActorContext => ({ userId, isAdmin });

const payload = {
  title: 'Changed',
  description: 'Spark',
  frontOffice: 'Front',
  backOffice: 'Back',
  models: [{ id: 'model-1', name: 'Workshop model' }],
};

describe('who may change an idea (#327)', () => {
  const service = new IdeaFoundryService();

  beforeEach(() => {
    vi.clearAllMocks();
    repository.getProductIdea.mockResolvedValue(stored);
    repository.listProductIdeas.mockResolvedValue([stored]);
    repository.updateProductIdea.mockResolvedValue(stored);
  });

  it.each([
    ['the creator', actor(CREATOR)],
    ['the decision maker', actor(DECISION_MAKER)],
    ['a collaborator', actor(COLLABORATOR)],
    ['an administrator', actor(OUTSIDER, true)],
  ])('lets %s change it', async (_who, who) => {
    await expect(service.update(who, 'idea-1', payload)).resolves.toMatchObject({ canEdit: true });
    expect(repository.updateProductIdea).toHaveBeenCalledTimes(1);
  });

  it('refuses anyone else, also when they name themselves in the new team', async () => {
    const claim = { ...payload, decisionMaker: person(OUTSIDER), collaborators: [person(OUTSIDER)] };
    await expect(service.update(actor(OUTSIDER), 'idea-1', claim)).rejects.toMatchObject({ statusCode: 403 });
    expect(repository.updateProductIdea).not.toHaveBeenCalled();
  });

  it('refuses an outsider on an idea without a recorded creator', async () => {
    repository.getProductIdea.mockResolvedValue({ ...stored, createdBy: null });
    await expect(service.update(actor(OUTSIDER), 'idea-1', payload)).rejects.toMatchObject({ statusCode: 403 });
  });

  it('still shows the idea to everyone and says whether they may change it', async () => {
    await expect(service.get(actor(OUTSIDER), 'idea-1')).resolves.toMatchObject({ canEdit: false });
    await expect(service.list(actor(OUTSIDER))).resolves.toMatchObject([{ canEdit: false }]);
    await expect(service.list(actor(COLLABORATOR))).resolves.toMatchObject([{ canEdit: true }]);
  });
});
