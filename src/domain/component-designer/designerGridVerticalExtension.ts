/**
 * Designer grid symbols a vertical package fills in (member face, registered icon, image-fix cells, column rules).
 * Every symbol forwards to the implementation an installed package registers with
 * `registerDesignerGridVerticalExtension` (from its client boot module) and falls back to the inert stub (#163).
 * Generated from platformDesignerGridVerticalStub.ts: regenerate it when the stub changes.
 */
import { createElement, type ComponentType } from 'react';
import * as stub from './platformDesignerGridVerticalStub';

/** The symbols a package may provide; each one replaces the stub of the same name. */
export type DesignerGridVerticalExtension = { [K in keyof typeof stub]?: unknown };

const impls: DesignerGridVerticalExtension = {};
const pick = <K extends keyof typeof stub>(name: K): (typeof stub)[K] => (impls[name] ?? stub[name]) as (typeof stub)[K];

export let VERTICAL_MEMBER_DIRECTORY_MEMBERSHIP_FILTER_STORE_PATH: (typeof stub)['VERTICAL_MEMBER_DIRECTORY_MEMBERSHIP_FILTER_STORE_PATH'] extends string ? string : (typeof stub)['VERTICAL_MEMBER_DIRECTORY_MEMBERSHIP_FILTER_STORE_PATH'] extends number ? number : (typeof stub)['VERTICAL_MEMBER_DIRECTORY_MEMBERSHIP_FILTER_STORE_PATH'] = stub.VERTICAL_MEMBER_DIRECTORY_MEMBERSHIP_FILTER_STORE_PATH;
export let VERTICAL_MEMBER_IMAGE_FIX_PAGE_NAME: (typeof stub)['VERTICAL_MEMBER_IMAGE_FIX_PAGE_NAME'] extends string ? string : (typeof stub)['VERTICAL_MEMBER_IMAGE_FIX_PAGE_NAME'] extends number ? number : (typeof stub)['VERTICAL_MEMBER_IMAGE_FIX_PAGE_NAME'] = stub.VERTICAL_MEMBER_IMAGE_FIX_PAGE_NAME;
export let VERTICAL_MEMBER_LIST_AVATAR_IMAGE_CLASS: (typeof stub)['VERTICAL_MEMBER_LIST_AVATAR_IMAGE_CLASS'] extends string ? string : (typeof stub)['VERTICAL_MEMBER_LIST_AVATAR_IMAGE_CLASS'] extends number ? number : (typeof stub)['VERTICAL_MEMBER_LIST_AVATAR_IMAGE_CLASS'] = stub.VERTICAL_MEMBER_LIST_AVATAR_IMAGE_CLASS;
export let VERTICAL_MEMBER_LIST_AVATAR_PLACEHOLDER_CLASS: (typeof stub)['VERTICAL_MEMBER_LIST_AVATAR_PLACEHOLDER_CLASS'] extends string ? string : (typeof stub)['VERTICAL_MEMBER_LIST_AVATAR_PLACEHOLDER_CLASS'] extends number ? number : (typeof stub)['VERTICAL_MEMBER_LIST_AVATAR_PLACEHOLDER_CLASS'] = stub.VERTICAL_MEMBER_LIST_AVATAR_PLACEHOLDER_CLASS;
export let VERTICAL_MEMBER_QUICK_SEARCH_LIST_PAGE_SIZE: (typeof stub)['VERTICAL_MEMBER_QUICK_SEARCH_LIST_PAGE_SIZE'] extends string ? string : (typeof stub)['VERTICAL_MEMBER_QUICK_SEARCH_LIST_PAGE_SIZE'] extends number ? number : (typeof stub)['VERTICAL_MEMBER_QUICK_SEARCH_LIST_PAGE_SIZE'] = stub.VERTICAL_MEMBER_QUICK_SEARCH_LIST_PAGE_SIZE;
export let VERTICAL_MONTADHEMIN_INSTITUTE_FILTER_STORE_PATH: (typeof stub)['VERTICAL_MONTADHEMIN_INSTITUTE_FILTER_STORE_PATH'] extends string ? string : (typeof stub)['VERTICAL_MONTADHEMIN_INSTITUTE_FILTER_STORE_PATH'] extends number ? number : (typeof stub)['VERTICAL_MONTADHEMIN_INSTITUTE_FILTER_STORE_PATH'] = stub.VERTICAL_MONTADHEMIN_INSTITUTE_FILTER_STORE_PATH;
export let VERTICAL_MONTADHEMIN_INSTITUTE_MATCH_STORE_PATH: (typeof stub)['VERTICAL_MONTADHEMIN_INSTITUTE_MATCH_STORE_PATH'] extends string ? string : (typeof stub)['VERTICAL_MONTADHEMIN_INSTITUTE_MATCH_STORE_PATH'] extends number ? number : (typeof stub)['VERTICAL_MONTADHEMIN_INSTITUTE_MATCH_STORE_PATH'] = stub.VERTICAL_MONTADHEMIN_INSTITUTE_MATCH_STORE_PATH;
export let VERTICAL_PHONE_TEXT_GRID_PRIMARY_CLASS: (typeof stub)['VERTICAL_PHONE_TEXT_GRID_PRIMARY_CLASS'] extends string ? string : (typeof stub)['VERTICAL_PHONE_TEXT_GRID_PRIMARY_CLASS'] extends number ? number : (typeof stub)['VERTICAL_PHONE_TEXT_GRID_PRIMARY_CLASS'] = stub.VERTICAL_PHONE_TEXT_GRID_PRIMARY_CLASS;
export let VERTICAL_PHONE_TEXT_GRID_SECONDARY_CLASS: (typeof stub)['VERTICAL_PHONE_TEXT_GRID_SECONDARY_CLASS'] extends string ? string : (typeof stub)['VERTICAL_PHONE_TEXT_GRID_SECONDARY_CLASS'] extends number ? number : (typeof stub)['VERTICAL_PHONE_TEXT_GRID_SECONDARY_CLASS'] = stub.VERTICAL_PHONE_TEXT_GRID_SECONDARY_CLASS;
export let VERTICAL_PHONE_TEXT_SM_CLASS: (typeof stub)['VERTICAL_PHONE_TEXT_SM_CLASS'] extends string ? string : (typeof stub)['VERTICAL_PHONE_TEXT_SM_CLASS'] extends number ? number : (typeof stub)['VERTICAL_PHONE_TEXT_SM_CLASS'] = stub.VERTICAL_PHONE_TEXT_SM_CLASS;
export const VerticalElectoralProvinceFallbackCell = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalElectoralProvinceFallbackCell as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalElectoralProvinceFallbackCell;
export const VerticalFamilyHouseholdDialogHost = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalFamilyHouseholdDialogHost as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalFamilyHouseholdDialogHost;
export const VerticalFamilyHouseholdLinkTrigger = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalFamilyHouseholdLinkTrigger as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalFamilyHouseholdLinkTrigger;
export const VerticalHouseholdRegisteredIconCell = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalHouseholdRegisteredIconCell as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalHouseholdRegisteredIconCell;
export const VerticalImageFixListToolbar = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalImageFixListToolbar as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalImageFixListToolbar;
export const VerticalImageFixMemberActionsCell = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalImageFixMemberActionsCell as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalImageFixMemberActionsCell;
export const VerticalImageFixPageDialogHost = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalImageFixPageDialogHost as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalImageFixPageDialogHost;
export const VerticalImageFixRegistrationThumbsCell = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalImageFixRegistrationThumbsCell as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalImageFixRegistrationThumbsCell;
export const VerticalImageFixRuntimeDialogs = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalImageFixRuntimeDialogs as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalImageFixRuntimeDialogs;
export const VerticalInstituteLogoUploadField = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalInstituteLogoUploadField as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalInstituteLogoUploadField;
export const VerticalLegacyFieldFilterBarToggle = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalLegacyFieldFilterBarToggle as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalLegacyFieldFilterBarToggle;
export const VerticalMemberAvatarWithMembershipCode = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalMemberAvatarWithMembershipCode as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalMemberAvatarWithMembershipCode;
export const VerticalMemberDirectoryElectoralDivisionGridCell = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalMemberDirectoryElectoralDivisionGridCell as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalMemberDirectoryElectoralDivisionGridCell;
export const VerticalMemberDirectoryGridFaceCell = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalMemberDirectoryGridFaceCell as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalMemberDirectoryGridFaceCell;
export const VerticalMemberDirectoryLegacyFieldByFieldPanel = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalMemberDirectoryLegacyFieldByFieldPanel as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalMemberDirectoryLegacyFieldByFieldPanel;
export const VerticalMemberDirectoryLegacyFilterBarPanel = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalMemberDirectoryLegacyFilterBarPanel as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalMemberDirectoryLegacyFilterBarPanel;
export const VerticalMemberImageFixListFilterState = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalMemberImageFixListFilterState as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalMemberImageFixListFilterState;
export const VerticalMemberListScopedEditPageChrome = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalMemberListScopedEditPageChrome as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalMemberListScopedEditPageChrome;
export const VerticalMemberListScopedEditRuntimeDialogs = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalMemberListScopedEditRuntimeDialogs as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalMemberListScopedEditRuntimeDialogs;
export const VerticalMemberListToolbarActionsEnd = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalMemberListToolbarActionsEnd as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalMemberListToolbarActionsEnd;
export const VerticalMemberListToolbarRefreshControl = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalMemberListToolbarRefreshControl as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalMemberListToolbarRefreshControl;
export const VerticalMemberPersonalDocumentsLinkCell = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalMemberPersonalDocumentsLinkCell as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalMemberPersonalDocumentsLinkCell;
export const VerticalNewlineStackedLinesCell = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalNewlineStackedLinesCell as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalNewlineStackedLinesCell;
export const VerticalRejectionListRuntimeProvider = ((props: Record<string, unknown>) => {
  const impl = impls.VerticalRejectionListRuntimeProvider as ComponentType<Record<string, unknown>> | undefined;
  return impl ? createElement(impl, props) : null;
}) as unknown as typeof stub.VerticalRejectionListRuntimeProvider;
export const appendVerticalWaitedListMembershipActionsColumn = ((...args: unknown[]) => (pick('appendVerticalWaitedListMembershipActionsColumn') as (...a: unknown[]) => unknown)(...args)) as typeof stub.appendVerticalWaitedListMembershipActionsColumn;
export const applyVerticalMemberDirectoryElectoralColumnCellAlign = ((...args: unknown[]) => (pick('applyVerticalMemberDirectoryElectoralColumnCellAlign') as (...a: unknown[]) => unknown)(...args)) as typeof stub.applyVerticalMemberDirectoryElectoralColumnCellAlign;
export const applyVerticalMemberDirectoryListFaceColumnWidth = ((...args: unknown[]) => (pick('applyVerticalMemberDirectoryListFaceColumnWidth') as (...a: unknown[]) => unknown)(...args)) as typeof stub.applyVerticalMemberDirectoryListFaceColumnWidth;
export const applyVerticalMemberListScopedEditCharacterColumnChrome = ((...args: unknown[]) => (pick('applyVerticalMemberListScopedEditCharacterColumnChrome') as (...a: unknown[]) => unknown)(...args)) as typeof stub.applyVerticalMemberListScopedEditCharacterColumnChrome;
export const applyVerticalMemberNakhebinListColumn2Width = ((...args: unknown[]) => (pick('applyVerticalMemberNakhebinListColumn2Width') as (...a: unknown[]) => unknown)(...args)) as typeof stub.applyVerticalMemberNakhebinListColumn2Width;
export const applyVerticalMemberNakhebinListNameColumnWidth = ((...args: unknown[]) => (pick('applyVerticalMemberNakhebinListNameColumnWidth') as (...a: unknown[]) => unknown)(...args)) as typeof stub.applyVerticalMemberNakhebinListNameColumnWidth;
export const applyVerticalMembersAllListMembershipOnColumnWidth = ((...args: unknown[]) => (pick('applyVerticalMembersAllListMembershipOnColumnWidth') as (...a: unknown[]) => unknown)(...args)) as typeof stub.applyVerticalMembersAllListMembershipOnColumnWidth;
export const applyVerticalMembersAllListPhoneColumnWidth = ((...args: unknown[]) => (pick('applyVerticalMembersAllListPhoneColumnWidth') as (...a: unknown[]) => unknown)(...args)) as typeof stub.applyVerticalMembersAllListPhoneColumnWidth;
export const applyVerticalMembersAllListResidenceColumnWidth = ((...args: unknown[]) => (pick('applyVerticalMembersAllListResidenceColumnWidth') as (...a: unknown[]) => unknown)(...args)) as typeof stub.applyVerticalMembersAllListResidenceColumnWidth;
export const applyVerticalNakhebinListVotedColumnCenter = ((...args: unknown[]) => (pick('applyVerticalNakhebinListVotedColumnCenter') as (...a: unknown[]) => unknown)(...args)) as typeof stub.applyVerticalNakhebinListVotedColumnCenter;
export const buildClearVerticalMemberDirectoryLegacyFilterStorePatches = ((...args: unknown[]) => (pick('buildClearVerticalMemberDirectoryLegacyFilterStorePatches') as (...a: unknown[]) => unknown)(...args)) as typeof stub.buildClearVerticalMemberDirectoryLegacyFilterStorePatches;
export const buildVerticalMemberImageFixListFilterStorePatches = ((...args: unknown[]) => (pick('buildVerticalMemberImageFixListFilterStorePatches') as (...a: unknown[]) => unknown)(...args)) as typeof stub.buildVerticalMemberImageFixListFilterStorePatches;
export const collectVerticalMemberListScopedEditChromeFromGridFetches = ((...args: unknown[]) => (pick('collectVerticalMemberListScopedEditChromeFromGridFetches') as (...a: unknown[]) => unknown)(...args)) as typeof stub.collectVerticalMemberListScopedEditChromeFromGridFetches;
export const createDefaultVerticalMemberImageFixListFilters = ((...args: unknown[]) => (pick('createDefaultVerticalMemberImageFixListFilters') as (...a: unknown[]) => unknown)(...args)) as typeof stub.createDefaultVerticalMemberImageFixListFilters;
export const createVerticalMemberImageFixListFiltersForSimpleSearch = ((...args: unknown[]) => (pick('createVerticalMemberImageFixListFiltersForSimpleSearch') as (...a: unknown[]) => unknown)(...args)) as typeof stub.createVerticalMemberImageFixListFiltersForSimpleSearch;
export const documentUsesVerticalFamilyHouseholdCellClick = ((...args: unknown[]) => (pick('documentUsesVerticalFamilyHouseholdCellClick') as (...a: unknown[]) => unknown)(...args)) as typeof stub.documentUsesVerticalFamilyHouseholdCellClick;
export const enforceVerticalImageFixListActionsColumnGridDef = ((...args: unknown[]) => (pick('enforceVerticalImageFixListActionsColumnGridDef') as (...a: unknown[]) => unknown)(...args)) as typeof stub.enforceVerticalImageFixListActionsColumnGridDef;
export const enforceVerticalImageFixListDocumentsColumnGridDef = ((...args: unknown[]) => (pick('enforceVerticalImageFixListDocumentsColumnGridDef') as (...a: unknown[]) => unknown)(...args)) as typeof stub.enforceVerticalImageFixListDocumentsColumnGridDef;
export const enforceVerticalImageFixListMemberColumnGridDef = ((...args: unknown[]) => (pick('enforceVerticalImageFixListMemberColumnGridDef') as (...a: unknown[]) => unknown)(...args)) as typeof stub.enforceVerticalImageFixListMemberColumnGridDef;
export const enforceVerticalImageFixListRegisteredColumnGridDef = ((...args: unknown[]) => (pick('enforceVerticalImageFixListRegisteredColumnGridDef') as (...a: unknown[]) => unknown)(...args)) as typeof stub.enforceVerticalImageFixListRegisteredColumnGridDef;
export const enforceVerticalInstitutesIdColumnGridDef = ((...args: unknown[]) => (pick('enforceVerticalInstitutesIdColumnGridDef') as (...a: unknown[]) => unknown)(...args)) as typeof stub.enforceVerticalInstitutesIdColumnGridDef;
export const enforceVerticalMemberDirectoryElectoralColumnGridDef = ((...args: unknown[]) => (pick('enforceVerticalMemberDirectoryElectoralColumnGridDef') as (...a: unknown[]) => unknown)(...args)) as typeof stub.enforceVerticalMemberDirectoryElectoralColumnGridDef;
export const enforceVerticalMemberDirectoryJobTypePlaceColumnGridDef = ((...args: unknown[]) => (pick('enforceVerticalMemberDirectoryJobTypePlaceColumnGridDef') as (...a: unknown[]) => unknown)(...args)) as typeof stub.enforceVerticalMemberDirectoryJobTypePlaceColumnGridDef;
export const enforceVerticalMemberDirectoryListFaceColumnGridDef = ((...args: unknown[]) => (pick('enforceVerticalMemberDirectoryListFaceColumnGridDef') as (...a: unknown[]) => unknown)(...args)) as typeof stub.enforceVerticalMemberDirectoryListFaceColumnGridDef;
export const enforceVerticalMemberDirectorySegmentListRtlColumnGridDef = ((...args: unknown[]) => (pick('enforceVerticalMemberDirectorySegmentListRtlColumnGridDef') as (...a: unknown[]) => unknown)(...args)) as typeof stub.enforceVerticalMemberDirectorySegmentListRtlColumnGridDef;
export const enforceVerticalMemberNakhebinListNameColumnGridDef = ((...args: unknown[]) => (pick('enforceVerticalMemberNakhebinListNameColumnGridDef') as (...a: unknown[]) => unknown)(...args)) as typeof stub.enforceVerticalMemberNakhebinListNameColumnGridDef;
export const enforceVerticalMemberRejectionListElectoralAsGovernorateColumnGridDef = ((...args: unknown[]) => (pick('enforceVerticalMemberRejectionListElectoralAsGovernorateColumnGridDef') as (...a: unknown[]) => unknown)(...args)) as typeof stub.enforceVerticalMemberRejectionListElectoralAsGovernorateColumnGridDef;
export const enforceVerticalMemberRejectionListParityColumnGridDef = ((...args: unknown[]) => (pick('enforceVerticalMemberRejectionListParityColumnGridDef') as (...a: unknown[]) => unknown)(...args)) as typeof stub.enforceVerticalMemberRejectionListParityColumnGridDef;
export const enforceVerticalMembersAllListMembershipOnColumnGridDef = ((...args: unknown[]) => (pick('enforceVerticalMembersAllListMembershipOnColumnGridDef') as (...a: unknown[]) => unknown)(...args)) as typeof stub.enforceVerticalMembersAllListMembershipOnColumnGridDef;
export const enforceVerticalMembersAllListNakhebinColumnGridDef = ((...args: unknown[]) => (pick('enforceVerticalMembersAllListNakhebinColumnGridDef') as (...a: unknown[]) => unknown)(...args)) as typeof stub.enforceVerticalMembersAllListNakhebinColumnGridDef;
export const enforceVerticalMembersAllListPhoneColumnGridDef = ((...args: unknown[]) => (pick('enforceVerticalMembersAllListPhoneColumnGridDef') as (...a: unknown[]) => unknown)(...args)) as typeof stub.enforceVerticalMembersAllListPhoneColumnGridDef;
export const enforceVerticalMembersAllListResidenceColumnGridDef = ((...args: unknown[]) => (pick('enforceVerticalMembersAllListResidenceColumnGridDef') as (...a: unknown[]) => unknown)(...args)) as typeof stub.enforceVerticalMembersAllListResidenceColumnGridDef;
export const enforceVerticalNakhebinListFamilyCodeColumnGridDef = ((...args: unknown[]) => (pick('enforceVerticalNakhebinListFamilyCodeColumnGridDef') as (...a: unknown[]) => unknown)(...args)) as typeof stub.enforceVerticalNakhebinListFamilyCodeColumnGridDef;
export const enforceVerticalNakhebinListVotedColumnGridDef = ((...args: unknown[]) => (pick('enforceVerticalNakhebinListVotedColumnGridDef') as (...a: unknown[]) => unknown)(...args)) as typeof stub.enforceVerticalNakhebinListVotedColumnGridDef;
export const enforceVerticalNakhebinListWrapTextColumnGridDef = ((...args: unknown[]) => (pick('enforceVerticalNakhebinListWrapTextColumnGridDef') as (...a: unknown[]) => unknown)(...args)) as typeof stub.enforceVerticalNakhebinListWrapTextColumnGridDef;
export const formatVerticalMemberListMembershipOnCaption = ((...args: unknown[]) => (pick('formatVerticalMemberListMembershipOnCaption') as (...a: unknown[]) => unknown)(...args)) as typeof stub.formatVerticalMemberListMembershipOnCaption;
export const formatVerticalPersonListNameSecondLine = ((...args: unknown[]) => (pick('formatVerticalPersonListNameSecondLine') as (...a: unknown[]) => unknown)(...args)) as typeof stub.formatVerticalPersonListNameSecondLine;
export const gridColumnHasVerticalFamilyHouseholdCellClick = ((...args: unknown[]) => (pick('gridColumnHasVerticalFamilyHouseholdCellClick') as (...a: unknown[]) => unknown)(...args)) as typeof stub.gridColumnHasVerticalFamilyHouseholdCellClick;
export const verticalMemberDirectoryRowShowsFamilyHouseholdLink = ((...args: unknown[]) => (pick('verticalMemberDirectoryRowShowsFamilyHouseholdLink') as (...a: unknown[]) => unknown)(...args)) as typeof stub.verticalMemberDirectoryRowShowsFamilyHouseholdLink;
export const insertVerticalMemberRejectionListParityColumns = ((...args: unknown[]) => (pick('insertVerticalMemberRejectionListParityColumns') as (...a: unknown[]) => unknown)(...args)) as typeof stub.insertVerticalMemberRejectionListParityColumns;
export const isDeprecatedVerticalMembershipStatusShortName = ((...args: unknown[]) => (pick('isDeprecatedVerticalMembershipStatusShortName') as (...a: unknown[]) => unknown)(...args)) as typeof stub.isDeprecatedVerticalMembershipStatusShortName;
export const isVerticalInstitutesListGrid = ((...args: unknown[]) => (pick('isVerticalInstitutesListGrid') as (...a: unknown[]) => unknown)(...args)) as typeof stub.isVerticalInstitutesListGrid;
export const isVerticalLegacyProvinceFamilyComposite = ((...args: unknown[]) => (pick('isVerticalLegacyProvinceFamilyComposite') as (...a: unknown[]) => unknown)(...args)) as typeof stub.isVerticalLegacyProvinceFamilyComposite;
export const isVerticalMemberDirectoryElectoralStyleGridColumnId = ((...args: unknown[]) => (pick('isVerticalMemberDirectoryElectoralStyleGridColumnId') as (...a: unknown[]) => unknown)(...args)) as typeof stub.isVerticalMemberDirectoryElectoralStyleGridColumnId;
export const isVerticalMemberDirectoryListApiEndpoint = ((...args: unknown[]) => (pick('isVerticalMemberDirectoryListApiEndpoint') as (...a: unknown[]) => unknown)(...args)) as typeof stub.isVerticalMemberDirectoryListApiEndpoint;
export const isVerticalMemberDirectorySegmentListGrid = ((...args: unknown[]) => (pick('isVerticalMemberDirectorySegmentListGrid') as (...a: unknown[]) => unknown)(...args)) as typeof stub.isVerticalMemberDirectorySegmentListGrid;
export const isVerticalMemberImageFixListFromScope = ((...args: unknown[]) => (pick('isVerticalMemberImageFixListFromScope') as (...a: unknown[]) => unknown)(...args)) as typeof stub.isVerticalMemberImageFixListFromScope;
export const isVerticalMemberImageFixListScope = ((...args: unknown[]) => (pick('isVerticalMemberImageFixListScope') as (...a: unknown[]) => unknown)(...args)) as typeof stub.isVerticalMemberImageFixListScope;
export const isVerticalMemberListStructuredFieldByFieldLegacyScope = ((...args: unknown[]) => (pick('isVerticalMemberListStructuredFieldByFieldLegacyScope') as (...a: unknown[]) => unknown)(...args)) as typeof stub.isVerticalMemberListStructuredFieldByFieldLegacyScope;
export const isVerticalMemberQuickSearchListScope = ((...args: unknown[]) => (pick('isVerticalMemberQuickSearchListScope') as (...a: unknown[]) => unknown)(...args)) as typeof stub.isVerticalMemberQuickSearchListScope;
export const isVerticalMembersAllListGrid = ((...args: unknown[]) => (pick('isVerticalMembersAllListGrid') as (...a: unknown[]) => unknown)(...args)) as typeof stub.isVerticalMembersAllListGrid;
export const isVerticalNakhebinListGrid = ((...args: unknown[]) => (pick('isVerticalNakhebinListGrid') as (...a: unknown[]) => unknown)(...args)) as typeof stub.isVerticalNakhebinListGrid;
export const localizeVerticalMemberDirectoryListWhereFields = ((...args: unknown[]) => (pick('localizeVerticalMemberDirectoryListWhereFields') as (...a: unknown[]) => unknown)(...args)) as typeof stub.localizeVerticalMemberDirectoryListWhereFields;
export const mergeVerticalMemberDirectoryLegacyFilterQueryParams = ((...args: unknown[]) => (pick('mergeVerticalMemberDirectoryLegacyFilterQueryParams') as (...a: unknown[]) => unknown)(...args)) as typeof stub.mergeVerticalMemberDirectoryLegacyFilterQueryParams;
export const mergeVerticalMemberListScopedEditDesignerColumns = ((...args: unknown[]) => (pick('mergeVerticalMemberListScopedEditDesignerColumns') as (...a: unknown[]) => unknown)(...args)) as typeof stub.mergeVerticalMemberListScopedEditDesignerColumns;
export const omitVerticalMemberRejectedLocalManageCreatedAtColumn = ((...args: unknown[]) => (pick('omitVerticalMemberRejectedLocalManageCreatedAtColumn') as (...a: unknown[]) => unknown)(...args)) as typeof stub.omitVerticalMemberRejectedLocalManageCreatedAtColumn;
export const omitVerticalMemberRejectedLocalManageMembershipStatusUpdatedOnColumn = ((...args: unknown[]) => (pick('omitVerticalMemberRejectedLocalManageMembershipStatusUpdatedOnColumn') as (...a: unknown[]) => unknown)(...args)) as typeof stub.omitVerticalMemberRejectedLocalManageMembershipStatusUpdatedOnColumn;
export const omitVerticalMemberRejectedLocalManagePhoneColumn = ((...args: unknown[]) => (pick('omitVerticalMemberRejectedLocalManagePhoneColumn') as (...a: unknown[]) => unknown)(...args)) as typeof stub.omitVerticalMemberRejectedLocalManagePhoneColumn;
export const omitVerticalMemberRejectionListGovernorateColumn = ((...args: unknown[]) => (pick('omitVerticalMemberRejectionListGovernorateColumn') as (...a: unknown[]) => unknown)(...args)) as typeof stub.omitVerticalMemberRejectionListGovernorateColumn;
export const openVerticalFamilyHouseholdFromDesignerGrid = ((...args: unknown[]) => (pick('openVerticalFamilyHouseholdFromDesignerGrid') as (...a: unknown[]) => unknown)(...args)) as typeof stub.openVerticalFamilyHouseholdFromDesignerGrid;
export const openVerticalImageFixEditorFromDesignerGrid = ((...args: unknown[]) => (pick('openVerticalImageFixEditorFromDesignerGrid') as (...a: unknown[]) => unknown)(...args)) as typeof stub.openVerticalImageFixEditorFromDesignerGrid;
export const openVerticalMemberListScopedEditFromDesignerGrid = ((...args: unknown[]) => (pick('openVerticalMemberListScopedEditFromDesignerGrid') as (...a: unknown[]) => unknown)(...args)) as typeof stub.openVerticalMemberListScopedEditFromDesignerGrid;
export const parseVerticalMemberDirectoryGridListScopeLegacy = ((...args: unknown[]) => (pick('parseVerticalMemberDirectoryGridListScopeLegacy') as (...a: unknown[]) => unknown)(...args)) as typeof stub.parseVerticalMemberDirectoryGridListScopeLegacy;
export const readVerticalMemberImageFixListFiltersFromStore = ((...args: unknown[]) => (pick('readVerticalMemberImageFixListFiltersFromStore') as (...a: unknown[]) => unknown)(...args)) as typeof stub.readVerticalMemberImageFixListFiltersFromStore;
export const readVerticalNakhebinVoterNameLine1 = ((...args: unknown[]) => (pick('readVerticalNakhebinVoterNameLine1') as (...a: unknown[]) => unknown)(...args)) as typeof stub.readVerticalNakhebinVoterNameLine1;
export const readVerticalNakhebinVoterNameLine2 = ((...args: unknown[]) => (pick('readVerticalNakhebinVoterNameLine2') as (...a: unknown[]) => unknown)(...args)) as typeof stub.readVerticalNakhebinVoterNameLine2;
export const registerVerticalImageFixListRefreshHandler = ((...args: unknown[]) => (pick('registerVerticalImageFixListRefreshHandler') as (...a: unknown[]) => unknown)(...args)) as typeof stub.registerVerticalImageFixListRefreshHandler;
export const registerVerticalMemberListScopedEditListScope = ((...args: unknown[]) => (pick('registerVerticalMemberListScopedEditListScope') as (...a: unknown[]) => unknown)(...args)) as typeof stub.registerVerticalMemberListScopedEditListScope;
export const registerImageFixEditorPageMembers = ((...args: unknown[]) => (pick('registerImageFixEditorPageMembers') as (...a: unknown[]) => unknown)(...args)) as typeof stub.registerImageFixEditorPageMembers;
export const reorderVerticalMemberDirectoryElectoralColumnThird = ((...args: unknown[]) => (pick('reorderVerticalMemberDirectoryElectoralColumnThird') as (...a: unknown[]) => unknown)(...args)) as typeof stub.reorderVerticalMemberDirectoryElectoralColumnThird;
export const resolveVerticalInstituteDisplayLogoUrl = ((...args: unknown[]) => (pick('resolveVerticalInstituteDisplayLogoUrl') as (...a: unknown[]) => unknown)(...args)) as typeof stub.resolveVerticalInstituteDisplayLogoUrl;
export const resolveVerticalLegacyFieldFilterToolbarChrome = ((...args: unknown[]) => (pick('resolveVerticalLegacyFieldFilterToolbarChrome') as (...a: unknown[]) => unknown)(...args)) as typeof stub.resolveVerticalLegacyFieldFilterToolbarChrome;
export const resolveVerticalMemberDirectoryFamilyCode = ((...args: unknown[]) => (pick('resolveVerticalMemberDirectoryFamilyCode') as (...a: unknown[]) => unknown)(...args)) as typeof stub.resolveVerticalMemberDirectoryFamilyCode;
export const resolveVerticalMemberDirectoryFooterSortOptions = ((...args: unknown[]) => (pick('resolveVerticalMemberDirectoryFooterSortOptions') as (...a: unknown[]) => unknown)(...args)) as typeof stub.resolveVerticalMemberDirectoryFooterSortOptions;
export const resolveVerticalMemberDirectoryLegacyFieldFilterStorageKey = ((...args: unknown[]) => (pick('resolveVerticalMemberDirectoryLegacyFieldFilterStorageKey') as (...a: unknown[]) => unknown)(...args)) as typeof stub.resolveVerticalMemberDirectoryLegacyFieldFilterStorageKey;
export const resolveVerticalMemberDirectoryListScopeLegacy = ((...args: unknown[]) => (pick('resolveVerticalMemberDirectoryListScopeLegacy') as (...a: unknown[]) => unknown)(...args)) as typeof stub.resolveVerticalMemberDirectoryListScopeLegacy;
export const resolveVerticalMemberFaceCaption = ((...args: unknown[]) => (pick('resolveVerticalMemberFaceCaption') as (...a: unknown[]) => unknown)(...args)) as typeof stub.resolveVerticalMemberFaceCaption;
export const resolveVerticalMemberJobTypePlaceLines = ((...args: unknown[]) => (pick('resolveVerticalMemberJobTypePlaceLines') as (...a: unknown[]) => unknown)(...args)) as typeof stub.resolveVerticalMemberJobTypePlaceLines;
export const resolveVerticalMemberListScopedEditProfile = ((...args: unknown[]) => (pick('resolveVerticalMemberListScopedEditProfile') as (...a: unknown[]) => unknown)(...args)) as typeof stub.resolveVerticalMemberListScopedEditProfile;
export const resolveVerticalMemberMembershipListActionsFromPathname = ((...args: unknown[]) => (pick('resolveVerticalMemberMembershipListActionsFromPathname') as (...a: unknown[]) => unknown)(...args)) as typeof stub.resolveVerticalMemberMembershipListActionsFromPathname;
export const resolveVerticalMemberMembershipListActionsKind = ((...args: unknown[]) => (pick('resolveVerticalMemberMembershipListActionsKind') as (...a: unknown[]) => unknown)(...args)) as typeof stub.resolveVerticalMemberMembershipListActionsKind;
export const resolveVerticalStackedLinesTextAlignFromGridColumn = ((...args: unknown[]) => (pick('resolveVerticalStackedLinesTextAlignFromGridColumn') as (...a: unknown[]) => unknown)(...args)) as typeof stub.resolveVerticalStackedLinesTextAlignFromGridColumn;
export const rowShowsVerticalFamilyHouseholdCellClick = ((...args: unknown[]) => (pick('rowShowsVerticalFamilyHouseholdCellClick') as (...a: unknown[]) => unknown)(...args)) as typeof stub.rowShowsVerticalFamilyHouseholdCellClick;
export const rowShowsVerticalImageFixEditorCellClick = ((...args: unknown[]) => (pick('rowShowsVerticalImageFixEditorCellClick') as (...a: unknown[]) => unknown)(...args)) as typeof stub.rowShowsVerticalImageFixEditorCellClick;
export const rowShowsVerticalMemberListScopedEditCellClick = ((...args: unknown[]) => (pick('rowShowsVerticalMemberListScopedEditCellClick') as (...a: unknown[]) => unknown)(...args)) as typeof stub.rowShowsVerticalMemberListScopedEditCellClick;
export const shouldAllowRegistrationPersonalPhotoInListFaceColumn = ((...args: unknown[]) => (pick('shouldAllowRegistrationPersonalPhotoInListFaceColumn') as (...a: unknown[]) => unknown)(...args)) as typeof stub.shouldAllowRegistrationPersonalPhotoInListFaceColumn;
export const shouldHideVerticalMemberDirectoryGridColumn = ((...args: unknown[]) => (pick('shouldHideVerticalMemberDirectoryGridColumn') as (...a: unknown[]) => unknown)(...args)) as typeof stub.shouldHideVerticalMemberDirectoryGridColumn;
export const shouldHideVerticalMemberQuickSearchGridColumn = ((...args: unknown[]) => (pick('shouldHideVerticalMemberQuickSearchGridColumn') as (...a: unknown[]) => unknown)(...args)) as typeof stub.shouldHideVerticalMemberQuickSearchGridColumn;
export const shouldHideMemberDirectoryTrackingCodeColumn = ((...args: unknown[]) => (pick('shouldHideMemberDirectoryTrackingCodeColumn') as (...a: unknown[]) => unknown)(...args)) as typeof stub.shouldHideMemberDirectoryTrackingCodeColumn;
export const shouldHideMemberRegisteredIconColumnOnMemberDirectoryGrid = ((...args: unknown[]) => (pick('shouldHideMemberRegisteredIconColumnOnMemberDirectoryGrid') as (...a: unknown[]) => unknown)(...args)) as typeof stub.shouldHideMemberRegisteredIconColumnOnMemberDirectoryGrid;
export const shouldHideMembershipOnColumnOnMemberDirectoryGrid = ((...args: unknown[]) => (pick('shouldHideMembershipOnColumnOnMemberDirectoryGrid') as (...a: unknown[]) => unknown)(...args)) as typeof stub.shouldHideMembershipOnColumnOnMemberDirectoryGrid;
export const splitVerticalHouseholdMemberNameLines = ((...args: unknown[]) => (pick('splitVerticalHouseholdMemberNameLines') as (...a: unknown[]) => unknown)(...args)) as typeof stub.splitVerticalHouseholdMemberNameLines;
export const useVerticalFamilyHouseholdDialog = ((...args: unknown[]) => (pick('useVerticalFamilyHouseholdDialog') as (...a: unknown[]) => unknown)(...args)) as typeof stub.useVerticalFamilyHouseholdDialog;
export const useVerticalLegacyFieldFilterBarMode = ((...args: unknown[]) => (pick('useVerticalLegacyFieldFilterBarMode') as (...a: unknown[]) => unknown)(...args)) as typeof stub.useVerticalLegacyFieldFilterBarMode;

/** Called by a package's client boot module before the app renders. Later calls add to earlier ones. */
export function registerDesignerGridVerticalExtension(next: DesignerGridVerticalExtension): void {
  for (const [name, value] of Object.entries(next)) {
    if (value === undefined || !(name in stub)) continue;
    (impls as Record<string, unknown>)[name] = value;
  }
  if (next.VERTICAL_MEMBER_DIRECTORY_MEMBERSHIP_FILTER_STORE_PATH !== undefined) VERTICAL_MEMBER_DIRECTORY_MEMBERSHIP_FILTER_STORE_PATH = next.VERTICAL_MEMBER_DIRECTORY_MEMBERSHIP_FILTER_STORE_PATH as typeof VERTICAL_MEMBER_DIRECTORY_MEMBERSHIP_FILTER_STORE_PATH;
  if (next.VERTICAL_MEMBER_IMAGE_FIX_PAGE_NAME !== undefined) VERTICAL_MEMBER_IMAGE_FIX_PAGE_NAME = next.VERTICAL_MEMBER_IMAGE_FIX_PAGE_NAME as typeof VERTICAL_MEMBER_IMAGE_FIX_PAGE_NAME;
  if (next.VERTICAL_MEMBER_LIST_AVATAR_IMAGE_CLASS !== undefined) VERTICAL_MEMBER_LIST_AVATAR_IMAGE_CLASS = next.VERTICAL_MEMBER_LIST_AVATAR_IMAGE_CLASS as typeof VERTICAL_MEMBER_LIST_AVATAR_IMAGE_CLASS;
  if (next.VERTICAL_MEMBER_LIST_AVATAR_PLACEHOLDER_CLASS !== undefined) VERTICAL_MEMBER_LIST_AVATAR_PLACEHOLDER_CLASS = next.VERTICAL_MEMBER_LIST_AVATAR_PLACEHOLDER_CLASS as typeof VERTICAL_MEMBER_LIST_AVATAR_PLACEHOLDER_CLASS;
  if (next.VERTICAL_MEMBER_QUICK_SEARCH_LIST_PAGE_SIZE !== undefined) VERTICAL_MEMBER_QUICK_SEARCH_LIST_PAGE_SIZE = next.VERTICAL_MEMBER_QUICK_SEARCH_LIST_PAGE_SIZE as typeof VERTICAL_MEMBER_QUICK_SEARCH_LIST_PAGE_SIZE;
  if (next.VERTICAL_MONTADHEMIN_INSTITUTE_FILTER_STORE_PATH !== undefined) VERTICAL_MONTADHEMIN_INSTITUTE_FILTER_STORE_PATH = next.VERTICAL_MONTADHEMIN_INSTITUTE_FILTER_STORE_PATH as typeof VERTICAL_MONTADHEMIN_INSTITUTE_FILTER_STORE_PATH;
  if (next.VERTICAL_MONTADHEMIN_INSTITUTE_MATCH_STORE_PATH !== undefined) VERTICAL_MONTADHEMIN_INSTITUTE_MATCH_STORE_PATH = next.VERTICAL_MONTADHEMIN_INSTITUTE_MATCH_STORE_PATH as typeof VERTICAL_MONTADHEMIN_INSTITUTE_MATCH_STORE_PATH;
  if (next.VERTICAL_PHONE_TEXT_GRID_PRIMARY_CLASS !== undefined) VERTICAL_PHONE_TEXT_GRID_PRIMARY_CLASS = next.VERTICAL_PHONE_TEXT_GRID_PRIMARY_CLASS as typeof VERTICAL_PHONE_TEXT_GRID_PRIMARY_CLASS;
  if (next.VERTICAL_PHONE_TEXT_GRID_SECONDARY_CLASS !== undefined) VERTICAL_PHONE_TEXT_GRID_SECONDARY_CLASS = next.VERTICAL_PHONE_TEXT_GRID_SECONDARY_CLASS as typeof VERTICAL_PHONE_TEXT_GRID_SECONDARY_CLASS;
  if (next.VERTICAL_PHONE_TEXT_SM_CLASS !== undefined) VERTICAL_PHONE_TEXT_SM_CLASS = next.VERTICAL_PHONE_TEXT_SM_CLASS as typeof VERTICAL_PHONE_TEXT_SM_CLASS;
}
