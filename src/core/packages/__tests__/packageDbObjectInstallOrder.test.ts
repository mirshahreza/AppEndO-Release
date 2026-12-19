import { describe, expect, it } from 'vitest';

import {
  findPackageDbHardForwardReferences,
  orderPackageDbScripts,
  PackageDbObjectOrderCycleError,
  type PackageDbScriptSource,
} from '../packageDbObjectInstallOrder';

function script(id: string, sql: string): PackageDbScriptSource {
  return { id, sql };
}

describe('packageDbObjectInstallOrder', () => {
  it('keeps the tie-break order when scripts do not depend on each other', () => {
    const scripts = [
      script('b.sql', 'CREATE TABLE dbo.beta (id INT NOT NULL);'),
      script('a.sql', 'CREATE TABLE dbo.alpha (id INT NOT NULL);'),
    ];
    const ordered = orderPackageDbScripts(scripts, ['a.sql', 'b.sql']).map((item) => item.id);
    expect(ordered).toEqual(['a.sql', 'b.sql']);
  });

  it('places a function before a view that calls it, ahead of manual priority', () => {
    const scripts = [
      script(
        'view.sql',
        'CREATE OR ALTER VIEW dbo.demo_view AS SELECT dbo.demo_fn(1) AS n;',
      ),
      script(
        'fn.sql',
        `CREATE OR ALTER FUNCTION dbo.demo_fn(@n INT)
RETURNS INT AS BEGIN RETURN @n; END;`,
      ),
    ];
    const ordered = orderPackageDbScripts(scripts, ['view.sql', 'fn.sql']).map((item) => item.id);
    expect(ordered).toEqual(['fn.sql', 'view.sql']);
    expect(findPackageDbHardForwardReferences(scripts)).toEqual([
      { consumerId: 'view.sql', objectName: 'demo_fn', providerId: 'fn.sql' },
    ]);
    expect(findPackageDbHardForwardReferences(
      orderPackageDbScripts(scripts, ['view.sql', 'fn.sql']),
    )).toEqual([]);
  });

  it('orders a computed column and a CHECK after the function they call', () => {
    const scripts = [
      script(
        'alter.sql',
        `ALTER TABLE dbo.item ADD amount AS (dbo.price_fn(1));
ALTER TABLE dbo.item ADD CONSTRAINT ck_item CHECK (dbo.price_fn(1) > 0);`,
      ),
      script(
        'fn.sql',
        `CREATE OR ALTER FUNCTION dbo.price_fn(@n INT)
RETURNS INT AS BEGIN RETURN @n; END;`,
      ),
    ];
    expect(orderPackageDbScripts(scripts, ['alter.sql', 'fn.sql']).map((item) => item.id)).toEqual([
      'fn.sql',
      'alter.sql',
    ]);
  });

  it('orders an ALTER column before a view that reads it', () => {
    const scripts = [
      script(
        'view.sql',
        'CREATE VIEW dbo.item_view AS SELECT i.extra_flag FROM dbo.item i;',
      ),
      script('alter.sql', 'ALTER TABLE dbo.item ADD extra_flag INT NULL;'),
    ];
    expect(orderPackageDbScripts(scripts, ['view.sql', 'alter.sql']).map((item) => item.id)).toEqual([
      'alter.sql',
      'view.sql',
    ]);
  });

  it('does not treat a base-table column as introduced by a later ALTER', () => {
    const scripts = [
      script('table.sql', 'CREATE TABLE dbo.item (id INT NOT NULL, extra_flag INT NULL);'),
      script('alter.sql', 'ALTER TABLE dbo.item ADD extra_flag INT NULL;'),
      script('view.sql', 'CREATE VIEW dbo.item_view AS SELECT i.extra_flag FROM dbo.item i;'),
    ];
    const ordered = orderPackageDbScripts(scripts, ['table.sql', 'view.sql', 'alter.sql']).map((item) => item.id);
    expect(ordered).toEqual(['table.sql', 'view.sql', 'alter.sql']);
  });

  it('sorts procedure references when that does not cycle, and ignores them when it would', () => {
    const acyclic = [
      script(
        'proc.sql',
        'CREATE OR ALTER PROCEDURE dbo.read_item AS BEGIN SELECT id FROM dbo.item; END;',
      ),
      script('table.sql', 'CREATE TABLE dbo.item (id INT NOT NULL);'),
    ];
    expect(orderPackageDbScripts(acyclic, ['proc.sql', 'table.sql']).map((item) => item.id)).toEqual([
      'table.sql',
      'proc.sql',
    ]);

    const cyclic = [
      script(
        'proc.sql',
        `CREATE TABLE dbo.item (id INT NOT NULL);
CREATE OR ALTER PROCEDURE dbo.read_flag AS BEGIN SELECT dbo.flag_fn(id) FROM dbo.item; END;`,
      ),
      script(
        'fn.sql',
        `CREATE OR ALTER FUNCTION dbo.flag_fn(@id INT)
RETURNS INT AS BEGIN RETURN (SELECT COUNT(*) FROM dbo.item); END;`,
      ),
    ];
    expect(() => orderPackageDbScripts(cyclic, ['proc.sql', 'fn.sql'])).not.toThrow();
    const ordered = orderPackageDbScripts(cyclic, ['proc.sql', 'fn.sql']).map((item) => item.id);
    expect(ordered).toEqual(['proc.sql', 'fn.sql']);
    expect(findPackageDbHardForwardReferences(ordered.map((id) => cyclic.find((item) => item.id === id)!))).toEqual([]);
  });

  it('fails the pack when hard dependencies cycle', () => {
    const scripts = [
      script(
        'view.sql',
        'CREATE OR ALTER VIEW dbo.demo_view AS SELECT dbo.demo_fn(1) AS n;',
      ),
      script(
        'fn.sql',
        `CREATE OR ALTER FUNCTION dbo.demo_fn(@n INT)
RETURNS INT AS BEGIN RETURN (SELECT COUNT(*) FROM dbo.demo_view); END;`,
      ),
    ];
    expect(() => orderPackageDbScripts(scripts, ['view.sql', 'fn.sql'])).toThrow(PackageDbObjectOrderCycleError);
  });

  it('does not hard-bind names inside strings, but sorts those references when acyclic', () => {
    const scripts = [
      script(
        'fn.sql',
        `CREATE OR ALTER FUNCTION dbo.demo_fn()
RETURNS NVARCHAR(200) AS BEGIN
  -- dbo.later_view
  RETURN N'SELECT * FROM dbo.later_view';
END;`,
      ),
      script('view.sql', 'CREATE OR ALTER VIEW dbo.later_view AS SELECT 1 AS n;'),
    ];
    expect(findPackageDbHardForwardReferences(scripts)).toEqual([]);
    expect(orderPackageDbScripts(scripts, ['fn.sql', 'view.sql']).map((item) => item.id)).toEqual([
      'view.sql',
      'fn.sql',
    ]);
  });
});
