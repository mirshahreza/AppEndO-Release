# Auto-CRUD (developer guide)

The **Auto-CRUD wizard** generates Server Functions and REST routes from an existing **edge** table (schema introspection via Data Studio / data sources). It accelerates admin APIs and CRUD backends; portal UI may still use **CRUD Set** or Component Designer separately.

User procedures: [../how-to/auto-crud/](../how-to/README.md).

## Wizard flow (conceptual)

1. **Launch** wizard from studio ([launch-auto-crud-wizard](../how-to/auto-crud/launch-auto-crud-wizard.md)).
2. **Pick** data source, schema, and table ([auto-crud-pick-schema-table](../how-to/auto-crud/auto-crud-pick-schema-table.md)).
3. **Configure routes** (paths, methods, field read/write sets) ([auto-crud-configure-routes](../how-to/auto-crud/auto-crud-configure-routes.md)).
4. **Preview** generated code ([auto-crud-preview-generated-code](../how-to/auto-crud/auto-crud-preview-generated-code.md)).
5. **Persist** functions to workspace ([auto-crud-create-functions-from-wizard](../how-to/auto-crud/auto-crud-create-functions-from-wizard.md)).

## Generated artifacts

- TypeScript handler under `workspace/server-functions/custom/`
- Metadata linking **edge API definition** and **edge model** IDs
- OpenAPI entries merged into function registry

Treat generated files like hand-written functions for **access control**, **exposure**, and **tests**.

## REST naming

Follow platform REST conventions from Data Studio shard ([data-studio.md](../standards/data-studio.md)):

- Plural resource paths
- PK in path for single-resource operations
- Consistent error envelopes

Greenfield: no dual parsers or legacy aliases for the same route.

## When not to use Auto-CRUD

- Complex transactional writes spanning tables → domain service + hand-written function
- Heavy record policy → configure policy before exposing generated routes
- Public internet exposure without review → complete api-exposure checklist

## Regeneration

Schema changes may require re-run wizard or manual model update in Data Studio. Avoid orphan handlers pointing at dropped columns.

## Related

- [server-functions-dev.md](./server-functions-dev.md)
- [../product/data-sources.md](../product/data-sources.md)
- CRUD UI: [crud-set.md](../standards/crud-set.md)