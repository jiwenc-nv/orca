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

export function* chatSpeechChunks(markdown: string, limit = 200): Generator<string> {
  const text = spokenText(parseMobileMarkdownTree(markdown, false))
    .replace(/(\d)[ \t]*m\/s(?:²|\^2)(?!\w)/gu, '$1 meters per second squared')
    .replace(/(\d)[ \t]*m\/s\b/gu, '$1 meters per second')
    .replace(/(\d)[ \t]*Hz\b/gu, '$1 hertz')
    .replace(/\b(PPO|MLP|RL|MPC|PD)\b/gu, (term) => term.split('').join(' '))
    .replace(/≈/gu, ' is approximately ')
    .replace(/≤/gu, ' is less than or equal to ')
    .replace(/≥/gu, ' is greater than or equal to ')
  for (const block of text.split('\n')) {
    yield* splitSpeechPassage(block, limit)
  }
}

export function* splitSpeechPassage(block: string, limit = 200): Generator<string> {
  let rest = block.trim()
  while (rest.length > limit) {
    const head = rest.slice(0, limit).replace(/[\uD800-\uDBFF]$/u, '')
    const sentence = head.match(/^.*(?:[.!?](?=\s)|[。！？])/u)?.[0].length
    const phrase = head.match(/^.*[,;:](?=\s)/u)?.[0].length
    const word = head.lastIndexOf(' ')
    const end = sentence ?? phrase ?? (word > 0 ? word : head.length)
    yield rest.slice(0, end)
    rest = rest.slice(end).trimStart()
  }
  if (rest) {
    yield rest
  }
}
