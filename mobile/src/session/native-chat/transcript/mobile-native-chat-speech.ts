import type { Nodes } from 'mdast'
import { parseMobileMarkdownTree, plainText } from '../../../components/mobile-markdown-tree'

function spokenText(node: Nodes): string {
  switch (node.type) {
    case 'root':
    case 'list':
    case 'listItem':
    case 'blockquote':
    case 'table':
    case 'details':
      return node.children.map(spokenText).join('\n')
    case 'tableRow':
      return node.children.map(spokenText).join(', ')
    case 'break':
      return ' '
    default:
      return 'children' in node ? node.children.map(spokenText).join('') : plainText(node)
  }
}

// Keep utterances short for mobile engines and prefer a sentence boundary to a mid-phrase pause.
export function* chatSpeechChunks(markdown: string): Generator<string> {
  const text = spokenText(parseMobileMarkdownTree(markdown, false))
  for (const block of text.split('\n')) {
    let rest = block.trim()
    while (rest.length > 200) {
      const head = rest.slice(0, 200).replace(/[\uD800-\uDBFF]$/u, '')
      const sentence = head.match(/^.*(?:[.!?](?=\s)|[。！？])/u)?.[0].length
      const word = head.lastIndexOf(' ')
      const end = sentence ?? (word > 0 ? word : head.length)
      yield rest.slice(0, end)
      rest = rest.slice(end).trimStart()
    }
    if (rest) {
      yield rest
    }
  }
}
