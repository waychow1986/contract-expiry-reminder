-- 合同到期提醒：初始表结构（编码计划 §4）

CREATE TABLE contracts (
  id            bigserial PRIMARY KEY,
  name          varchar(100) NOT NULL CHECK (btrim(name) <> ''),
  counterparty  varchar(100) NOT NULL CHECK (btrim(counterparty) <> ''),
  owner         varchar(20)  NOT NULL CHECK (btrim(owner) <> ''),
  due_date      date         NOT NULL,
  remind_days   integer      NOT NULL CHECK (remind_days BETWEEN 0 AND 365),
  handled       boolean      NOT NULL DEFAULT false,
  handled_at    timestamptz  NULL,
  created_at    timestamptz  NOT NULL,
  updated_at    timestamptz  NOT NULL
);
CREATE INDEX contracts_due_idx ON contracts (due_date, id);

-- 每天一行：当天清单与发送状态（AC3、AC8、AC9、FR-020、FR-032）
CREATE TABLE daily_runs (
  run_date           date PRIMARY KEY,
  generated_at       timestamptz NOT NULL,
  check_time         text        NOT NULL,
  send_status        text        NOT NULL CHECK (send_status IN
                       ('sending','sent','no_reminders','retrying','nothing_to_send','abandoned')),
  attempt_count      integer     NOT NULL DEFAULT 0,
  last_attempt_at    timestamptz NULL,
  last_error_code    text        NULL,
  last_wecom_errcode integer     NULL,
  next_retry_at      timestamptz NULL,
  sent_at            timestamptz NULL,
  updated_at         timestamptz NOT NULL
);

-- 每条实际发给企业微信的消息（占用—发送—确认）
CREATE TABLE outbound_messages (
  id             bigserial PRIMARY KEY,
  run_date       date        NOT NULL REFERENCES daily_runs(run_date) ON DELETE CASCADE,
  attempt_no     integer     NOT NULL,
  part_no        integer     NOT NULL,
  part_total     integer     NOT NULL,
  body           text        NOT NULL,
  status         text        NOT NULL CHECK (status IN ('sending','sent','failed','uncertain')),
  error_code     text        NULL,
  wecom_errcode  integer     NULL,
  created_at     timestamptz NOT NULL,
  finished_at    timestamptz NULL
);
CREATE INDEX outbound_messages_run_idx ON outbound_messages (run_date, id);

-- 当天清单的每一条（生成时的快照）与该合同当天的发送记录
CREATE TABLE daily_run_items (
  run_date       date         NOT NULL REFERENCES daily_runs(run_date) ON DELETE CASCADE,
  contract_id    bigint       NOT NULL REFERENCES contracts(id) ON DELETE CASCADE,
  name           varchar(100) NOT NULL,
  counterparty   varchar(100) NOT NULL,
  owner          varchar(20)  NOT NULL,
  due_date       date         NOT NULL,
  remind_days    integer      NOT NULL,
  category       text         NOT NULL CHECK (category IN ('overdue','due_soon')),
  days           integer      NOT NULL,
  delivery       text         NOT NULL DEFAULT 'pending' CHECK (delivery IN ('pending','sending','sent')),
  message_id     bigint       NULL REFERENCES outbound_messages(id) ON DELETE SET NULL,
  PRIMARY KEY (run_date, contract_id)
);
CREATE INDEX daily_run_items_contract_idx ON daily_run_items (contract_id);

-- 只在测试钩子开启时读写（§6.3）
CREATE TABLE test_settings (key text PRIMARY KEY, value jsonb NOT NULL, updated_at timestamptz NOT NULL);
