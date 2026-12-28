// Chat shell agent run (boards CH18-CH20, rows CHS-500..521; seam in docs/architecture/chat-contract.md "UI seams").
export { default as AgentRun, AutonomyDial } from './AgentRun.tsx';
export { runFromAgentState, headerOf } from './runModel.ts';
export { agentRunProps } from './steering.ts';
export type { AgentRunModel, AgentRunPhase, AgentProposal, AgentAutonomy, AgentViewValues } from './runModel.ts';
export type { SteerCommand, DecisionCommand, AgentRunExtra, WiredAgentRunProps } from './steering.ts';
export type { AgentRunProps, AutonomyDialProps } from './AgentRun.tsx';
