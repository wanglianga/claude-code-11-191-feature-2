# 平板数学练习册样本

运行环境是 Node.js 22、npm、Python 3 和 Chromium。附件已带可打开的 `release/`。重新构建使用以下命令。

```sh
npm ci
npm run build -- --base ./ --outDir release
python sample_host.py
```

从 `http://127.0.0.1:8765/` 打开练习册。在网址末尾可用 `?key=B19` 直达乙册第 19 题。扩展入口为 `?case=1` 到 `?case=5`，都以同一份练习册为父任务。两个标签页应从同一浏览器会话打开。样本限时练习完整时长为 12 秒，范围缩放使用图内按钮。题图、解析、练习及草稿操作均为合成样本。
