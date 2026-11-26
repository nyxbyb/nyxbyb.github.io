#!/bin/bash
# 凿星图 · 一键更新
# 用法: bash scripts/update.sh "message" path/to/reviewed-file [...]
# 1) 构建并验证 web/ 中的正式网页
# 2) 提交公开网站文件
# 3) 推送 → GitHub 自动部署
# 星图重建是独立手动流程，见 docs/更新指南.md；普通发布不处理私人语料。
set -euo pipefail
cd "$(dirname "$0")/.."

if (( $# < 2 )); then
  echo '请提供提交说明和逐项审查过的文件路径；禁止自动暂存整个目录。' >&2
  exit 64
fi
MSG="$1"
shift

echo "▶ 1/3 构建并验证网页（正式入口：web/index.html）"
npm --prefix web run build
npm --prefix web test

echo "▶ 2/3 提交公开网站文件"
git add -- "$@"
# Check the index too: ignored/private files may already be tracked.
node web/scripts/publication-policy.mjs
if git diff --cached --quiet; then
  echo "  (无变更可提交)"
else
  git commit -m "$MSG"
fi

echo "▶ 3/3 推送 → GitHub Actions 自动部署"
git push

echo "✅ 已推送，请在 GitHub Actions 查看部署结果：https://nyxbyb.github.io/web/"
