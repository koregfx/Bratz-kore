#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/58ef7d666f46cca4deeb1a075f4b8ee1b6b96774b39f5aaeb64ef3f26fef70b3/contract';
import endContract from '../../snapshots/58ef7d666f46cca4deeb1a075f4b8ee1b6b96774b39f5aaeb64ef3f26fef70b3/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  col,
  fn,
  lit,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<never, End> {
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createSchema({ schema: 'public' }),
      this.createTable({
        schema: 'public',
        table: 'profiles',
        columns: [
          col('card_size', 'int4', {
            notNull: true,
            default: lit(235),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('created_at', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('default_backdrop', 'text', {
            notNull: true,
            default: lit('white'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('default_sort', 'text', {
            notNull: true,
            default: lit('title-asc'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('default_view', 'text', {
            notNull: true,
            default: lit('grid'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('display_name', 'text', {
            notNull: true,
            default: lit(''),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('favorite_brand', 'text', {
            notNull: true,
            default: lit('all'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('theme_accent', 'text', {
            notNull: true,
            default: lit('bratz'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('updated_at', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'user_custom_dolls',
        columns: [
          col('brand', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('character', 'text', {
            notNull: true,
            default: lit('Otros'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('created_at', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('line', 'text', {
            notNull: true,
            default: lit('Mi Colección'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('title', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('type', 'text', {
            notNull: true,
            default: lit('Mi Muñeca'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('user_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['user_id', 'id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'user_doll_states',
        columns: [
          col('custom_cover_photo_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('doll_id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('fav', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('note', 'text', {
            notNull: true,
            default: lit(''),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('owned', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('updated_at', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('user_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('wish', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
        ],
        constraints: [primaryKey(['user_id', 'doll_id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'user_goals',
        columns: [
          col('brand', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('characters', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('doll_ids', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('is_active', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('lines', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('sort_order', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('type', 'text', {
            notNull: true,
            default: lit('all'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('updated_at', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('user_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
        ],
        constraints: [primaryKey(['user_id', 'id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'user_photos',
        columns: [
          col('caption', 'text', {
            notNull: true,
            default: lit(''),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('created_at', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('doll_id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('height', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('storage_path', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('user_id', 'uuid', { notNull: true, codecRef: { codecId: 'pg/uuid@1' } }),
          col('width', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
        ],
        constraints: [primaryKey(['user_id', 'id'])],
      }),
      this.createIndex({
        schema: 'public',
        table: 'user_custom_dolls',
        index: 'idx_user_custom_dolls_user_6c952402',
        columns: ['user_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'user_doll_states',
        index: 'idx_user_doll_states_user_6c952402',
        columns: ['user_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'user_goals',
        index: 'idx_user_goals_user_557bacf8',
        columns: ['user_id', 'sort_order'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'user_goals',
        index: 'user_goals_user_id_idx_6c952402',
        columns: ['user_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'user_photos',
        index: 'idx_user_photos_user_doll_1accf422',
        columns: ['user_id', 'doll_id'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'user_photos',
        index: 'user_photos_user_id_idx_6c952402',
        columns: ['user_id'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'profiles',
        foreignKey: {
          name: 'profiles_id_fkey',
          columns: ['id'],
          references: { schema: 'auth', table: 'users', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'user_custom_dolls',
        foreignKey: {
          name: 'user_custom_dolls_user_id_fkey',
          columns: ['user_id'],
          references: { schema: 'auth', table: 'users', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'user_doll_states',
        foreignKey: {
          name: 'user_doll_states_user_id_fkey',
          columns: ['user_id'],
          references: { schema: 'auth', table: 'users', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'user_goals',
        foreignKey: {
          name: 'user_goals_user_id_fkey',
          columns: ['user_id'],
          references: { schema: 'auth', table: 'users', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'user_photos',
        foreignKey: {
          name: 'user_photos_user_id_fkey',
          columns: ['user_id'],
          references: { schema: 'auth', table: 'users', columns: ['id'] },
          onDelete: 'cascade',
        },
      }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'profiles' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'user_custom_dolls' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'user_doll_states' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'user_goals' }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'user_photos' }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'profiles',
        policy: {
          naming: { kind: 'wire', prefix: 'profiles_owner_all', hash: 'a662f4a3' },
          tableName: 'profiles',
          namespaceId: 'public',
          operation: 'all',
          roles: ['authenticated'],
          using: sql`id = auth.uid()`,
          withCheck: sql`id = auth.uid()`,
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'user_custom_dolls',
        policy: {
          naming: { kind: 'wire', prefix: 'custom_dolls_owner_all', hash: '8e8762ee' },
          tableName: 'user_custom_dolls',
          namespaceId: 'public',
          operation: 'all',
          roles: ['authenticated'],
          using: sql`user_id = auth.uid()`,
          withCheck: sql`user_id = auth.uid()`,
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'user_doll_states',
        policy: {
          naming: { kind: 'wire', prefix: 'doll_states_owner_all', hash: '8e8762ee' },
          tableName: 'user_doll_states',
          namespaceId: 'public',
          operation: 'all',
          roles: ['authenticated'],
          using: sql`user_id = auth.uid()`,
          withCheck: sql`user_id = auth.uid()`,
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'user_goals',
        policy: {
          naming: { kind: 'wire', prefix: 'goals_owner_all', hash: '8e8762ee' },
          tableName: 'user_goals',
          namespaceId: 'public',
          operation: 'all',
          roles: ['authenticated'],
          using: sql`user_id = auth.uid()`,
          withCheck: sql`user_id = auth.uid()`,
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'user_photos',
        policy: {
          naming: { kind: 'wire', prefix: 'photos_owner_all', hash: '8e8762ee' },
          tableName: 'user_photos',
          namespaceId: 'public',
          operation: 'all',
          roles: ['authenticated'],
          using: sql`user_id = auth.uid()`,
          withCheck: sql`user_id = auth.uid()`,
          permissive: true,
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
