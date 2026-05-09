/** In-memory representation of a parsed Bedrock animation controller file. */
export interface ControllerFile {
  format_version: string
  animation_controllers: Record<string, Controller>
}

export interface Controller {
  initial_state?: string
  states: Record<string, ControllerState>
}

export interface ControllerState {
  animations?: string[]
  transitions?: Transition[]
  blend_transition?: number | Record<string, number>
  blend_via_shortest_path?: boolean
  on_entry?: string[]
  on_exit?: string[]
}

/** A single transition entry: { "<target>": "<molang condition>" } */
export type Transition = Record<string, string>
