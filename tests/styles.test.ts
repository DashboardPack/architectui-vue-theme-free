import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, it, expect } from 'vitest'
import { compile } from 'sass'
import { parse } from 'vue/compiler-sfc'

const root = process.cwd()

describe('Styles', () => {
  const { css } = compile(join(root, 'src/assets/base.scss'), {
    loadPaths: [join(root, 'node_modules')],
    quietDeps: true,
    silenceDeprecations: ['import', 'global-builtin', 'color-functions', 'slash-div', 'if-function']
  })

  it('gives every theme colour its RGB value, which the bg-*, text-* and border-* classes need', () => {
    expect(css).toContain('--bs-success-rgb: 105, 170, 138;')
    const invalid = css.match(/--bs-[a-z]+-rgb: (?!\d+, \d+, \d+;)[^;]+;/g)
    expect(invalid).toBeNull()
  })

  it('loads the stylesheet of Bootstrap-Vue-Next before the theme', () => {
    const main = readFileSync(join(root, 'src/main.js'), 'utf8')
    const library = main.indexOf("import 'bootstrap-vue-next/dist/bootstrap-vue-next.css'")
    expect(library).toBeGreaterThan(-1)
    expect(library).toBeLessThan(main.indexOf("import './assets/base.scss'"))
  })

  it('does not import the CSS of a package into a scoped style block', () => {
    // Scoped rules never match the elements that a library such as Leaflet creates itself
    const scoped = readdirSync(join(root, 'src'), { recursive: true, encoding: 'utf8' })
      .filter(file => file.endsWith('.vue'))
      .map(file => join(root, 'src', file))
      .filter(file =>
        parse(readFileSync(file, 'utf8'), { filename: file }).descriptor.styles.some(
          style => style.scoped && /@import\s+['"][^.@]/.test(style.content)
        )
      )
    expect(scoped.map(file => relative(root, file))).toEqual([])
  })
})
