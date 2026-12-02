#!/usr/bin/env bash
# 依赖 wecom-robot（企业微信群机器人 webhook）的探测脚本。
# 输入：AIDH_DEP_WECOM_ROBOT_HOST（主机名:端口，通常为 qyapi.weixin.qq.com:443）、AIDH_DEP_WECOM_ROBOT_KEY（webhook 的 key，机密）
# 做法：发送一条 content 为空的 markdown 消息。key 无效时企业微信返回 errcode 93000；key 有效时因内容为空被拒（不会在群里出现消息）。
# 输出：写入 $AIDH_PROBE_RESULT。不打印 key 与完整地址。
set -uo pipefail
: "${AIDH_PROBE_RESULT:?AIDH_PROBE_RESULT is required}"
host="${AIDH_DEP_WECOM_ROBOT_HOST:-}"
key="${AIDH_DEP_WECOM_ROBOT_KEY:-}"

result() { # reachable authenticated status evidence
  jq -n --argjson r "$1" --argjson a "$2" --arg s "$3" --arg e "$4" \
    '{reachable:$r, authenticated:$a, results:[{name:"wecom-group-robot", status:$s, evidence:$e}]}' > "$AIDH_PROBE_RESULT"
}

if [ -z "$host" ] || [ -z "$key" ]; then
  result false false unsatisfied "接入字段 HOST 或 KEY 未提供"; exit 0
fi

body_file="$(mktemp)"; trap 'rm -f "$body_file"' EXIT
# URL 经 curl 配置从标准输入传入，避免 key 出现在命令行参数中
code="$(printf 'url = "https://%s/cgi-bin/webhook/send?key=%s"\n' "$host" "$key" | \
  timeout 20 curl -sS -m 15 -K - -o "$body_file" -w '%{http_code}' \
    -X POST -H 'Content-Type: application/json' \
    --data '{"msgtype":"markdown","markdown":{"content":""}}' 2>/dev/null)"
rc=$?
if [ $rc -ne 0 ] || [ -z "$code" ] || [ "$code" = "000" ]; then
  result false false unsatisfied "HTTPS 请求未完成（curl 退出码 $rc）"; exit 0
fi

errcode="$(jq -r 'if type=="object" and has("errcode") then .errcode|tostring else "none" end' "$body_file" 2>/dev/null || echo none)"
if [ "$errcode" = "none" ]; then
  result true false unsatisfied "HTTP $code，响应不是企业微信群机器人的 errcode 格式"; exit 0
fi
if [ "$errcode" = "93000" ]; then
  result true false satisfied "企业微信群机器人接口可达，但 key 无效（errcode 93000）"; exit 0
fi
result true true satisfied "企业微信群机器人接口可达，key 有效（空内容探测返回 errcode $errcode，未在群里发消息）"
exit 0
