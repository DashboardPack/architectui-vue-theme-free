import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest'
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import type { Component } from 'vue'
import * as bootstrapVueNext from 'bootstrap-vue-next'
import router from '@/router'
import { useUIStore } from '@/stores/ui'
import SidebarNav from '@/components/SidebarNav.vue'
import Modals from '@/DemoPages/Components/Modals.vue'
import TooltipsPopovers from '@/DemoPages/Components/TooltipsPopovers.vue'
import Controls from '@/DemoPages/Forms/Elements/Controls.vue'
import RegularTables from '@/DemoPages/Tables/RegularTables.vue'
import ForgotPasswordBoxed from '@/DemoPages/UserPages/ForgotPasswordBoxed.vue'
import LoginBoxed from '@/DemoPages/UserPages/LoginBoxed.vue'
import RegisterBoxed from '@/DemoPages/UserPages/RegisterBoxed.vue'

const components = Object.fromEntries(
  Object.entries(bootstrapVueNext).filter(([name]) => /^B[A-Z]/.test(name))
) as Record<string, Component>

const mountPage = (page: Component) =>
  mount(page, {
    attachTo: document.body,
    global: {
      components,
      plugins: [router, bootstrapVueNext.createBootstrap()],
      stubs: { 'router-link': false }
    }
  })

const pressEscape = async () => {
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
  await flushPromises()
}

enableAutoUnmount(afterEach)

beforeEach(() => {
  setActivePinia(createPinia())
})

describe('Router', () => {
  it('opens the dashboard for an unknown address', async () => {
    await router.push('/no/such/page')
    expect(router.currentRoute.value.path).toBe('/')
  })
})

describe('Sidebar', () => {
  it('closes on phones after a menu item is chosen', async () => {
    await router.push('/')
    mountPage(SidebarNav)
    const uiStore = useUIStore()
    uiStore.toggleMobileSidebar()
    expect(document.body.classList.contains('closed-sidebar-open')).toBe(true)

    await router.push('/forms/layouts')
    await flushPromises()
    expect(uiStore.mobileSidebarOpen).toBe(false)
    expect(document.body.classList.contains('closed-sidebar-open')).toBe(false)
  })

  it('closes on phones with a tap next to the menu, but not with a tap in the menu', async () => {
    const sidebar = mountPage(SidebarNav)
    const uiStore = useUIStore()
    uiStore.toggleMobileSidebar()

    await sidebar.find('.vsm-link[role="button"]').trigger('click')
    await sidebar.trigger('mouseleave')
    expect(document.body.classList.contains('closed-sidebar-open')).toBe(true)

    document.body.click()
    expect(uiStore.mobileSidebarOpen).toBe(false)
    expect(document.body.classList.contains('closed-sidebar-open')).toBe(false)
  })
})

describe('User pages', () => {
  it.each([
    ['login', LoginBoxed, ['/pages/forgot-password-boxed', '/pages/register-boxed']],
    ['register', RegisterBoxed, ['/pages/login-boxed', '/pages/forgot-password-boxed']],
    ['forgot password', ForgotPasswordBoxed, ['/pages/login-boxed', '/pages/register-boxed']]
  ])('%s links to the other user pages', (_name, page, targets) => {
    const links = mountPage(page)
      .findAll('a[href]')
      .map(link => link.attributes('href'))
    expect(links).toEqual(expect.arrayContaining(targets))
  })
})

describe('Form controls', () => {
  it('handles Submit without reloading the page', async () => {
    const alert = vi.spyOn(window, 'alert').mockImplementation(() => {})
    const form = mountPage(Controls).find('form')
    const event = new Event('submit', { cancelable: true })
    form.element.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
    expect(alert).toHaveBeenCalledOnce()
    alert.mockRestore()
  })
})

describe('Modals', () => {
  it.each(['modal1', 'modallg', 'modalsm'])('%s shows its own footer buttons', async name => {
    const page = mountPage(Modals)
    const modal = page.vm.$refs[name] as { show: () => void }
    modal.show()
    await flushPromises()
    const buttons = [...document.querySelectorAll(`#${name} .modal-footer button`)].map(button =>
      button.textContent?.trim()
    )
    expect(buttons).toEqual(['Close', name === 'modalsm' ? 'Save' : 'Save changes'])
  })
})

describe('Popovers', () => {
  it('closes the click popovers on Escape', async () => {
    const page = mountPage(TooltipsPopovers)
    for (const button of page.findAll('button').filter(item => /^Click(:| for)/.test(item.text()))) {
      await button.trigger('click')
      expect(page.findAll('.custom-popover, .custom-tooltip')).toHaveLength(1)
      await pressEscape()
      expect(page.findAll('.custom-popover, .custom-tooltip')).toHaveLength(0)
    }
  })

  it('keeps the state of the manual popover in step with the component', async () => {
    const page = mountPage(TooltipsPopovers)
    const popover = page
      .findAllComponents(components.BPopover)
      .find(item => (item.props() as { manual: boolean }).manual)
    const isOpen = () => (popover?.props() as { modelValue: boolean }).modelValue
    await page.find('#popover-manual').trigger('click')
    expect(isOpen()).toBe(true)
    // What the component reports when Escape closes it
    popover?.vm.$emit('update:modelValue', false)
    await page.find('#popover-manual').trigger('click')
    expect(isOpen()).toBe(true)
  })
})

describe('Regular tables', () => {
  const rows = (page: ReturnType<typeof mountPage>) =>
    page
      .find('table')
      .findAll('tbody tr')
      .map(row => row.findAll('td')[1]?.text())

  it('returns to page 1 when the search text or the page size changes', async () => {
    const page = mountPage(RegularTables)
    await page.setData({ perPage: 5 })
    await page.setData({ currentPage: 2 })
    expect(rows(page)).toHaveLength(3)

    await page.setData({ filter: 'design' })
    expect(rows(page)).toEqual(['Jane Smith', 'Lisa Miller'])

    await page.setData({ filter: '' })
    await page.setData({ currentPage: 2 })
    await page.setData({ perPage: 10 })
    expect(rows(page)).toHaveLength(8)
  })

  it('sorts all pages, and only while "Sortable Columns" is on', async () => {
    const page = mountPage(RegularTables)
    await page.setData({ perPage: 5 })
    const sortByName = () => page.find('table').findAll('thead th')[1].trigger('click')

    await page.setData({ sortable: false })
    await sortByName()
    expect(rows(page)[0]).toBe('John Doe')

    await page.setData({ sortable: true })
    await sortByName()
    expect(rows(page)).toEqual(['David Brown', 'Emily Davis', 'Jane Smith', 'John Doe', 'Lisa Miller'])
  })
})
