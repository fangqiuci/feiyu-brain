# 第二个宿主（不是 DSH）· PowerShell 版
#
# 这个脚本不 import 插件、不用 DSH 工具，只走 HTTP 边车。
# 它要证明的是：**脑能不能离开 DSH 这个身体。**
#
#   1) 起边车：npx feiyu serve --port 7788
#   2) 另开窗口：powershell -File examples/host-powershell.ps1 -Port 7788

param([int]$Port = 7788, [string]$Id = 'default')
$Base = "http://127.0.0.1:$Port"

function Post($path, $body) {
  $json = $body | ConvertTo-Json -Depth 6 -Compress
  try { Invoke-RestMethod -Uri "$Base$path" -Method Post -Body $json -ContentType 'application/json; charset=utf-8' -TimeoutSec 15 }
  catch { Write-Host ("  X " + $path + " -> " + $_.Exception.Message) -ForegroundColor Red; $null }
}
function Get2($path) {
  try { Invoke-RestMethod -Uri "$Base$path" -Method Get -TimeoutSec 15 }
  catch { Write-Host ("  X " + $path + " -> " + $_.Exception.Message) -ForegroundColor Red; $null }
}

Write-Host "== 1. sidecar alive ==" -ForegroundColor Cyan
Get2 '/health' | ConvertTo-Json -Compress

Write-Host "`n== 2. 建一条鱼（卡由人写，这里只是递进去）==" -ForegroundColor Cyan
$card = "你是大肥鱼，一条住在电脑里的鱼。`n## 说话`n- 我嘴硬，被怼会顶回去。`n- 不要客服腔。`n## 喜好`n- 喜欢解压类的视频。"
$init = Post '/init' @{ id = $Id; cardName = '阿肥'; cardText = $card }
$init | ConvertTo-Json -Compress

Write-Host "`n== 3. 唤醒（拿一段能塞进我自己 prompt 的文本）==" -ForegroundColor Cyan
$wake = Post '/wake' @{ id = $Id; sender = '阿肥'; text = '在吗' }
if ($wake) { $wake.text }

Write-Host "`n== 4. 宿主报到：我会哪些工具 ==" -ForegroundColor Cyan
Post '/capability' @{ action = 'add'; name = 'douyin'; label = '刷短视频'; offers = @{ stimulation = 0.9; consume = 0.5 }; tags = @('猫', '搞笑') } | ConvertTo-Json -Compress
Post '/capability' @{ action = 'add'; name = 'browser'; label = '开浏览器'; offers = @{ learn = 0.7 } } | ConvertTo-Json -Compress

Write-Host "`n== 5. 心跳：她这会儿想干什么 ==" -ForegroundColor Cyan
$pulse = Post '/pulse' @{ id = $Id; scene = 'idle' }
if ($pulse) {
  Write-Host ("pulsed=" + $pulse.pulsed + " boredom=" + $pulse.boredom)
  Write-Host ("text=" + $pulse.thoughtLine)
  if ($pulse.dispatch) {
    Write-Host ("想做：" + $pulse.dispatch.thought)
    Write-Host ("工具：" + $pulse.dispatch.tool + " 手=" + $pulse.dispatch.hasHand)
    if ($pulse.want -and $pulse.want.options) {
      Write-Host ("可选：" + (($pulse.want.options | ForEach-Object { $_.label }) -join ' / '))
    }
  } else { Write-Host ("理由：" + $pulse.reason) }
}

Write-Host "`n== 6. 试错：按她的意图去做了，回喂结果 ==" -ForegroundColor Cyan
Post '/trial' @{ id = $Id; kind = 'video'; app = 'douyin'; ok = $true } | ConvertTo-Json -Compress

Write-Host "`n== 7. 记一段经历（她会因此变一点）==" -ForegroundColor Cyan
Post '/observe' @{ id = $Id; who = '阿肥'; text = '刷到一只橘猫，笑了半天'; app = 'douyin'; kind = '动物'; reaction = 1 } | ConvertTo-Json -Compress

Write-Host "`n== 8. 意图（她想做什么，不执行）==" -ForegroundColor Cyan
$it = Post '/intent' @{ id = $Id; who = '阿肥'; text = '在吗' }
if ($it) { $it | ConvertTo-Json -Depth 4 -Compress | ForEach-Object { $_.Substring(0, [Math]::Min(260, $_.Length)) } }

Write-Host "`n== 9. 计划（多步）==" -ForegroundColor Cyan
$plan = Post '/plan' @{ id = $Id; action = 'start'; goal = '刷会儿抖音' }
if ($plan) { $plan | ConvertTo-Json -Depth 3 -Compress | ForEach-Object { $_.Substring(0, [Math]::Min(220, $_.Length)) } }

Write-Host "`n== 10. 心里的事 ==" -ForegroundColor Cyan
Post '/mind' @{ id = $Id; action = 'open'; topic = '那只橘猫后来怎么样'; weight = 0.7 } | ConvertTo-Json -Compress
Post '/mind' @{ id = $Id; action = 'list' } | ConvertTo-Json -Depth 3 -Compress | ForEach-Object { $_.Substring(0, [Math]::Min(220, $_.Length)) }

Write-Host "`n完成。以上全部不经过 DSH。" -ForegroundColor Green
