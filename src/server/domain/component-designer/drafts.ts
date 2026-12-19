export type {
  DesignerDraftMetadata,
  DesignerDraftRecord,
  DesignerDraftSummary,
  DesignerVersionMetadata,
  DesignerVersionRecord,
  DesignerVersionSummary,
  SaveDraftInput,
} from './draftTypes';

export {
  designerDraftStoragePaths,
  getDesignerDraft,
  getDesignerDraftVersion,
  listDesignerDrafts,
  listDesignerDraftVersions,
} from './draftIo';

import {
  designerDraftStoragePaths,
  getDesignerDraft,
  getDesignerDraftVersion,
  listDesignerDrafts,
  listDesignerDraftVersions,
} from './draftIo';

const listDesignerVersions = listDesignerDrafts;
const getDesignerVersion = getDesignerDraft;
const getDesignerVersionSnapshot = getDesignerDraftVersion;
const listDesignerVersionHistory = listDesignerDraftVersions;
const designerVersionStoragePaths = designerDraftStoragePaths;
