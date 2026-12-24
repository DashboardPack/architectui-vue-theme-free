import { readFileSync, readdirSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, it, expect } from 'vitest'
import { parse } from 'vue/compiler-sfc'
import * as bootstrapVueNext from 'bootstrap-vue-next'

const root = process.cwd()
const main = readFileSync(join(root, 'src/main.js'), 'utf8')

interface TemplateNode {
  type: number
  tag: string
  name: string
  loc: { start: { line: number } }
  value?: { content: string }
  arg?: { content: string }
  props: TemplateNode[]
  children?: TemplateNode[]
}

const NodeTypes = { ELEMENT: 1, ATTRIBUTE: 6, DIRECTIVE: 7 }
// Plain HTML attributes that Bootstrap-Vue-Next components pass on to their root element
const HTML_ATTRIBUTES = /^(id|class|style|key|ref|role|title|name|aria-.+|data-.+)$/

const camelize = (name: string) => name.replace(/-(\w)/g, (_match, letter) => letter.toUpperCase())
const pascalize = (name: string) => camelize(name).replace(/^\w/, letter => letter.toUpperCase())

const files = readdirSync(join(root, 'src'), { recursive: true, encoding: 'utf8' })
  .filter(file => /\.(vue|js)$/.test(file))
  .map(file => join(root, 'src', file))

const elements = files
  .filter(file => file.endsWith('.vue'))
  .flatMap(file => {
    const { descriptor } = parse(readFileSync(file, 'utf8'), { filename: file })
    const found: { node: TemplateNode; where: string }[] = []
    const walk = (node: TemplateNode) => {
      if (node.type === NodeTypes.ELEMENT) {
        found.push({ node, where: `${relative(root, file)}:${node.loc.start.line} <${node.tag}>` })
      }
      node.children?.forEach(walk)
    }
    if (descriptor.template?.ast) walk(descriptor.template.ast as unknown as TemplateNode)
    return found
  })

describe('Templates', () => {
  it('registers every <b-*> component that a template uses', () => {
    const missing = elements
      .filter(({ node }) => node.tag.startsWith('b-') && !main.includes(`app.component('${node.tag}'`))
      .map(({ where }) => where)
    expect(missing).toEqual([])
  })

  it('passes only existing props to <b-*> components', () => {
    const unknown = elements
      .filter(({ node }) => node.tag.startsWith('b-'))
      .flatMap(({ node, where }) => {
        const component = bootstrapVueNext[pascalize(node.tag) as 'BButton'] as { props?: object }
        const props = component?.props ?? {}
        const known = Array.isArray(props) ? props : Object.keys(props)
        return node.props
          .map(prop => (prop.type === NodeTypes.ATTRIBUTE ? prop.name : prop.name === 'bind' && prop.arg?.content))
          .filter(name => typeof name === 'string')
          .filter(name => !HTML_ATTRIBUTES.test(name) && !known.includes(camelize(name)))
          .map(name => `${where} ${name}`)
      })
    expect(unknown).toEqual([])
  })

  it('does not pass the text "false", which counts as true for a Boolean prop', () => {
    const wrong = elements
      .filter(({ node }) => node.tag.startsWith('b-'))
      .filter(({ node }) => node.props.some(prop => !prop.name.startsWith('aria-') && prop.value?.content === 'false'))
      .map(({ where }) => where)
    expect(wrong).toEqual([])
  })

  it('has no plain <template> element, which browsers never display', () => {
    const hidden = elements
      .filter(({ node }) => node.tag === 'template' && !node.props.some(prop => prop.type === NodeTypes.DIRECTIVE))
      .map(({ where }) => where)
    expect(hidden).toEqual([])
  })

  it('adds every Font Awesome icon that is used to the library', () => {
    const library = main.slice(main.indexOf('library.add('), main.indexOf('const app ='))
    const missing = files.flatMap(file => {
      const source = readFileSync(file, 'utf8')
      const names = [
        ...source.matchAll(/<font-awesome-icon[^>]*?\sicon="([a-z-]+)"/g),
        ...[...source.matchAll(/<font-awesome-icon[^>]*?\s:icon="([^"]+)"/g)].flatMap(match => [
          ...match[1].matchAll(/(?:[?:]|'fa[sb]',)\s*'([a-z-]+)'/g)
        ]),
        ...source.matchAll(/\bicon: '(?!pe-7s)([a-z]+(?:-[a-z]+)*)'/g)
      ].map(match => match[1])
      return names
        .filter(name => !new RegExp(`\\bfa${pascalize(name)}\\b`).test(library))
        .map(name => `${relative(root, file)} ${name}`)
    })
    expect(missing).toEqual([])
  })

  it('does not use Font Awesome CSS classes, because only the SVG icons are installed', () => {
    const classes = files.filter(file => /\bfa[sbr] fa-/.test(readFileSync(file, 'utf8')))
    expect(classes.map(file => relative(root, file))).toEqual([])
  })

  it('reads environment variables the Vite way', () => {
    const wrong = files.filter(file => /process\.env\.(?!NODE_ENV)|VUE_APP_/.test(readFileSync(file, 'utf8')))
    expect(wrong.map(file => relative(root, file))).toEqual([])
  })
})
