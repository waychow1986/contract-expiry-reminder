-- 合同列表同日按名称排序（004-v1 编码计划 §4.2）
-- name_sort_key 由应用按名称算出（src/domain/name-sort-key.ts），纯 ASCII，按字节比较；
-- 已有行在服务启动时补算（ContractsRepo.backfillNameSortKeys）。
ALTER TABLE contracts ADD COLUMN name_sort_key text COLLATE "C" NULL;
CREATE INDEX contracts_due_name_idx ON contracts (due_date, name_sort_key, id);
