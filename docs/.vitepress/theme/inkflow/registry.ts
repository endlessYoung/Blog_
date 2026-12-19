import type { InkflowSpec } from './types'
import { AGENT_DIAGRAMS } from './diagrams/agent'
import { ANDROID_DIAGRAMS } from './diagrams/android'
import { JVM_DIAGRAMS } from './diagrams/jvm'

const ALL: InkflowSpec[] = [
  ...AGENT_DIAGRAMS,
  ...ANDROID_DIAGRAMS,
  ...JVM_DIAGRAMS,
]

const MAP = new Map<string, InkflowSpec>(ALL.map((spec) => [spec.id, spec]))

export function getInkflowDiagram(id: string): InkflowSpec | undefined {
  return MAP.get(id)
}

export function listInkflowDiagrams(): InkflowSpec[] {
  return ALL
}
