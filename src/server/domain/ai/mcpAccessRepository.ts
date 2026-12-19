import type { McpGrantResourceKind } from '../../../shared/api/contracts/ai/mcpAccess';
import { Op } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { fromDbId, toDbBigintOrNull } from '../../db/controlPlaneDbValues';
import { getRoleMcpGrantModel, type RoleMcpGrantAttributes } from './aiControlPlaneSequelizeModels';

type RoleMcpGrantRow = {
  id: number;
  role_name: string;
  resource_kind: McpGrantResourceKind;
  resource_id: string;
};

const buildSelectGrantsByRoleNamesSql = (roleCount: number): string => {
  const placeholders = Array.from({ length: roleCount }, () => '?').join(', ');
  return `
    SELECT id, role_name, resource_kind, resource_id
    FROM base_role_mcp_grants
    WHERE role_name IN (${placeholders})
    ORDER BY role_name ASC, resource_kind ASC, resource_id ASC
  `;
};

const DELETE_GRANTS_FOR_ROLE_SQL = 'DELETE FROM base_role_mcp_grants WHERE role_name = ?';

const INSERT_ROLE_MCP_GRANT_SQL = `
  INSERT INTO base_role_mcp_grants (
    role_name, resource_kind, resource_id, created_by, updated_by
  ) VALUES (?, ?, ?, ?, ?)
  ON CONFLICT (role_name, resource_kind, resource_id) DO NOTHING
`;

const mapGrantRow = (row: Pick<RoleMcpGrantAttributes, 'id' | 'roleName' | 'resourceKind' | 'resourceId'>): RoleMcpGrantRow => ({
  id: fromDbId(row.id),
  role_name: row.roleName,
  resource_kind: row.resourceKind as McpGrantResourceKind,
  resource_id: row.resourceId,
});

export async function listRoleMcpGrantRows(roleNames: readonly string[]): Promise<RoleMcpGrantRow[]> {
  if (roleNames.length === 0) {
    return [];
  }

  const rows = await getRoleMcpGrantModel().findAll({
    attributes: ['id', 'roleName', 'resourceKind', 'resourceId'],
    where: { roleName: { [Op.in]: [...roleNames] } },
    order: [['roleName', 'ASC'], ['resourceKind', 'ASC'], ['resourceId', 'ASC']],
    raw: true,
  });
  return rows.map(mapGrantRow);
}

export async function replaceRoleMcpGrants(
  roleName: string,
  grants: Array<{ resourceKind: McpGrantResourceKind; resourceId: string }>,
  actorId: number | null,
): Promise<void> {
  const actor = toDbBigintOrNull(actorId);
  const unique = new Map(grants.map((grant) => [`${grant.resourceKind}\u0000${grant.resourceId}`, grant]));
  const model = getRoleMcpGrantModel();
  await getControlPlaneSequelize().transaction(async (transaction) => {
    await model.destroy({ where: { roleName }, transaction });
    if (unique.size === 0) return;
    await model.bulkCreate(
      [...unique.values()].map((grant) => ({
        roleName,
        resourceKind: grant.resourceKind,
        resourceId: grant.resourceId,
        createdBy: actor,
        updatedBy: actor,
      })),
      { transaction },
    );
  });
}
