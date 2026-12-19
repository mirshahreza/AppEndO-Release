import { DataTypes, type Model, type ModelStatic, type Sequelize } from 'sequelize';
import { getControlPlaneSequelize } from '../../db/controlPlaneSequelize';
import { defineControlPlaneTableModel } from '../../db/controlPlaneTableModel';
import { controlPlaneAuditAttributes, type ControlPlaneAuditColumns } from '../../db/controlPlaneAuditAttributes';

/** Scope membership tables and their event logs. Listed in CONTROL_PLANE_TABLE_MODELS. */

export type ScopeMembershipAttributes = ControlPlaneAuditColumns & {
  id: string;
  userId: string;
  dimensionKey: string;
  nodeId: string;
};

export type ScopeMembershipEventAttributes = {
  id: string;
  dimensionKey: string;
  nodeId: string;
  userId: string;
  eventType: string;
  actorUserId: string | null;
  createdAt: Date | null;
};

export type ScopeRoleMembershipAttributes = ControlPlaneAuditColumns & {
  id: string;
  roleName: string;
  dimensionKey: string;
  nodeId: string;
};

export type ScopeRoleMembershipEventAttributes = {
  id: string;
  dimensionKey: string;
  nodeId: string;
  roleName: string;
  eventType: string;
  actorUserId: string | null;
  createdAt: Date | null;
};

type Row<T extends object> = Model<T, Partial<T>> & T;

const idAttribute = () => ({ type: DataTypes.BIGINT, primaryKey: true, autoIncrement: true });
const text = (field?: string) => ({ type: DataTypes.STRING(1000), allowNull: false, ...(field ? { field } : {}) });
const createdAtAttribute = () => ({
  type: DataTypes.DATE,
  allowNull: true,
  defaultValue: DataTypes.NOW,
  field: 'created_at',
});

export const getScopeMembershipModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<ScopeMembershipAttributes>> =>
  defineControlPlaneTableModel<Row<ScopeMembershipAttributes>>(sequelize, 'BaseScopeMembership', 'base_scope_memberships', {
    id: idAttribute(),
    userId: { type: DataTypes.BIGINT, allowNull: false, field: 'user_id' },
    dimensionKey: text('dimension_key'),
    nodeId: text('node_id'),
    ...controlPlaneAuditAttributes(),
  });

export const getScopeMembershipEventModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<ScopeMembershipEventAttributes>> =>
  defineControlPlaneTableModel<Row<ScopeMembershipEventAttributes>>(
    sequelize,
    'BaseScopeMembershipEvent',
    'base_scope_membership_events',
    {
      id: idAttribute(),
      dimensionKey: text('dimension_key'),
      nodeId: text('node_id'),
      userId: { type: DataTypes.BIGINT, allowNull: false, field: 'user_id' },
      eventType: text('event_type'),
      actorUserId: { type: DataTypes.BIGINT, allowNull: true, field: 'actor_user_id' },
      createdAt: createdAtAttribute(),
    },
  );

export const getScopeRoleMembershipModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<ScopeRoleMembershipAttributes>> =>
  defineControlPlaneTableModel<Row<ScopeRoleMembershipAttributes>>(
    sequelize,
    'BaseScopeRoleMembership',
    'base_scope_role_memberships',
    {
      id: idAttribute(),
      roleName: text('role_name'),
      dimensionKey: text('dimension_key'),
      nodeId: text('node_id'),
      ...controlPlaneAuditAttributes(),
    },
  );

export const getScopeRoleMembershipEventModel = (
  sequelize: Sequelize = getControlPlaneSequelize(),
): ModelStatic<Row<ScopeRoleMembershipEventAttributes>> =>
  defineControlPlaneTableModel<Row<ScopeRoleMembershipEventAttributes>>(
    sequelize,
    'BaseScopeRoleMembershipEvent',
    'base_scope_role_membership_events',
    {
      id: idAttribute(),
      dimensionKey: text('dimension_key'),
      nodeId: text('node_id'),
      roleName: text('role_name'),
      eventType: text('event_type'),
      actorUserId: { type: DataTypes.BIGINT, allowNull: true, field: 'actor_user_id' },
      createdAt: createdAtAttribute(),
    },
  );
