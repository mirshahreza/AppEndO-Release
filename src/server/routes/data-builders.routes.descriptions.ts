import type { OperationDefinition } from '../services/api-catalog/operationRegistry';
import { coreOperation, NO_INPUT } from '../services/api-catalog/coreOperation';

/**
 * #321 Phase 2 — description contract of the builder side of data-api.routes.ts (data models and
 * Data API definitions), data-sources.routes.ts (schema browsing, rename, delete), the data source
 * pivot route (dashboard-canvas.routes.ts) and http-connections.routes.ts (rename, delete). All admin-only.
 * The everyday operations of these modules live in data-integration.routes.descriptions.ts.
 *
 * - Data models (`core.dataModels`): list, read, first page of rows, filter access; import a table
 *   or view, re-read its columns, change its title or read-only switch, delete it. Model changes
 *   never send columns, so they never alter a table.
 * - Data API (`core.dataApi`): create with the default operations, rename, delete.
 * - Data sources (`core.dataSources`): browse the schema (catalog, objects, fields, relations,
 *   definitions, dependencies, what a drop would affect), rename, delete, run a pivot.
 * - HTTP connections (`core.httpConnections`): rename and delete. Base URL and secret changes stay out:
 *   a new base URL would send the stored secret to another host.
 *
 * Marked in nonOperationRoutes.ts instead: raw SQL (datasheet query, query execute), DDL (objects,
 * foreign keys, truncate), datasheet row edits, whole editor documents (studio meta, filter
 * access), bodies carrying passwords or secrets, file downloads and editor plumbing.
 */

const dataModelId = { type: 'string', description: 'Data model id (from core.dataModels.list).', minLength: 1, maxLength: 200 } as const;
const dataApiId = { type: 'string', description: 'Data API id (from core.dataApi.list).', minLength: 1, maxLength: 200 } as const;
const dataSourceId = { type: 'string', description: 'Data source id (from core.dataSources.list).', minLength: 1, maxLength: 200 } as const;
const connectionId = { type: 'string', description: 'HTTP connection id (from core.httpConnections.list).', minLength: 1, maxLength: 200 } as const;
const objectName = { type: 'string', description: 'Name of the table, view, procedure or function (from core.dataSources.catalog), without schema prefix.', minLength: 1, maxLength: 200 } as const;
const functionKind = {
  type: 'string',
  description: 'Kind of function; required when objectType is FUNCTION.',
  enum: ['SCALAR', 'TABLE_VALUED'],
} as const;
const anyObjectType = {
  type: 'string',
  description: 'Kind of database object.',
  enum: ['TABLE', 'VIEW', 'PROCEDURE', 'FUNCTION'],
} as const;

export const DATA_BUILDER_OPERATIONS: OperationDefinition[] = [
  // ── Data models ────────────────────────────────────────────────────────────────────────────
  coreOperation('core.dataModels.list', {
    routes: [{ method: 'GET', path: '/api/data-api/models' }],
    summary: 'Lists the data models: the database tables and views imported into Data Studio (admins).',
    purpose: 'Answer "which tables are imported" and find a model id before reading its rows, building a Data API on it or deleting it. For the APIs built on models use core.dataApi.list.',
    lookupFor: 'data model',
    input: NO_INPUT,
    output: {
      fields: [
        { name: 'id', description: 'Data model id.' },
        { name: 'labels.title', description: 'Display title of the model.' },
        { name: 'dataSourceId', description: 'Data source the table or view lives in.' },
        { name: 'objectName', description: 'Table or view name in the database.' },
        { name: 'objectType', description: 'TABLE or VIEW.' },
        { name: 'readOnly', description: 'True when the model may not write rows.' },
        { name: 'status', description: 'draft, ready, or stale (the table changed since import).' },
        { name: 'columns', description: 'Columns with name, data type, nullability, primary and foreign key flags.' },
        { name: 'updated_at', description: 'Last change, ISO 8601.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dataModels.get', {
    routes: [{ method: 'GET', path: '/api/data-api/models/:id' }],
    summary: 'Reads one data model with its columns, primary key and relations (admins).',
    purpose: 'Answer "what columns does the orders model have" or "what is it related to". For its rows use core.dataModels.rows.',
    input: { type: 'object', properties: { id: dataModelId }, required: ['id'], additionalProperties: false },
    output: {
      fields: [
        { name: 'id', description: 'Data model id.' },
        { name: 'labels.title', description: 'Display title.' },
        { name: 'dataSourceId', description: 'Data source id.' },
        { name: 'objectName', description: 'Table or view name.' },
        { name: 'objectType', description: 'TABLE or VIEW.' },
        { name: 'columns', description: 'Columns with name, field, data type, allowNull, isPrimaryKey, isForeignKey and fkTarget.' },
        { name: 'primaryKey', description: 'Primary key column name, or names for a composite key.' },
        { name: 'associations', description: 'Relations to other models: kind, target model id, foreign key and alias.' },
        { name: 'readOnly', description: 'True when the model may not write rows.' },
        { name: 'status', description: 'draft, ready or stale.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dataModels.rows', {
    routes: [{ method: 'GET', path: '/api/data-api/models/:id/datasheet' }],
    summary: 'Reads the first page of rows of a data model\'s table or view (admins).',
    purpose: 'Answer "show me some rows of the orders table". Returns the first page only, with no filter.',
    input: { type: 'object', properties: { id: dataModelId }, required: ['id'], additionalProperties: false },
    output: {
      fields: [
        { name: 'columns', description: 'Columns shown, with name, field and data type.' },
        { name: 'rows', description: 'Row objects keyed by column field.' },
        { name: 'primaryKey', description: 'Primary key column name or names.' },
        { name: 'readOnly', description: 'True for views and read-only models.' },
        { name: 'limit', description: 'Most rows returned.' },
        { name: 'totalCount', description: 'Row count when fewer rows than the limit came back; otherwise absent.' },
        { name: 'selectSql', description: 'The SELECT sentence that was run.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dataModels.filterAccess', {
    routes: [{ method: 'GET', path: '/api/data-api/models/:id/query-surface-binding' }],
    summary: 'Reads who may filter a data model\'s lists on which columns and presets (admins).',
    purpose: 'Answer "which roles can filter orders by amount". Changing it is done in Data Studio.',
    input: { type: 'object', properties: { id: dataModelId }, required: ['id'], additionalProperties: false },
    output: {
      fields: [
        { name: 'item.edgeModelId', description: 'Data model id.' },
        { name: 'item.columnWhereGrants', description: 'Per column: mode (public, roles or users) and the role ids or user ids allowed.' },
        { name: 'item.presetGrants', description: 'Per filter preset: mode (public, roles or users) and the role ids or user ids allowed.' },
        { name: 'item.updatedAt', description: 'Last change, ISO 8601; absent when never saved.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dataModels.import', {
    routes: [{ method: 'POST', path: '/api/data-api/models/import' }],
    summary: 'Imports a database table or view as a data model, or re-reads it when it is already imported (admins).',
    purpose: 'Make a table usable in Data Studio and Data APIs. Find the table with core.dataSources.catalog first.',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        objectName: { type: 'string', description: 'Table or view name (from core.dataSources.catalog).', minLength: 1, maxLength: 200 },
        objectType: { type: 'string', description: 'TABLE (default) or VIEW.', enum: ['TABLE', 'VIEW'] },
        schema: { type: 'string', description: 'Database schema, such as dbo or public; leave empty for the default.', maxLength: 200 },
      },
      required: ['dataSourceId', 'objectName'],
      additionalProperties: false,
    },
    risk: 'sensitive',
  }),
  coreOperation('core.dataModels.refresh', {
    routes: [{ method: 'POST', path: '/api/data-api/models/:id/refresh' }],
    summary: 'Re-reads a data model\'s columns from its table after the table changed (admins).',
    purpose: 'Fix a stale model, such as "the orders table has a new column". Does not change the table.',
    input: { type: 'object', properties: { id: dataModelId }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
  coreOperation('core.dataModels.update', {
    routes: [{ method: 'PATCH', path: '/api/data-api/models/:id' }],
    summary: 'Changes a data model\'s display title or its read-only switch (admins).',
    purpose: 'Rename a model or stop its APIs from writing rows. Columns and relations are edited in Data Studio, not here.',
    input: {
      type: 'object',
      properties: {
        id: dataModelId,
        title: { type: 'string', description: 'New display title.', minLength: 1, maxLength: 200 },
        readOnly: { type: 'boolean', description: 'True to block row writes through this model; false to allow them.' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    run: async (args, { dispatch }) => {
      const body: Record<string, unknown> = {};
      if (typeof args.title === 'string' && args.title.trim()) body.labels = { title: args.title.trim() };
      if (typeof args.readOnly === 'boolean') body.readOnly = args.readOnly;
      if (Object.keys(body).length === 0) {
        return { statusCode: 400, body: { error: 'Give a title or readOnly.' } };
      }
      return dispatch({
        method: 'PATCH',
        path: `/api/data-api/models/${encodeURIComponent(String(args.id))}`,
        body,
      });
    },
  }),
  coreOperation('core.dataModels.delete', {
    routes: [{ method: 'DELETE', path: '/api/data-api/models/:id' }],
    summary: 'Deletes a data model together with the Data APIs and record policies built on it; the database table stays (admins).',
    purpose: 'Remove a model nobody uses. Check core.dataApi.list first: every Data API on this model goes too.',
    input: { type: 'object', properties: { id: dataModelId }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
    tags: ['destructive'],
  }),

  // ── Data API definitions ───────────────────────────────────────────────────────────────────
  coreOperation('core.dataApi.create', {
    routes: [{ method: 'POST', path: '/api/data-api/definitions' }],
    summary: 'Creates an unpublished Data API on a data model with the default list, read, create, update and delete endpoints (admins).',
    purpose: 'Start a REST API for a table. If the model already has an API with the same key or base path, that API is updated instead. Publish it with core.dataApi.publish.',
    input: {
      type: 'object',
      properties: {
        edgeModelId: { type: 'string', description: 'Data model id (from core.dataModels.list).', minLength: 1, maxLength: 200 },
        key: { type: 'string', description: 'Short unique key, lowercase with dashes, such as orders.', minLength: 1, maxLength: 100 },
        label: { type: 'string', description: 'Display name, such as Orders API.', minLength: 1, maxLength: 200 },
        basePath: { type: 'string', description: 'URL the endpoints answer under, such as /api/sales/orders.', minLength: 1, maxLength: 300 },
      },
      required: ['edgeModelId', 'key', 'label', 'basePath'],
      additionalProperties: false,
    },
    risk: 'sensitive',
  }),
  coreOperation('core.dataApi.rename', {
    routes: [{ method: 'PATCH', path: '/api/data-api/definitions/:id' }],
    summary: 'Renames a Data API (admins).',
    purpose: 'Change the display name only; its key, URL and endpoints stay as they are.',
    input: {
      type: 'object',
      properties: {
        id: dataApiId,
        label: { type: 'string', description: 'New display name.', minLength: 1, maxLength: 200 },
      },
      required: ['id', 'label'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
  coreOperation('core.dataApi.delete', {
    routes: [{ method: 'DELETE', path: '/api/data-api/definitions/:id' }],
    summary: 'Deletes a Data API so its endpoints stop existing (admins).',
    purpose: 'Remove an API for good. To take it offline but keep it, use core.dataApi.unpublish.',
    input: { type: 'object', properties: { id: dataApiId }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
    tags: ['destructive'],
  }),

  // ── Data sources: schema browsing ──────────────────────────────────────────────────────────
  coreOperation('core.dataSources.catalog', {
    routes: [{ method: 'GET', path: '/api/data-sources/schema-catalog' }],
    summary: 'Lists the names of the tables, views, procedures and functions in one database (admins).',
    purpose: 'Answer "which tables does the reporting database have" and find an object name. For column counts and keys use core.dataSources.objects.',
    lookupFor: 'database table',
    input: { type: 'object', properties: { dataSourceId }, required: ['dataSourceId'], additionalProperties: false },
    output: {
      fields: [
        { name: 'catalog.TABLE', description: 'Table names.' },
        { name: 'catalog.VIEW', description: 'View names.' },
        { name: 'catalog.PROCEDURE', description: 'Stored procedure names.' },
        { name: 'catalog.FUNCTION', description: 'Function names.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dataSources.objects', {
    routes: [{ method: 'GET', path: '/api/data-sources/objects' }],
    summary: 'Lists the objects of one kind in a database with their column count and primary key (admins).',
    purpose: 'Answer "which tables have no primary key" or "how many columns does each view have".',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        objectType: { ...anyObjectType, description: 'Kind of object to list; TABLE when omitted.' },
        functionKind: { ...functionKind, description: 'With objectType FUNCTION, only SCALAR or only TABLE_VALUED functions.' },
      },
      required: ['dataSourceId'],
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'items[].name', description: 'Object name.' },
        { name: 'items[].columnCount', description: 'Number of columns.' },
        { name: 'items[].primaryKey', description: 'Primary key column, or columns for a composite key; null when none.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dataSources.fields', {
    routes: [{ method: 'GET', path: '/api/data-sources/fields' }],
    summary: 'Lists the columns of one table, view, procedure or function in a database (admins).',
    purpose: 'Answer "what columns does the customers table have" straight from the database, imported or not.',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        objectType: { ...anyObjectType, description: 'Kind of object; TABLE when omitted.' },
        objectName,
      },
      required: ['dataSourceId', 'objectName'],
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'items[].name', description: 'Column name.' },
        { name: 'items[].dataType', description: 'Database data type, such as nvarchar(100) or int.' },
        { name: 'items[].suggestedFieldType', description: 'Platform field type suggested for this column.' },
        { name: 'items[].nullable', description: 'True when the column allows NULL.' },
        { name: 'items[].isPrimaryKey', description: 'True for primary key columns.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dataSources.relations', {
    routes: [{ method: 'GET', path: '/api/data-sources/relations' }],
    summary: 'Lists the foreign-key relations of one table with the tables it links to (admins).',
    purpose: 'Answer "what tables reference orders" or "which foreign keys does invoices have".',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        objectType: { type: 'string', description: 'TABLE (default) or VIEW; views have no foreign keys.', enum: ['TABLE', 'VIEW'] },
        objectName,
      },
      required: ['dataSourceId', 'objectName'],
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'data.focusObject', description: 'The table asked about.' },
        { name: 'data.relations', description: 'Foreign keys: fromTable, fromColumn, toTable, toColumn, constraintName, onDelete, onUpdate.' },
        { name: 'data.tables', description: 'Every table in those relations with its columns (name, dataType, isPrimaryKey).' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dataSources.objectDefinition', {
    routes: [{ method: 'GET', path: '/api/data-sources/objects/definition' }],
    summary: 'Reads the SQL source of a view, stored procedure or function (admins).',
    purpose: 'Answer "show me the code of the sales summary view". Read only; changing it is done in the editor.',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        objectType: { type: 'string', description: 'Kind of object.', enum: ['VIEW', 'PROCEDURE', 'FUNCTION'] },
        objectName,
        functionKind,
      },
      required: ['dataSourceId', 'objectType', 'objectName'],
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'definition', description: 'The SQL source text.' },
        { name: 'objectName', description: 'Object name.' },
        { name: 'objectType', description: 'VIEW, PROCEDURE or FUNCTION.' },
        { name: 'functionKind', description: 'SCALAR or TABLE_VALUED for functions, else null.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dataSources.dependencies', {
    routes: [{ method: 'GET', path: '/api/data-sources/objects/dependencies' }],
    summary: 'Lists what a database object uses and what uses it (admins).',
    purpose: 'Answer "which views and procedures use the orders table" before changing it.',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        objectType: anyObjectType,
        objectName,
        functionKind,
      },
      required: ['dataSourceId', 'objectType', 'objectName'],
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'dependencies.dependencies', description: 'Objects this one uses: objectName, objectKind and details.' },
        { name: 'dependencies.dependents', description: 'Objects that use this one: objectName, objectKind and details.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),
  coreOperation('core.dataSources.objectImpact', {
    routes: [{ method: 'GET', path: '/api/data-sources/objects/delete-preview' }],
    summary: 'Shows what dropping a database object would lose: its row count, columns and the data models that link to it (admins).',
    purpose: 'Answer "how many rows does the old logs table have" or "what breaks if we drop it". Dropping itself is not available from chat.',
    input: {
      type: 'object',
      properties: {
        dataSourceId,
        objectType: anyObjectType,
        objectName,
        functionKind,
      },
      required: ['dataSourceId', 'objectType', 'objectName'],
      additionalProperties: false,
    },
    output: {
      fields: [
        { name: 'preview.rowCount', description: 'Number of rows; null when it cannot be counted.' },
        { name: 'preview.totalFieldCount', description: 'Number of columns.' },
        { name: 'preview.fields', description: 'First columns: name, dataType, isPrimaryKey.' },
        { name: 'preview.relationImpact', description: 'For tables and views: the data model id, its outgoing relations and the models that point to it; null otherwise.' },
      ],
    },
    risk: 'read',
    tags: ['idempotent'],
  }),

  // ── Data sources: changes ──────────────────────────────────────────────────────────────────
  coreOperation('core.dataSources.rename', {
    routes: [{ method: 'PUT', path: '/api/data-sources/:id' }],
    summary: 'Renames a data source connection (admins).',
    purpose: 'Change the display name only; host, database, user and password stay as they are.',
    input: {
      type: 'object',
      properties: {
        id: dataSourceId,
        name: { type: 'string', description: 'New display name.', minLength: 1, maxLength: 200 },
      },
      required: ['id', 'name'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
  coreOperation('core.dataSources.delete', {
    routes: [{ method: 'DELETE', path: '/api/data-sources/:id' }],
    summary: 'Deletes a data source connection with every data model and Data API built on it; the database itself is not touched (admins).',
    purpose: 'Remove a database the platform no longer uses. The default data source cannot be deleted.',
    input: { type: 'object', properties: { id: dataSourceId }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
    tags: ['destructive'],
  }),
  coreOperation('core.dataSources.pivot', {
    routes: [{ method: 'POST', path: '/api/data-sources/:id/pivot' }],
    summary: 'Runs a pivot (grouped totals by rows and columns) on an analytics data source such as an OLAP bridge, MongoDB or Elasticsearch (admins).',
    purpose: 'Answer "total sales per region per month" from an analytics source. SQL databases need a published data model and are not served here.',
    input: {
      type: 'object',
      properties: {
        id: dataSourceId,
        specJson: {
          type: 'string',
          description: 'Pivot spec as JSON text: {"rows":[{"field":"region"}],"columns":[{"field":"date","grain":"month"}],"measures":[{"field":"amount","aggregation":"sum"}]}. Aggregation is sum, count, avg, min, max or countDistinct; grain is day, hour or month; optional "filters" and "totals":{"rows":true,"columns":true}.',
          minLength: 2,
          maxLength: 20000,
        },
      },
      required: ['id', 'specJson'],
      additionalProperties: false,
    },
    risk: 'write',
    tags: ['idempotent'],
    run: async (args, { dispatch }) => {
      let spec: unknown;
      try {
        spec = JSON.parse(String(args.specJson));
      } catch {
        return { statusCode: 400, body: { error: 'specJson is not valid JSON.' } };
      }
      return dispatch({
        method: 'POST',
        path: `/api/data-sources/${encodeURIComponent(String(args.id))}/pivot`,
        body: spec,
      });
    },
  }),

  // ── HTTP connections ───────────────────────────────────────────────────────────────────────
  coreOperation('core.httpConnections.rename', {
    routes: [{ method: 'PATCH', path: '/api/http-connections/:id' }],
    summary: 'Renames an HTTP connection (admins).',
    purpose: 'Change the display name only; the base URL, sign-in method and secret stay as they are.',
    input: {
      type: 'object',
      properties: {
        id: connectionId,
        name: { type: 'string', description: 'New display name.', minLength: 1, maxLength: 200 },
      },
      required: ['id', 'name'],
      additionalProperties: false,
    },
    risk: 'sensitive',
    tags: ['idempotent'],
  }),
  coreOperation('core.httpConnections.delete', {
    routes: [{ method: 'DELETE', path: '/api/http-connections/:id' }],
    summary: 'Deletes an HTTP connection and its stored secret (admins).',
    purpose: 'Remove an outside service the platform no longer calls; anything that calls it stops working.',
    input: { type: 'object', properties: { id: connectionId }, required: ['id'], additionalProperties: false },
    risk: 'sensitive',
    tags: ['destructive'],
  }),
];
