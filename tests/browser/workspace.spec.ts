import { test, expect } from './fixture'
import { mkdir } from 'node:fs/promises'
import { resolve } from 'node:path'
import type { Page } from '@playwright/test'

async function capture(page: Page, name: string) {
  if (!process.env.AGENTDOCK_CAPTURE) return
  await mkdir('docs/screenshots', { recursive: true })
  await page.screenshot({
    path: resolve('docs/screenshots', name + '.png'),
    animations: 'disabled',
  })
}

test('create a local project, approve a plan, follow live stages, and reopen the report after restart', async ({
  page,
  instance,
}) => {
  const pageErrors: string[] = []
  page.on('pageerror', (e) => pageErrors.push(e.message))
  await page.goto(instance.url)
  await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible()
  await expect(page.getByText('Connected', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'New project', exact: true }).click()
  await page.getByLabel('Project name').fill('Interface studio')
  await page.getByLabel('Local directory').fill(instance.projectDir + '-missing')
  await page.getByRole('button', { name: 'Create project', exact: true }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible()
  await page.getByLabel('Local directory').fill(instance.projectDir)
  await page.getByRole('button', { name: 'Create project', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Interface studio', exact: true })).toBeVisible()
  await page.getByRole('link', { name: 'Agents', exact: true }).click()
  for (const name of ['Planner', 'Developer', 'Designer', 'Tester', 'Reviewer'])
    await expect(page.getByRole('heading', { name, exact: true })).toBeVisible()
  await page.getByRole('link', { name: /Command Center/ }).click()
  const instruction = 'Build a modern 3D game website with interactive scenes.'
  await page.getByLabel('Task instruction').fill(instruction)
  await page.getByRole('button', { name: 'Execute', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Approve plan' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Execution plan' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('button', { name: 'Approve plan' })).toBeVisible()
  await capture(page, 'command-center')
  await page.getByRole('button', { name: 'Approve plan' }).click()
  await expect(page.getByRole('heading', { name: 'Final report' })).toBeVisible({ timeout: 25000 })
  for (const stage of ['development', 'testing', 'review'])
    await expect(page.locator('.console-body')).toContainText('Started mock ' + stage)
  const hash = new URL(page.url()).hash
  await page.goto('about:blank')
  await instance.restart()
  await page.goto(instance.url + '/' + hash)
  await expect(page.getByRole('heading', { name: 'Final report' })).toBeVisible()
  await expect(page.locator('.report-box')).toContainText(instruction)
  await page.getByRole('link', { name: 'Dashboard', exact: true }).click()
  await expect(page.getByRole('button', { name: /Completed 1/ })).toBeVisible()
  await capture(page, 'dashboard')
  expect(pageErrors).toEqual([])
})

test('custom agents can be created, disabled, edited, and removed through the UI', async ({
  page,
  instance,
}) => {
  await page.goto(instance.url + '/#/agents')
  await page.getByRole('button', { name: 'New agent' }).click()
  await page.getByLabel('Agent name').fill('Documenter')
  await page.getByLabel('Role', { exact: true }).fill('Technical writer')
  await page.getByLabel('Capabilities').fill('API docs, Examples')
  await page.getByRole('button', { name: 'Create agent' }).click()
  await page.getByRole('heading', { name: 'Documenter' }).click()
  await page.getByRole('button', { name: 'Disable agent' }).click()
  await expect(page.getByRole('button', { name: 'Enable agent' })).toBeVisible()
  await page.getByRole('button', { name: 'Edit agent' }).click()
  await page.getByLabel('Role', { exact: true }).fill('Documentation lead')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.getByRole('heading', { name: 'Documentation lead' })).toBeVisible()
  await page.getByRole('button', { name: 'Delete agent' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete agent' }).click()
  await expect(page.getByRole('heading', { name: 'Agents', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Documenter' })).toHaveCount(0)
})

test('settings persist, search navigates to entities, and disconnected data can be retried', async ({
  page,
  instance,
}) => {
  await page.goto(instance.url + '/#/settings')
  await page.getByLabel('Application name').fill('Local Studio')
  await page.getByLabel('Appearance').selectOption('light')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  await page.reload()
  await expect(page.locator('.brand')).toContainText('Local Studio')
  await page.keyboard.press('Control+k')
  await page.getByPlaceholder(/Search pages/).fill('Planner')
  await page.getByPlaceholder(/Search pages/).press('Enter')
  await expect(page.getByRole('heading', { name: 'Planner', exact: true })).toBeVisible()
  // Isolate manual retry from the automatic refresh on WebSocket reconnect.
  await page.routeWebSocket('**/ws', () => {})
  await page.route('**/api/settings', (r) =>
    r.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: { message: 'Maintenance in progress' } }),
    }),
  )
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('Maintenance in progress')
  await page.unroute('**/api/settings')
  await page.getByRole('button', { name: 'Try again' }).click()
  await expect(page.getByRole('heading', { name: 'Planner', exact: true })).toBeVisible()
})

for (const [width, height] of [
  [1920, 1080],
  [1440, 900],
  [1366, 768],
  [390, 844],
])
  test('navigation and content fit ' + width + '×' + height, async ({ page, instance }) => {
    await page.setViewportSize({ width, height })
    for (const [route, title] of [
      ['dashboard', 'Dashboard'],
      ['command', 'Command Center'],
      ['projects', 'Projects'],
      ['agents', 'Agents'],
      ['tasks', 'Tasks'],
      ['activity', 'Activity'],
      ['settings', 'Settings'],
    ]) {
      await page.goto(instance.url + '/#/' + route)
      await expect(page.getByRole('heading', { name: title, exact: true, level: 1 })).toBeVisible()
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
        width,
      )
    }
    if (width < 600) {
      await page.getByRole('button', { name: 'Open navigation' }).click()
      await page.getByRole('link', { name: 'Dashboard', exact: true }).click()
      await expect(page.getByRole('heading', { name: 'Dashboard', exact: true })).toBeVisible()
    }
  })
