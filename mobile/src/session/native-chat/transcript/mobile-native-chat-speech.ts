import { plainText } from '../../../components/markdown/parsing/mobile-markdown-plain-text'
import type { Nodes } from 'mdast'
import { parseMobileMarkdownTree } from '../../../components/markdown/parsing/mobile-markdown-tree'

function spokenText(node: Nodes): string {
  if (node.type === 'break') {
    return ' '
  }
  if (!('children' in node)) {
    return plainText(node)
  }
  const separator =
    node.type === 'tableRow'
      ? ', '
      : ['root', 'list', 'listItem', 'blockquote', 'table', 'details'].includes(node.type)
        ? '\n'
        : ''
  return node.children.map(spokenText).join(separator)
}

const segmenter =
  typeof Intl.Segmenter === 'function'
    ? new Intl.Segmenter('en', { granularity: 'sentence' })
    : null

export function speechSentences(markdown: string): string[] {
  const text = spokenText(parseMobileMarkdownTree(markdown, false))
    .replace(/(\d)[ \t]*m\/s(?:²|\^2)(?!\w)/gu, '$1 meters per second squared')
    .replace(/(\d)[ \t]*m\/s\b/gu, '$1 meters per second')
    .replace(/(\d)[ \t]*Hz\b/gu, '$1 hertz')
    .replace(/\b(PPO|MLP|RL|MPC|PD)\b/gu, (term) => term.split('').join(' '))
    .replace(/≈/gu, ' is approximately ')
    .replace(/≤/gu, ' is less than or equal to ')
    .replace(/≥/gu, ' is greater than or equal to ')
  return text.split('\n').flatMap((block) => {
    const sentences = segmenter
      ? Array.from(segmenter.segment(block), (part) => part.segment)
      : block.split(/(?<=[.!?。！？])\s+/u)
    return sentences.map((sentence) => sentence.trim()).filter(Boolean)
  })
}

export type SpeechPassage = { text: string; sentence: number; last: boolean }

export function speechPassages(sentences: string[], first: number, limit: number): SpeechPassage[] {
  return sentences
    .slice(first)
    .flatMap((text, i) => splitForSpeech({ text, sentence: first + i, last: true }, limit))
}

export function splitForSpeech(passage: SpeechPassage, limit: number): SpeechPassage[] {
  const chunks = [...splitSpeechPassage(passage.text, limit)]
  return chunks.map((text, i) => ({
    text,
    sentence: passage.sentence,
    last: passage.last && i === chunks.length - 1
  }))
}

function* splitSpeechPassage(block: string, limit: number): Generator<string> {
  let rest = block.trim()
  while (rest.length > limit) {
    const head = rest.slice(0, limit).replace(/[\uD800-\uDBFF]$/u, '')
    const sentence = head.match(/^.*(?:[.!?](?=\s)|[。！？])/u)?.[0].length
    const phrase = head.match(/^.*[,;:](?=\s)/u)?.[0].length
    const word = /\s/u.test(rest[head.length]) ? head.length : head.lastIndexOf(' ')
    const end = sentence ?? phrase ?? (word > 0 ? word : head.length)
    yield rest.slice(0, end)
    rest = rest.slice(end).trimStart()
  }
  if (rest) {
    yield rest
  }
}
