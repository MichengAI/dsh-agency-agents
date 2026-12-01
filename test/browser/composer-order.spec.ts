import { readFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

const source = readFileSync(new URL('../../src/client/index.ts', import.meta.url), 'utf8')
const css = source.match(/const COMPOSER_CSS = '([^'\r\n]+)'/)?.[1]
if (!css) throw new Error('未找到专家输入栏样式')

for (const attachment of [false, true]) {
  test(`专家样式保留宿主按钮顺序：${attachment ? '含附件' : '旧版无附件'}`, async ({ page }) => {
    // 模拟宿主工具栏的直接子元素，使用真实插件 CSS 验证最终视觉顺序。
    await page.setContent(`<style>${css}</style><div data-composer-card>
      <div style="display:flex;gap:8px">
        <button aria-haspopup="listbox">+</button>
        ${attachment ? '<button>附件</button><input type="file" hidden>' : ''}
        <div>权限</div><div class="aag-btn-wrap"><button>专家</button></div>
      </div></div>`)
    const labels = attachment ? ['+', '附件', '权限', '专家'] : ['+', '权限', '专家']
    const positions = []
    for (const label of labels) {
      const box = await page.getByText(label, { exact: true }).boundingBox()
      expect(box).not.toBeNull()
      positions.push(box!.x)
    }
    expect(positions).toEqual([...positions].sort((a, b) => a - b))
  })
}

test('窄容器底栏下自动收起文字为图标形态，不挤压相邻控件且保留可访问名称', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 640 })
  await page.setContent(`<style>
    .row{container-type:inline-size;display:flex;align-items:center;justify-content:space-between;flex-wrap:nowrap;gap:3px;width:326px;box-sizing:border-box}
    .tools{display:flex;align-items:center;flex:0 1 auto;min-width:0;gap:8px}
    .modes{display:flex;align-items:center;flex:0 1 auto;min-width:0}
    .perm{white-space:nowrap;font-size:13px;line-height:20px;height:28px;border:0;background:transparent;padding:0}
    .fixed{flex:0 0 auto;width:30px;height:30px;padding:0;border:0}
    .trailing{display:flex;align-items:center;gap:3px;flex:0 1 auto;min-width:0}
    ${css}
  </style>
  <div class="row">
    <div class="tools">
      <button class="fixed" type="button">+</button>
      <div class="modes"><button class="perm" type="button">全权-需确认</button></div>
      <button class="fixed" type="button">📎</button>
      <div class="aag-btn-wrap"><span><button type="button" aria-label="专家" style="display:inline-flex;align-items:center;height:28px;border:0;background:transparent;gap:4px">
        <span style="width:16px;height:16px;display:inline-block"></span>
        <span class="aag-btn-label">专家</span>
        <span class="aag-btn-chevron" style="width:12px;height:12px"></span>
      </button></span></div>
    </div>
    <div class="trailing">
      <button class="fixed" type="button">M</button>
      <button class="fixed" type="button">V</button>
      <button class="fixed" type="button">S</button>
    </div>
  </div>`)

  const label = page.locator('.aag-btn-label')
  await expect(label).toBeHidden()
  const btn = page.getByRole('button', { name: '专家', exact: true })
  await expect(btn).toBeVisible()

  const boxes = await page.evaluate(() => {
    const row = document.querySelector('.row')!.getBoundingClientRect()
    const perm = document.querySelector('.perm')!.getBoundingClientRect()
    const clip = document.querySelectorAll('.fixed')[1]!.getBoundingClientRect()
    const aag = document.querySelector('.aag-btn-wrap')!.getBoundingClientRect()
    const model = document.querySelector('.trailing .fixed')!.getBoundingClientRect()
    return { row, perm, clip, aag, model }
  })
  expect(boxes.aag.width).toBeLessThanOrEqual(40)
  expect(boxes.perm.right).toBeLessThanOrEqual(boxes.clip.x + 0.5)
  expect(boxes.clip.right).toBeLessThanOrEqual(boxes.aag.x + 0.5)
  expect(boxes.aag.right).toBeLessThanOrEqual(boxes.model.x + 0.5)
})

test('宽容器保持专家文字可见，无容器查询且被挤压时按钮可收缩不溢出', async ({ page }) => {
  await page.setContent(`<style>
    .wide-row{container-type:inline-size;display:flex;width:640px}
    .tight-row{display:flex;flex-wrap:nowrap;gap:8px;width:150px;overflow:hidden}
    .peer{flex:0 0 100px}
    ${css}
  </style>
  <div class="wide-row">
    <div class="aag-btn-wrap"><span><button type="button" style="display:inline-flex;align-items:center;height:28px;border:0;background:transparent;gap:4px">
      <span style="width:16px;height:16px;display:inline-block"></span>
      <span class="aag-btn-label">Especialistas</span>
      <span class="aag-btn-chevron" style="width:12px;height:12px"></span>
    </button></span></div>
  </div>
  <div class="tight-row">
    <div class="peer">权限</div>
    <div class="aag-btn-wrap"><span><button type="button" style="display:inline-flex;align-items:center;height:28px;border:0;background:transparent;gap:4px">
      <span style="width:16px;height:16px;display:inline-block"></span>
      <span class="aag-btn-label">Especialistas</span>
      <span class="aag-btn-chevron" style="width:12px;height:12px"></span>
    </button></span></div>
  </div>`)

  await expect(page.locator('.wide-row .aag-btn-label')).toBeVisible()
  const metrics = await page.evaluate(() => {
    const tightRow = document.querySelector('.tight-row')!.getBoundingClientRect()
    const aag = document.querySelector('.tight-row .aag-btn-wrap')!.getBoundingClientRect()
    const label = document.querySelector('.tight-row .aag-btn-label')!
    return {
      tightRight: tightRow.right,
      aagRight: aag.right,
      aagWidth: aag.width,
      labelOverflow: label.scrollWidth > label.clientWidth,
    }
  })
  expect(metrics.aagRight).toBeLessThanOrEqual(metrics.tightRight + 0.5)
  expect(metrics.labelOverflow).toBe(true)
})
