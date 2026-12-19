# Form help metadata

End-user help for model-driven forms lives in **Cultures → Translations**, not in studio-meta `interfaceNotes` or sidecar tables.

## Keys

| Subject | Key |
|--------|-----|
| Column | `data.help.{objectName}.column.{columnName}` |
| Relation | `data.help.{objectName}.relation.{relationKey}` |
| Form section (column group) | `data.help.{objectName}.group.{groupSlug}` |

`objectName` is the Latin schema object name on the edge model. `groupSlug` is `sanitizeLatinSlugInput` of the group title.

## Resolve (runtime)

`resolveDataHelp(t, key)` with `t(key, { missing: 'silent' })`. No help → no `i` icon.

## Authoring

`ADMIN` and `DEVELOPER` see a compact author chip after the label (`FormHelpAuthorTag`). Everyone else sees only `FieldHintTooltip` when help exists. Save path: `PATCH /api/platform/culture-translations/entry` (master English body).

## UI

- `FieldHintTooltip` renders simple Markdown in the tooltip.
- `RecordForm` accepts `dataHelpObjectName`, `formFieldGroups`, and `formGroupOrder`.
- Data Studio column/relation properties use `FormHelpEndUserEditor` (same Cultures source).

## Package export

`culture_keys` for exported edge models include existing `data.help.{objectName}.*` keys from the master bundle (`collectDataHelpCultureKeysForStudioMeta`).

## Must not

- Persist end-user help in `interfaceNotes` or parallel tables.
- Show `developerNotes` or model Story as end-user help.