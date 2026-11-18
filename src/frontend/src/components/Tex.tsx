import katex from 'katex'
import 'katex/dist/katex.min.css'

export function Tex({ children, block = false }: { children: string; block?: boolean }) {
  const html = katex.renderToString(children, { displayMode: block, throwOnError: false, output: 'html' })
  if (block) return <div className="tex-block" dangerouslySetInnerHTML={{ __html: html }} />
  return <span className="tex-inline" dangerouslySetInnerHTML={{ __html: html }} />
}
