import { expect, test } from '@playwright/test'

test('默认列表保留分区顺序与当前语言名称排序', async ({ page }) => {
  await page.goto('/?discovery&all')
  await page.getByRole('button', { name: '专家', exact: true }).click()
  const groups = page.locator('.aag-discovery-results > div')
  expect((await page.locator('.aag-menu-title').allTextContents()).slice(0, 3)).toEqual(['公司经营', '设计', '工程'])
  for (const group of await groups.all()) {
    const names = await group.locator('.aag-discovery-name').allTextContents()
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, 'zh')))
  }
})

test('UI 搜索按英文词匹配，名称优先且结果不超过八位', async ({ page }) => {
  await page.goto('/?discovery&blank')
  await page.getByRole('button', { name: '专家', exact: true }).click()
  await page.getByRole('searchbox').fill('UI')
  const rows = page.locator('.aag-discovery-row')
  await expect(rows.first()).toContainText('UI 设计师')
  expect(await rows.count()).toBeLessThanOrEqual(8)
  await rows.first().click()
  await expect(page.getByLabel('任务草稿')).not.toBeEmpty()
})

for (const width of [375, 1280]) {
  test(`${width}px 视口长列表限制高度，搜索栏固定且结果可滚动`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 })
    await page.goto('/?discovery&all')
    await page.getByRole('button', { name: '专家', exact: true }).click()
    const menu = await page.getByRole('dialog').boundingBox()
    expect(menu!.height).toBeLessThanOrEqual(360)
    await expect(page.getByRole('searchbox')).toBeVisible()
    const results = page.locator('.aag-discovery-results')
    expect(await results.evaluate(e => e.scrollHeight > e.clientHeight)).toBe(true)
    await page.locator('.aag-discovery-row').last().scrollIntoViewIfNeeded()
    await expect(page.getByRole('searchbox')).toBeVisible()
    await page.getByRole('searchbox').fill('engineering')
    await expect(page.locator('.aag-discovery-row')).toHaveCount(8)
  })
}

test('搜索未启用专家并启用选择，保留草稿及附件', async ({ page }) => {
  await page.goto('/?discovery')
  await page.getByRole('button', { name: '专家', exact: true }).click()
  const search = page.getByRole('searchbox')
  await expect(search).toBeFocused()
  await expect(page.getByRole('button', { name: '浏览全部', exact: true })).toHaveCount(0)
  await expect(page.locator('.aag-discovery-row .aag-discovery-avatar')).toHaveCount(1)
  await expect(page.locator('.aag-discovery-row .aag-emoji')).toHaveCount(0)
  await search.fill('UX Researcher')
  await page.getByRole('button', { name: /UX 研究员.*启用并选择/ }).click()
  await expect(page.getByLabel('已选专家')).not.toBeEmpty()
  await expect(page.getByLabel('任务草稿')).toHaveValue('保留已有需求')
  await expect(page.getByLabel('任务草稿')).toBeFocused()
  await expect(page.getByText('附件：需求.md')).toBeVisible()
  await page.getByRole('button', { name: '专家', exact: true }).click()
  await expect(page.getByText('UX Researcher', { exact: true })).toHaveCount(0)
  await expect(page.locator('.aag-discovery-row')).toHaveCount(2)
})

test('已有名册时再次打开不闪加载提示', async ({ page }) => {
  await page.goto('/?discovery&all&slow-catalog')
  await page.getByRole('button', { name: '专家', exact: true }).click()
  await expect(page.locator('.aag-discovery-row').first()).toBeVisible({ timeout: 8000 })
  await page.getByRole('button', { name: '专家', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: '专家', exact: true }).click()
  await expect(page.getByText('正在处理…')).toHaveCount(0)
  await expect(page.locator('.aag-menu-title').first()).toBeVisible()
})

test('名册读取失败可原地刷新恢复', async ({ page }) => {
  await page.goto('/?discovery&load-fail')
  await page.getByRole('button', { name: '专家', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('名册连接暂时不可用')
  await page.getByRole('button', { name: '刷新', exact: true }).click()
  await expect(page.getByRole('alert')).toHaveCount(0)
  await expect(page.locator('.aag-discovery-row')).toHaveCount(1)
})

test('启用期间关闭面板不再向草稿插入标签', async ({ page }) => {
  await page.goto('/?discovery&slow')
  await page.getByRole('button', { name: '专家', exact: true }).click()
  await page.getByRole('searchbox').fill('UX Researcher')
  await page.getByRole('button', { name: /UX 研究员.*启用并选择/ }).click()
  await page.getByRole('searchbox').press('Escape')
  await expect.poll(() => page.evaluate(() => (window as unknown as {
    discoveryState(): { snapshot: { revision: number } }
  }).discoveryState().snapshot.revision)).toBe(1)
  await expect(page.getByLabel('已选专家')).toBeEmpty()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('启用冲突刷新后可重试，不覆盖其他窗口的启用项', async ({ page }) => {
  await page.goto('/?discovery&conflict')
  await page.getByRole('button', { name: '专家', exact: true }).click()
  await page.getByRole('searchbox').fill('UX Researcher')
  await page.getByRole('button', { name: /UX 研究员.*启用并选择/ }).click()
  await expect(page.getByRole('alert')).toContainText('已为您刷新')
  await expect(page.getByLabel('已选专家')).toBeEmpty()
  await expect(page.getByRole('searchbox')).toHaveValue('UX Researcher')
  await page.getByRole('button', { name: /UX 研究员.*启用并选择/ }).click()
  await expect(page.getByLabel('已选专家')).not.toBeEmpty()
  const enabled = await page.evaluate(() => (window as unknown as {
    discoveryState(): { snapshot: { enabled: string[] } }
  }).discoveryState().snapshot.enabled)
  expect(enabled).toEqual(expect.arrayContaining(['engineering-code-reviewer', 'design-ui-designer', 'design-ux-researcher']))
})

test('启用成功但插入失败时准确反馈，重试不重复写入', async ({ page }) => {
  await page.goto('/?discovery&empty&insert-fail')
  await page.getByRole('button', { name: '专家', exact: true }).click()
  await page.getByRole('searchbox').fill('UX Researcher')
  await page.getByRole('button', { name: /UX 研究员.*启用并选择/ }).click()
  await expect(page.getByRole('alert')).toContainText('已启用，但未能插入')
  await page.getByRole('button', { name: 'UX 研究员', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('未能插入')
  expect(await page.evaluate(() => (window as unknown as { discoveryState(): { writes: number } }).discoveryState().writes)).toBe(1)
})

test('空白正文选择专家后自动填入示例，原生标签及附件保留', async ({ page }) => {
  await page.goto('/?discovery&empty&blank')
  await page.getByRole('button', { name: '专家', exact: true }).click()
  await expect(page.locator('.aag-discovery-row')).toHaveCount(0)
  await page.getByRole('searchbox').fill('UX Researcher')
  await expect(page.getByRole('button', { name: '复制示例' })).toHaveCount(0)
  await page.getByRole('button', { name: /UX 研究员.*启用并选择/ }).click()
  await expect(page.getByLabel('任务草稿')).toHaveValue(/用户反馈/)
  await expect(page.getByLabel('已选专家')).toContainText('UX 研究员')
  await expect(page.getByText('附件：需求.md')).toBeVisible()
  await page.getByRole('button', { name: '专家', exact: true }).click()
  await page.getByRole('searchbox').press('Escape')
  await expect(page.getByRole('button', { name: '专家', exact: true })).toBeFocused()
})

test('手机英文入口在 <=460px 容器下收起文字但保留可访问名称并正常打开弹窗', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await page.goto('/?discovery&en')
  await page.addStyleTag({ content: '.fixture-composer{container-type:inline-size}' })
  await expect(page.locator('.aag-btn-label')).toBeHidden()
  const btn = page.getByRole('button', { name: 'Experts', exact: true })
  const box = await btn.boundingBox()
  expect(box).not.toBeNull()
  expect(box!.width).toBeLessThanOrEqual(40)
  await btn.click()
  await expect(page.getByRole('dialog', { name: 'Experts' })).toBeVisible()
})

test('手机英文入口保持紧凑并处理无结果', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 667 })
  await page.goto('/?discovery&en')
  await page.getByRole('button', { name: 'Experts', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Browse all', exact: true })).toHaveCount(0)
  await expect(page.locator('.aag-discovery-row')).toHaveCount(1)
  const bounds = await page.getByRole('dialog').boundingBox()
  expect(bounds!.x).toBeGreaterThanOrEqual(0)
  expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(375)
  await page.getByRole('searchbox').fill('no-matching-expert-xyz')
  await expect(page.getByText('No matching experts. Try a different keyword.')).toBeVisible()
})

test('iOS 软键盘压缩 visualViewport 且外壳延迟抬升后，专家浮层仍贴在按钮上方可见带内', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.addInitScript(() => {
    let customHeight: number | null = null
    const proto = VisualViewport.prototype
    const nativeHeight = Object.getOwnPropertyDescriptor(proto, 'height')?.get
    Object.defineProperty(proto, 'height', {
      configurable: true,
      get() {
        return customHeight ?? (nativeHeight ? nativeHeight.call(this) : window.innerHeight)
      },
    })
    Object.assign(window, {
      __setSoftKeyboard: (visibleHeight: number, delayFrameResize: boolean) => {
        customHeight = visibleHeight
        window.visualViewport?.dispatchEvent(new Event('resize'))
        const shrinkFrame = () => {
          document.documentElement.style.setProperty('--dsha-mobile-visible-vh', `${visibleHeight}px`)
        }
        if (delayFrameResize) {
          requestAnimationFrame(() => requestAnimationFrame(shrinkFrame))
        } else {
          shrinkFrame()
        }
      },
    })
  })
  await page.goto('/?discovery&all&shell=mobile')
  const trigger = page.getByRole('button', { name: '专家', exact: true })
  await trigger.click()
  await expect(page.getByRole('dialog')).toBeVisible()

  await page.evaluate(() => {
    (window as unknown as { __setSoftKeyboard(h: number, delay: boolean): void }).__setSoftKeyboard(430, true)
  })
  await page.waitForTimeout(100)

  // 键盘压矮高度后，未筛选的完整列表应可真正滚到底部且末项落在浮层可视边界内。
  const list = page.locator('.aag-discovery-results')
  const longListMetrics = await list.evaluate((el) => {
    el.scrollTop = el.scrollHeight
    const menu = el.closest('.aag-menu')!.getBoundingClientRect()
    const results = el.getBoundingClientRect()
    return {
      clientHeight: el.clientHeight,
      scrollHeight: el.scrollHeight,
      scrollTop: el.scrollTop,
      resultsBottom: results.bottom,
      menuBottom: menu.bottom,
    }
  })
  expect(longListMetrics.clientHeight).toBeGreaterThan(60)
  expect(longListMetrics.scrollHeight).toBeGreaterThan(longListMetrics.clientHeight)
  expect(longListMetrics.scrollTop).toBeGreaterThan(0)
  expect(longListMetrics.resultsBottom).toBeLessThanOrEqual(longListMetrics.menuBottom + 1)
  const lastRowBox = await page.locator('.aag-discovery-row').last().boundingBox()
  expect(lastRowBox).not.toBeNull()
  expect(lastRowBox!.y + lastRowBox!.height).toBeLessThanOrEqual(longListMetrics.menuBottom + 1)

  const search = page.getByRole('searchbox')
  await search.fill('UI')
  await expect(page.locator('.aag-discovery-row').first()).toContainText('UI 设计师')

  const triggerBox = await trigger.boundingBox()
  const menuBox = await page.getByRole('dialog').boundingBox()
  expect(triggerBox).not.toBeNull()
  expect(menuBox).not.toBeNull()
  expect(triggerBox!.y + triggerBox!.height).toBeLessThanOrEqual(430)
  // 浮层底边必须停在触发按钮上方，且整块留在软键盘上方 [12, 430] 可见带内，绝不掉到下半屏。
  expect(menuBox!.y).toBeGreaterThanOrEqual(11.5)
  expect(menuBox!.y + menuBox!.height).toBeLessThanOrEqual(triggerBox!.y)
  expect(menuBox!.y + menuBox!.height).toBeLessThanOrEqual(430)
})

test('当 portal 包含块与视口存在偏差时，校准层同步修正上下间隙', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/?discovery&all')
  await page.addStyleTag({ content: 'body{height:844px;transform:translateY(-40px)}' })
  const trigger = page.getByRole('button', { name: '专家', exact: true })
  await trigger.click()
  const menu = page.getByRole('dialog')
  await expect(menu).toBeVisible()
  const aboveTrigger = await trigger.boundingBox()
  const aboveMenu = await menu.boundingBox()
  expect(Math.abs((aboveMenu!.y + aboveMenu!.height) - (aboveTrigger!.y - 4))).toBeLessThanOrEqual(1.5)

  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)

  await page.addStyleTag({ content: 'body{transform:translateY(40px)}.fixture-composer{top:16px;bottom:auto}' })
  await trigger.click()
  await expect(menu).toBeVisible()
  const belowTrigger = await trigger.boundingBox()
  const belowMenu = await menu.boundingBox()
  expect(Math.abs(belowMenu!.y - (belowTrigger!.y + belowTrigger!.height + 4))).toBeLessThanOrEqual(1.5)
})
