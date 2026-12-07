#!/usr/bin/env -S node
import type { Contract as Start } from '../../snapshots/58ef7d666f46cca4deeb1a075f4b8ee1b6b96774b39f5aaeb64ef3f26fef70b3/contract';
import startContract from '../../snapshots/58ef7d666f46cca4deeb1a075f4b8ee1b6b96774b39f5aaeb64ef3f26fef70b3/contract.json' with { type: 'json' };
import type { Contract as End } from '../../snapshots/d0004d2ec31c135ae79989ad78be0ca2928a46009a9df8513260040a28bf0cc0/contract';
import endContract from '../../snapshots/d0004d2ec31c135ae79989ad78be0ca2928a46009a9df8513260040a28bf0cc0/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  col,
  fn,
  lit,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'catalog_overrides',
        columns: [
          col('admin_notes', 'text', {
            notNull: true,
            default: lit(''),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('badges', 'jsonb', { codecRef: { codecId: 'pg/jsonb@1' } }),
          col('brand', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('character', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('cover_override', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('custom_variants', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('doll_id', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('extra_images', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('generation', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('hidden', 'bool', {
            notNull: true,
            default: lit(false),
            codecRef: { codecId: 'pg/bool@1' },
          }),
          col('hidden_image_srcs', 'jsonb', { notNull: true, codecRef: { codecId: 'pg/jsonb@1' } }),
          col('line', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('merge_mode', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('merged_into_id', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('source', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('title', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('type', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('updated_at', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('updated_by', 'uuid', { codecRef: { codecId: 'pg/uuid@1' } }),
          col('variant_label', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('year', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [primaryKey(['doll_id'])],
      }),
      this.addColumn({
        schema: 'public',
        table: 'profiles',
        column: col('is_admin', 'bool', {
          notNull: true,
          default: lit(false),
          codecRef: { codecId: 'pg/bool@1' },
        }),
      }),
      this.createIndex({
        schema: 'public',
        table: 'catalog_overrides',
        index: 'idx_catalog_overrides_merged_into_da085df0',
        columns: ['merged_into_id'],
      }),
      this.enableRowLevelSecurity({ schema: 'public', table: 'catalog_overrides' }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'catalog_overrides',
        policy: {
          naming: { kind: 'wire', prefix: 'catalog_overrides_admin_write', hash: '6668a14f' },
          tableName: 'catalog_overrides',
          namespaceId: 'public',
          operation: 'all',
          roles: ['authenticated'],
          using: sql`exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin = true)`,
          withCheck: sql`exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_admin = true)`,
          permissive: true,
        },
      }),
      this.createRlsPolicy({
        schema: 'public',
        table: 'catalog_overrides',
        policy: {
          naming: { kind: 'wire', prefix: 'catalog_overrides_public_read', hash: 'fe8f1189' },
          tableName: 'catalog_overrides',
          namespaceId: 'public',
          operation: 'select',
          roles: ['anon', 'authenticated'],
          using: sql`true`,
          permissive: true,
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
